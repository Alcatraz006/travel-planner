"""Independent connections; disposable fixture PostgreSQL only."""
import json, os, subprocess, time
assert os.environ["PGHOST"].startswith("/tmp/travel-planner-db.")
BASE=["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-d","travel_planner_test"]
def sql(q):
    return subprocess.check_output(BASE+["-c",q],text=True,timeout=20).strip()
owner="60000000-0000-4000-8000-000000000001"
request=json.load(open("docs/technical/Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json"))["baseline"]["api"]["request"]
assert request["intent"]=="generate"
body=json.dumps(request,sort_keys=True).replace("'","''")
admit=f"SELECT private.admit_fixture_generation('{owner}',NULL,'concurrent-key-000001',decode(repeat('ab',32),'hex'),'{body}'::jsonb)"
p=subprocess.Popen(BASE+["-c","BEGIN; SET ROLE travel_planner_api; "+admit+"; SELECT pg_sleep(2); COMMIT"],env={**os.environ,"PGAPPNAME":"fixture_admission_race"},stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    for _ in range(60):
        if sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='fixture_admission_race' AND wait_event='PgSleep'")=="1":break
        if p.poll() is not None:
            _,err=p.communicate()
            raise RuntimeError("first admission exited: "+err)
        time.sleep(.05)
    else:raise RuntimeError("first admission lock missing")
    second=json.loads(sql("SET ROLE travel_planner_api; "+admit))
    out,err=p.communicate(timeout=10)
    assert p.returncode==0,err
    first=json.loads(out.splitlines()[0])
    assert first["kind"]=="created" and second["kind"]=="replay"
    assert first["generation"]["id"]==second["generation"]["id"]
    conflict=json.loads(sql("SET ROLE travel_planner_api; "+admit.replace("repeat('ab',32)","repeat('ac',32)")))
    assert conflict["kind"]=="conflict"
    assert sql("SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND idempotency_key='concurrent-key-000001'")=="1"
    job=first["generation"]["id"]
    # Two separate worker connections racing for the only fixture job.
    claim="SELECT id FROM private.claim_job(1::smallint,'fixture-v0.1',2,interval '20 seconds')"
    a=subprocess.Popen(BASE+["-c","SET ROLE travel_planner_worker; "+claim],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    b=subprocess.Popen(BASE+["-c","SET ROLE travel_planner_worker; "+claim],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    ar,ae=a.communicate(timeout=10);br,be=b.communicate(timeout=10)
    assert a.returncode==0 and b.returncode==0,(ae,be)
    assert sorted([ar.strip(),br.strip()])==["",job]
    assert sql(f"SELECT attempt_count FROM private.generation_jobs WHERE id='{job}'")=="1"
    sql(f"SELECT private.cancel_fixture_generation('{owner}',NULL,'{job}')")
    sql("SELECT private.reap_fixture_jobs(2,100,interval '1 second')")
    assert sql(f"SELECT status FROM private.generation_jobs WHERE id='{job}'")=="cancelled"
    print("WP-05.05 independent same-key atomic admission, conflict and competing claim passed")
finally:
    if p.poll() is None:p.kill();p.wait()

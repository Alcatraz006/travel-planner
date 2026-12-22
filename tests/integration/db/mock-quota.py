"""WP-07.02: isolated real PostgreSQL, not live traffic."""
import os
import subprocess
import json
import time

assert os.environ["PGHOST"].startswith("/tmp/travel-planner-db.")
BASE = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-d", "travel_planner_test"]
def sql(q, role=None):
    return subprocess.check_output(BASE + ["-c", ("SET ROLE "+role+"; " if role else "")+q], text=True, timeout=20).strip()
worker="travel_planner_worker"
metric="mock_matrix_v1"
bound=os.environ.get("TRAVEL_PLANNER_TEST_BOUND_QUOTA")=="1"
actor="a1000000-0000-4000-8000-000000000001"
other="a1000000-0000-4000-8000-000000000002"
third="a1000000-0000-4000-8000-000000000003"
fourth="a1000000-0000-4000-8000-000000000004"
jobs=[f"b1000000-0000-4000-8000-{i:012d}" for i in range(1,9)]
sql(f"""INSERT INTO private.guest_sessions(id,session_token_hash,expires_at) VALUES
('{actor}',decode(repeat('a1',32),'hex'),now()+interval '10 min'),
('{other}',decode(repeat('a2',32),'hex'),now()+interval '10 min'),
('{third}',decode(repeat('a4',32),'hex'),now()+interval '10 min'),
('{fourth}',decode(repeat('a5',32),'hex'),now()+interval '10 min')""")
for i,j in enumerate(jobs):
    a=actor if i<4 else other if i<6 else third if i==6 else fourth
    sql(f"""INSERT INTO private.generation_jobs(id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,status,lease_until,fencing_token,deadline_at,expires_at)
    VALUES('{j}','{a}','quota-{i}',decode(repeat('a3',32),'hex'),1,'fixture-v0.1','{{}}','running',now()+interval '4 min',1,now()+interval '5 min',now()+interval '10 min')""")
def reserve_q(j,b,retry=0,o=1,d=1,fence=1):
    if bound:
        return f"SELECT private.mock_quota_reserve_bound('{j}',{fence},{b},{retry},{o},{d},decode(repeat('ab',32),'hex'))"
    return f"SELECT private.mock_quota_reserve('{j}',{fence},{b},{retry},{o},{d})"
def reserve(*a,**kw):
    return json.loads(sql(reserve_q(*a,**kw),worker))
def dispatch(j,r,fence=1):
    return sql(f"SELECT private.mock_quota_dispatch('{j}',{fence},'{r}')",worker)
def finish(j,r,outcome,fence=1):
    return sql(f"SELECT private.mock_quota_finish('{j}',{fence},'{r}','{outcome}')",worker)
assert sql("""SELECT NOT has_function_privilege('anon','private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer)','EXECUTE')
AND NOT has_function_privilege('travel_planner_api','private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer)','EXECUTE')
AND NOT has_function_privilege('travel_planner_worker','private.reserve_job_units(uuid,bigint,text,text,text,bigint,uuid[],timestamptz)','EXECUTE')
AND NOT has_table_privilege('travel_planner_worker','private.quota_buckets','UPDATE')""")=="t"
if bound:
    assert sql("SELECT NOT has_function_privilege('travel_planner_worker','private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer)','EXECUTE') AND has_function_privilege('travel_planner_worker','private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea)','EXECUTE')")=="t"
assert reserve(jobs[0],0,1)["kind"]=="denied"
assert reserve(jobs[0],0,o=9,d=8)["kind"]=="limited"
r=reserve(jobs[0],0,o=4,d=8)["id"]
assert reserve(jobs[0],0,o=4,d=8)["kind"]=="duplicate"
assert dispatch(jobs[1],r)=="f" and dispatch(jobs[0],r,2)=="f"
assert dispatch(jobs[0],r)=="t" and dispatch(jobs[0],r)=="f"
assert finish(jobs[0],r,"timeout")=="t"
assert finish(jobs[0],r,"timeout")=="f"
r2=reserve(jobs[0],0,1,4,8)["id"]
assert dispatch(jobs[0],r2)=="t" and finish(jobs[0],r2,"ok")=="t"
assert finish(jobs[0],r2,"ok")=="f"
assert reserve(jobs[0],1)["kind"]=="limited"
assert sql(f"SELECT count(*) FROM private.quota_buckets WHERE metric='{metric}' AND reserved_units=32 AND consumed_units=32")=="3"
assert finish(jobs[0],r,"reconcile_full")=="t" and finish(jobs[0],r,"reconcile_full")=="f"
assert sql(f"SELECT count(*) FROM private.quota_buckets WHERE metric='{metric}' AND reserved_units=0 AND consumed_units=64")=="3"
# Independent job reservations race shared actor limit (64 remains; each asks 64).
p=subprocess.Popen(BASE+["-c","BEGIN; SET ROLE "+worker+"; "+reserve_q(jobs[1],0,o=8,d=8)+"; SELECT pg_sleep(2); COMMIT"],
 env={**os.environ,"PGAPPNAME":"mock_quota_race"},stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    for _ in range(60):
        if p.poll() is not None: raise RuntimeError(p.communicate())
        if sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='mock_quota_race' AND wait_event='PgSleep'")=="1":break
        time.sleep(.05)
    else: raise RuntimeError("first reservation did not reach lock")
    assert reserve(jobs[2],0,o=8,d=8)["kind"]=="limited"
finally:
    out,err=p.communicate(timeout=20)
    assert p.returncode==0,err
assert json.loads(out.strip().splitlines()[0])["kind"]=="reserved"
assert sql(f"SELECT count(*) FROM private.quota_reservations WHERE metric='{metric}' AND job_id='{jobs[2]}'")=="0"
# Reclaim expired un-dispatched attempt, never release uncertainty.
sql(f"UPDATE private.quota_reservations SET expires_at=created_at+interval '1 microsecond' WHERE metric='{metric}' AND job_id='{jobs[1]}'")
assert sql("SELECT private.mock_quota_reap()",worker)=="1"
assert reserve(jobs[2],0,o=8,d=8)["kind"]=="reserved"
# After re-fencing, old attempt cannot dispatch; same batch cannot be recreated.
sql(f"UPDATE private.generation_jobs SET fencing_token=2 WHERE id='{jobs[2]}'")
assert reserve(jobs[2],0,o=8,d=8,fence=2)["kind"]=="duplicate"
old=sql(f"SELECT id FROM private.quota_reservations WHERE job_id='{jobs[2]}' AND metric='{metric}'")
assert dispatch(jobs[2],old,2)=="f" and dispatch(jobs[2],old)=="f"
sql(f"UPDATE private.quota_reservations SET expires_at=now()+interval '3 min' WHERE id='{old}'")
# 429 full charge and no retry; remaining global budget 128, split across other actor's two jobs.
for b in range(1,8):
    rr=reserve(jobs[6],b)["id"]
    sql(f"UPDATE private.quota_reservations SET expires_at=created_at+interval '1 microsecond' WHERE id='{rr}'")
    # A stale reservation from the other actor may be first in the sweep only if expired.
    while sql(f"SELECT state FROM private.quota_reservations WHERE id='{rr}'")=="reserved":
        assert sql("SELECT private.mock_quota_reap()",worker)=="1"
subprocess.run(["pnpm","exec","jiti","tests/integration/db/mock-quota-adapter.ts"],check=True,timeout=30)
assert reserve(jobs[6],8)["kind"]=="limited"
def quota_status():
    used,limit=map(int,sql(f"SELECT reserved_units+consumed_units,limit_units FROM private.quota_buckets WHERE metric='{metric}' AND scope_type='global'").split("|"))
    return used, "blocked" if used>=limit else "warning" if used*100>=limit*80 else "normal"

for j,b,o,d,expected in [(jobs[4],0,8,8,(193,"normal")),
                          (jobs[5],0,3,4,(205,"warning")),
                          (jobs[5],1,3,17,(256,"blocked"))]:
    r=reserve(j,b,o=o,d=d)["id"]
    assert quota_status()==expected
    print(f"Mock quota: {expected[0]}/256 units, {expected[1]}")
    assert dispatch(j,r)=="t" and finish(j,r,"429")=="t"
    assert quota_status()==expected
    assert reserve(j,b,1,o,d)["kind"]=="denied"
assert reserve(jobs[7],0)["kind"]=="limited"
assert sql(f"SELECT reserved_units+consumed_units FROM private.quota_buckets WHERE metric='{metric}' AND scope_type='global'")=="256"
print("WP-07.02 mock quota DB-14/15 concurrency, fence, retry, conservative settlement and role tests passed")

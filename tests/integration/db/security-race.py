"""Real independent connections; only use the disposable Unix-socket test cluster."""
import os
import subprocess
import time

assert os.environ["PGHOST"].startswith("/tmp/travel-planner-db.")
BASE = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-d", "travel_planner_test"]
def sql(query):
    return subprocess.check_output(BASE + ["-c", query], text=True, timeout=20).strip()

def begin_hold(query, name):
    p = subprocess.Popen(BASE + ["-c", "BEGIN; " + query + "; SELECT pg_sleep(3); COMMIT"],
                         env={**os.environ, "PGAPPNAME": name}, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True)
    for _ in range(60):
        if p.poll() is not None:
            raise RuntimeError(p.communicate())
        if sql(f"SELECT count(*) FROM pg_stat_activity WHERE application_name='{name}' AND wait_event='PgSleep'") == "1":
            return p
        time.sleep(.05)
    p.kill()
    raise RuntimeError("first transaction did not acquire lock")

def finish(p):
    out, err = p.communicate(timeout=20)
    assert p.returncode == 0, err
    return out.strip()

claim = "SELECT id FROM private.claim_job(1::smallint,'test',2,interval '2 min')"
p = begin_hold(claim, "travel_claim_race")
try:
    second = sql(claim)
finally:
    first = finish(p)
assert first and second and first != second, (first, second)
assert sql("SELECT count(*) FROM private.generation_jobs WHERE status='running'") == "2"
print("Independent claim race passed")
# Expire one lease and reclaim; old fencing token cannot finalize.
sql(f"UPDATE private.generation_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id='{first}'")
assert sql("SELECT private.reap_jobs(2,10,interval '0')") == "1"
assert sql(claim) == first
assert sql(f"SELECT private.fail_job('{first}',1,'WORKER_FAILURE')") == "f"
print("Lease recovery / stale fence passed")
# Two simultaneous admission attempts against same global/actor/job buckets.
sql(f"""INSERT INTO private.quota_buckets(id,scope_type,scope_key,metric,period_start,period_end,limit_units) VALUES
('c0000000-0000-4000-8000-000000000001','global','GLOBAL','synthetic',now()-interval '1 min',now()+interval '1 hour',5),
('c0000000-0000-4000-8000-000000000002','actor','test-actor','synthetic',now()-interval '1 min',now()+interval '1 hour',5),
('c0000000-0000-4000-8000-000000000003','job','{second}','synthetic',now()-interval '1 min',now()+interval '1 hour',5)""")
def reserve(key):
    return f"SELECT private.reserve_job_units('{second}',1,'test-actor','{key}','synthetic',4,ARRAY(SELECT id FROM private.quota_buckets),now()+interval '1 min')"
p = begin_hold(reserve("race-first"), "travel_quota_race")
try:
    denied = subprocess.run(BASE + ["-c", reserve("race-second")], capture_output=True, text=True, timeout=20)
    assert denied.returncode != 0 and "quota exceeded" in denied.stderr, denied.stderr
finally:
    reservation = finish(p)
assert reservation and sql("SELECT count(*) FROM private.quota_reservations") == "1"
assert sql("SELECT count(*) FROM private.quota_buckets WHERE reserved_units=4 AND consumed_units=0") == "3"
print("Independent atomic quota race passed")

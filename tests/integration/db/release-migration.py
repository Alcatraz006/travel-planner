"""WP-10.01: quiesced synthetic forward/rollback/reapply drill only."""
import os
from pathlib import Path
import subprocess
import time

socket = Path(os.environ["PGHOST"])
assert socket.name.startswith("travel-planner-db.") and socket.is_dir() and socket.stat().st_uid == os.getuid()
assert socket.stat().st_mode & 0o077 == 0
db = "travel_planner_test"
base = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-d", db]
def run(args):
    return subprocess.check_output(args, text=True, timeout=60).strip()
def sql(q, database=db):
    return run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", q])
def must_fail(args, expected):
    p = subprocess.run(args, capture_output=True, text=True, timeout=30)
    assert p.returncode != 0 and expected in p.stderr, "Expected guard/transaction failure did not occur"
def inventory():
    tables = sql("SELECT format('%I.%I',schemaname,tablename) FROM pg_tables WHERE schemaname IN ('public','private','auth') ORDER BY 1").splitlines()
    return {t: sql("SELECT count(*)::text||':'||coalesce(md5(string_agg(md5(row_to_json(x)::text),'' ORDER BY md5(row_to_json(x)::text))),md5('')) FROM "+t+" x") for t in tables}
def schema():
    dump = run(["pg_dump", "--schema-only", "--dbname", db])
    return "\n".join(x for x in dump.splitlines() if not x.startswith(("\\restrict ", "\\unrestrict ")))
def owner_read():
    for index in (1, 2):
        owner = f"60000000-0000-4000-8000-{index:012d}"
        trip = f"70000000-0000-4000-8000-{index:012d}"
        assert sql(f"SET ROLE authenticated; SET request.jwt.claim.sub='{owner}'; SELECT id FROM public.trips ORDER BY id")==trip
    assert sql("SELECT NOT has_table_privilege('anon','private.fixture_trip_drafts','SELECT') AND NOT has_table_privilege('authenticated','private.fixture_trip_drafts','SELECT')")=="t"
def upgrade():
    for n in (16, 17):
        files = list(Path("supabase/migrations").glob(f"*{n:03d}00_*.sql"))
        assert len(files)==1
        run(base+["-f", str(files[0])])
def upgraded_checks(before):
    current=inventory()
    assert all(current.get(t)==v for t,v in before.items())
    assert len(current)==len(before)+2
    owner_read()
    assert sql("SELECT has_function_privilege('travel_planner_api','private.fixture_share_read(bytea)','EXECUTE') AND NOT has_function_privilege('anon','private.fixture_share_read(bytea)','EXECUTE')")=="t"
    assert sql("SET ROLE travel_planner_api; SELECT private.fixture_share_read(decode(repeat('ff',32),'hex')) IS NULL")=="t"
    return current
assert sql("SELECT inet_server_addr() IS NULL AND current_database()='travel_planner_test'")=="t"
assert sql("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()")=="0"
owner_read()
before=inventory()
before_schema=schema()
assert sql("SELECT to_regclass('private.fixture_account_erase') IS NULL")=="t"
backup=socket/"pre-upgrade.dump"
run(["pg_dump", "--format=custom", "--file", str(backup), "--dbname", db])
# Refuse a fixture migration on a differently named disposable database.
run(["createdb", "travel_planner_wrong_target"])
migration=list(Path("supabase/migrations").glob("*01600_*.sql"))[0]
must_fail(["psql","-X","-v","ON_ERROR_STOP=1","-d","travel_planner_wrong_target","-f",str(migration)], "Fixture erase requires disposable local database")
# Inject a failed SQL release in a transaction; it must not leave its schema or data changed.
must_fail(base+["-c","BEGIN; CREATE TABLE private.release_fault(id integer); SELECT 1/0; COMMIT"], "division by zero")
assert inventory()==before and schema()==before_schema
upgrade()
after=upgraded_checks(before)
after_schema=schema()
# Simulate failed pre-promotion verification, with no app/workers or post-snapshot writes.
t=time.monotonic()
sql("ALTER DATABASE travel_planner_test RENAME TO travel_planner_rehearsal_failed", "postgres")
run(["createdb", db])
run(["pg_restore","--exit-on-error","--dbname",db,str(backup)])
assert inventory()==before and schema()==before_schema
owner_read()
assert sql("SELECT to_regclass('private.fixture_account_erase') IS NULL")=="t"
ms=round((time.monotonic()-t)*1000)
assert ms <= 600000
upgrade()
assert upgraded_checks(before)==after and schema()==after_schema
print(f"Mock migration 015→017: {len(before)} prior tables preserved; {len(after)} final tables; wrong DB and injected failure denied; rollback {ms} ms; exact schema/data restored; reapply passed.")

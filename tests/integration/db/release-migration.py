"""WP-10.01: quiesced synthetic forward/rollback/reapply drill only."""
import os
import re
import json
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
    # Logical DDL object blocks, not pg_dump's dependency traversal order. Ownership/ACLs
    # are checked independently below; keep all definition text within each object intact.
    dump = run(["pg_dump", "--schema-only", "--no-owner", "--no-privileges", "--dbname", db])
    dump = "\n".join(x for x in dump.splitlines() if not x.startswith(("\\restrict ", "\\unrestrict ")))
    dump = dump.split("-- PostgreSQL database dump complete")[0]
    blocks = re.split(r"(?m)^-- Name: ", dump)[1:]
    assert blocks
    result = {}
    for block in blocks:
        name, definition = block.split("\n", 1)
        assert name not in result
        # Table definitions can serialize named CHECK constraints in different order
        # after a logical restore. Compare tables semantically in catalog_tables().
        if "; Type: TABLE;" not in name:
            result[name] = definition.strip().removesuffix("--").strip()
    result["table metadata and constraints"] = catalog_tables()
    return result
def catalog_tables():
    # Exact logical column order, types, defaults, identity/generated flags, table
    # options, RLS state, and every named constraint definition/validation state.
    raw = sql("""
    SELECT jsonb_object_agg(n.nspname||'.'||c.relname,jsonb_build_object(
      'kind',c.relkind,'persistence',c.relpersistence,'rowSecurity',c.relrowsecurity,'forceRls',c.relforcerowsecurity,
      'replicaIdentity',c.relreplident,'options',c.reloptions,
      'columns',(SELECT jsonb_agg(jsonb_build_object('position',a.attnum,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
        'notNull',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated,'collation',co.collname,
        'default',pg_get_expr(d.adbin,d.adrelid),'storage',a.attstorage,'compression',a.attcompression,
        'options',a.attoptions) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        LEFT JOIN pg_collation co ON co.oid=a.attcollation WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
      'constraints',coalesce((SELECT jsonb_agg(jsonb_build_object('name',k.conname,'type',k.contype,'definition',pg_get_constraintdef(k.oid),
        'validated',k.convalidated,'deferrable',k.condeferrable,'deferred',k.condeferred,'columns',k.conkey)
        ORDER BY k.conname,k.contype) FROM pg_constraint k WHERE k.conrelid=c.oid),'[]'::jsonb)))
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','private','auth') AND c.relkind IN ('r','p')
    """)
    # A logical restore creates new per-attribute version IDs. Ignore only that
    # internal option, not storage/compression or any other attribute option.
    tables = json.loads(raw)
    for table in tables.values():
        for column in table["columns"] or []:
            options = column["options"] or []
            column["options"] = sorted(opt for opt in options if not opt.startswith("pg_attver="))
    # Two known CHECKs deparse left-associated AND as flat AND after restore.
    # Accept exactly these two serializations, preserving all predicates,
    # order, names, columns, and flags. Unexpected definitions still fail.
    for table, name, end, start in (
        ("public.itinerary_days", "itinerary_days_check", "end_minute", "start_minute"),
        ("public.trip_preferences", "trip_preferences_check", "daily_end_minute", "daily_start_minute"),
    ):
        nested = f"CHECK (((({end} >= 1) AND ({end} <= 1440)) AND ({end} > {start})))"
        flat = f"CHECK ((({end} >= 1) AND ({end} <= 1440) AND ({end} > {start})))"
        check = next(c for c in tables[table]["constraints"] if c["name"] == name)
        assert check["definition"] in (nested, flat), f"Unexpected CHECK definition: {name}"
        check["definition"] = flat
    return json.dumps(tables, sort_keys=True)
def privileges():
    # Effective ACL semantics, independently of grant statement ordering or NULL/default serialization.
    # Every app/auth schema, relation, function and type; default ACL rows as well.
    return sql("""
    WITH objects AS (
      SELECT 'schema:'||nspname AS name,nspowner AS owner,nspacl AS acl,'n'::"char" AS kind FROM pg_namespace WHERE nspname IN ('public','private','auth')
      UNION ALL SELECT 'relation:'||n.nspname||'.'||c.relname,c.relowner,c.relacl,CASE WHEN c.relkind='S' THEN 's' ELSE 'r' END::"char"
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','private','auth') AND c.relkind IN ('r','p','v','m','S','f')
      UNION ALL SELECT 'function:'||n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.proowner,p.proacl,'f'::"char"
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','private','auth')
      UNION ALL SELECT 'type:'||n.nspname||'.'||t.typname,t.typowner,t.typacl,'T'::"char"
        FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname IN ('public','private','auth')
      UNION ALL SELECT 'default:'||pg_get_userbyid(d.defaclrole)||':'||coalesce(n.nspname,'global')||':'||d.defaclobjtype::text,d.defaclrole,d.defaclacl,d.defaclobjtype
        FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace WHERE d.defaclnamespace=0 OR n.nspname IN ('public','private','auth')
    ) SELECT jsonb_object_agg(name,jsonb_build_object('owner',pg_get_userbyid(owner),'acl',coalesce((SELECT jsonb_agg(jsonb_build_array(pg_get_userbyid(g.grantor),CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END,g.privilege_type,g.is_grantable) ORDER BY g.grantor,g.grantee,g.privilege_type,g.is_grantable) FROM aclexplode(coalesce(acl,acldefault(kind,owner))) g),'[]'::jsonb))) FROM objects
    """)
def exact(expected_rows,expected_schema,expected_acl):
    actual_rows=inventory()
    assert actual_rows==expected_rows, "Row inventory mismatch: "+str(sorted(t for t in set(actual_rows)|set(expected_rows) if actual_rows.get(t)!=expected_rows.get(t)))
    actual_schema=schema()
    if actual_schema.get("table metadata and constraints")!=expected_schema.get("table metadata and constraints"):
        previous=json.loads(expected_schema["table metadata and constraints"])
        present=json.loads(actual_schema["table metadata and constraints"])
        for table in sorted(set(previous)|set(present)):
            old,new=previous.get(table,{}),present.get(table,{})
            for field in sorted(set(old)|set(new)):
                if old.get(field)!=new.get(field):
                    print("Synthetic metadata difference",table,field,flush=True)
                    if field=="constraints":
                        prior={c["name"]:c for c in old[field]}
                        later={c["name"]:c for c in new[field]}
                        for name in sorted(set(prior)|set(later)):
                            if prior.get(name)!=later.get(name): print("Constraint metadata",name,prior.get(name),later.get(name),flush=True)
                    else: print("Before",old.get(field),"After",new.get(field),flush=True)
    assert actual_schema==expected_schema, "DDL object mismatch: "+str(sorted(t for t in set(actual_schema)|set(expected_schema) if actual_schema.get(t)!=expected_schema.get(t)))
    assert privileges()==expected_acl, "Ownership or effective grant mismatch"
def owner_read():
    for index in (1, 2):
        owner = f"60000000-0000-4000-8000-{index:012d}"
        trip = f"70000000-0000-4000-8000-{index:012d}"
        assert sql(f"SET ROLE authenticated; SET request.jwt.claim.sub='{owner}'; SELECT id FROM public.trips ORDER BY id")==trip
    assert sql("SELECT NOT has_table_privilege('anon','private.fixture_trip_drafts','SELECT') AND NOT has_table_privilege('authenticated','private.fixture_trip_drafts','SELECT')")=="t"
def constraint_behavior():
    # INSERT avoids the accepted-revision immutability UPDATE trigger. Each
    # invalid insert must fail at the intended CHECK, not at another guard.
    for minute in (0, 480, 1441):
        must_fail(base+["-c", f"INSERT INTO public.itinerary_days(revision_id,day_index,start_minute,end_minute,day_status) VALUES ('80000000-0000-4000-8000-000000000001',2,480,{minute},'planned')"], "itinerary_days_check")
        must_fail(base+["-c", f"INSERT INTO public.trip_preferences(trip_id,mode,days,time_zone,transport,pace,daily_start_minute,daily_end_minute) VALUES ('70000000-0000-4000-8000-000000000001','manual',3,'Asia/Makassar','car','balanced',480,{minute})"], "trip_preferences_check")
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
    constraint_behavior()
    assert sql("SELECT has_function_privilege('travel_planner_api','private.fixture_share_read(bytea)','EXECUTE') AND NOT has_function_privilege('anon','private.fixture_share_read(bytea)','EXECUTE')")=="t"
    assert sql("SET ROLE travel_planner_api; SELECT private.fixture_share_read(decode(repeat('ff',32),'hex')) IS NULL")=="t"
    return current
assert sql("SELECT inet_server_addr() IS NULL AND current_database()='travel_planner_test'")=="t"
assert sql("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()")=="0"
owner_read()
constraint_behavior()
before=inventory()
before_schema=schema()
before_acl=privileges()
assert sql("SELECT to_regclass('private.fixture_account_erase') IS NULL")=="t"
backup=socket/"pre-upgrade.dump"
run(["pg_dump", "--format=custom", "--file", str(backup), "--dbname", db])
# Refuse a fixture migration on a differently named disposable database.
run(["createdb", "travel_planner_wrong_target"])
migration=list(Path("supabase/migrations").glob("*01600_*.sql"))[0]
must_fail(["psql","-X","-v","ON_ERROR_STOP=1","-d","travel_planner_wrong_target","-f",str(migration)], "Fixture erase requires disposable local database")
# Inject a failed SQL release in a transaction; it must not leave its schema or data changed.
must_fail(base+["-c","BEGIN; CREATE TABLE private.release_fault(id integer); SELECT 1/0; COMMIT"], "division by zero")
exact(before,before_schema,before_acl)
upgrade()
after=upgraded_checks(before)
after_schema=schema()
after_acl=privileges()
# Simulate failed pre-promotion verification, with no app/workers or post-snapshot writes.
t=time.monotonic()
sql("ALTER DATABASE travel_planner_test RENAME TO travel_planner_rehearsal_failed", "postgres")
run(["createdb", db])
run(["pg_restore","--exit-on-error","--dbname",db,str(backup)])
exact(before,before_schema,before_acl)
owner_read()
constraint_behavior()
assert sql("SELECT to_regclass('private.fixture_account_erase') IS NULL")=="t"
ms=round((time.monotonic()-t)*1000)
assert ms <= 600000
upgrade()
assert upgraded_checks(before)==after
exact(after,after_schema,after_acl)
print(f"Mock migration 015→017: {len(before)} prior tables preserved; {len(after)} final tables; wrong DB, injected failure and time bounds denied; rollback {ms} ms; exact schema/data restored; reapply passed.")

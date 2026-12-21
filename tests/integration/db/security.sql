\set ON_ERROR_STOP on
BEGIN;
\ir security-fixtures.sql
-- DB-09/10: A/B scoped reads and direct mutation denial.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.trips)<>1 OR EXISTS(SELECT 1 FROM public.trips WHERE title='Test owner B') THEN RAISE EXCEPTION 'A sees B'; END IF;
 IF (SELECT count(*) FROM public.trip_selections)<>1 OR (SELECT count(*) FROM public.itinerary_revisions)<>1 OR (SELECT count(*) FROM public.itinerary_days)<>1 THEN RAISE EXCEPTION 'A child scope leak'; END IF;
 BEGIN PERFORM input_snapshot FROM public.itinerary_revisions; RAISE EXCEPTION 'raw snapshot exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.trips SET title='unauthorized'; RAISE EXCEPTION 'owner direct write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM private.generation_jobs; RAISE EXCEPTION 'private read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.trips)<>1 OR EXISTS(SELECT 1 FROM public.trips WHERE title='Test owner A') THEN RAISE EXCEPTION 'B sees A'; END IF;
 IF (SELECT count(*) FROM public.itinerary_days)<>1 THEN RAISE EXCEPTION 'B child scope leak'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM 1 FROM public.trips; RAISE EXCEPTION 'anonymous trip read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.destinations; RAISE EXCEPTION 'anonymous draft catalog read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- DB-11: narrow guest read through trusted API, not direct DB grants.
SET LOCAL ROLE travel_planner_api;
DO $$ BEGIN
 IF (SELECT count(*) FROM private.guest_job_status(decode(repeat('11',32),'hex'),'b0000000-0000-4000-8000-000000000001'))<>1 THEN RAISE EXCEPTION 'guest own status denied'; END IF;
 IF EXISTS(SELECT 1 FROM private.guest_job_status(decode(repeat('11',32),'hex'),'b0000000-0000-4000-8000-000000000002')) THEN RAISE EXCEPTION 'guest scope leak'; END IF;
 BEGIN PERFORM 1 FROM private.generation_jobs; RAISE EXCEPTION 'API raw read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Fence and sequential competing claim checks; actual concurrent race remains separate.
SET LOCAL ROLE travel_planner_worker;
DO $$ DECLARE a record; b record; BEGIN
 SELECT * INTO a FROM private.claim_job(1::smallint,'test',2,interval '2 min');
 SELECT * INTO b FROM private.claim_job(1::smallint,'test',2,interval '2 min');
 IF a.id IS NULL OR b.id IS NULL OR a.id=b.id OR EXISTS(SELECT 1 FROM private.claim_job(1::smallint,'test',2,interval '2 min')) THEN RAISE EXCEPTION 'claim invalid'; END IF;
 IF NOT private.renew_job(b.id,b.fencing_token,interval '3 min') OR private.renew_job(b.id,b.fencing_token-1,interval '3 min') THEN RAISE EXCEPTION 'renew fence invalid'; END IF;
 IF private.fail_job(a.id,a.fencing_token-1,'WORKER_FAILURE') THEN RAISE EXCEPTION 'stale fence accepted'; END IF;
 IF NOT private.fail_job(a.id,a.fencing_token,'WORKER_FAILURE') OR private.fail_job(a.id,a.fencing_token,'WORKER_FAILURE') THEN RAISE EXCEPTION 'terminal fence invalid'; END IF;
 BEGIN PERFORM 1 FROM private.generation_jobs; RAISE EXCEPTION 'worker raw read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Privileged unit-level transaction test: reserve remains inaccessible to worker.
INSERT INTO private.quota_buckets(id,scope_type,scope_key,metric,period_start,period_end,limit_units)
 SELECT 'c0000000-0000-4000-8000-000000000001'::uuid,'global','GLOBAL','synthetic',now()-interval '1 min',now()+interval '1 hour',5
 UNION ALL SELECT 'c0000000-0000-4000-8000-000000000002'::uuid,'actor','opaque-test-actor','synthetic',now()-interval '1 min',now()+interval '1 hour',5
 UNION ALL SELECT 'c0000000-0000-4000-8000-000000000003'::uuid,'job',id::text,'synthetic',now()-interval '1 min',now()+interval '1 hour',5 FROM private.generation_jobs WHERE status='running';
DO $$ DECLARE j record; ids uuid[]; rid uuid; BEGIN
 SELECT id,fencing_token INTO j FROM private.generation_jobs WHERE status='running';
 SELECT array_agg(id ORDER BY id) INTO ids FROM private.quota_buckets;
 rid:=private.reserve_job_units(j.id,j.fencing_token,'opaque-test-actor','test-attempt-1','synthetic',4,ids,now()+interval '1 min');
 IF rid IS NULL OR (SELECT count(*) FROM private.quota_reservation_allocations WHERE reservation_id=rid)<>3 THEN RAISE EXCEPTION 'atomic reserve missing'; END IF;
 BEGIN
  PERFORM private.reserve_job_units(j.id,j.fencing_token,'opaque-test-actor','test-attempt-2','synthetic',2,ids,now()+interval '1 min');
  RAISE EXCEPTION 'over-admission';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'quota exceeded' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.quota_buckets WHERE reserved_units<>4) OR (SELECT count(*) FROM private.quota_reservations)<>1 THEN RAISE EXCEPTION 'partial reserve'; END IF;
 IF NOT private.mark_reservation_dispatched(rid,j.id,j.fencing_token) OR private.mark_reservation_dispatched(rid,j.id,j.fencing_token) THEN RAISE EXCEPTION 'dispatch CAS failed'; END IF;
 IF NOT private.reconcile_reservation(rid,'uncertain') OR private.reconcile_reservation(rid,'release') THEN RAISE EXCEPTION 'uncertain released'; END IF;
 IF EXISTS(SELECT 1 FROM private.quota_buckets WHERE reserved_units<>4) THEN RAISE EXCEPTION 'uncertainty not conservative'; END IF;
 IF NOT private.reconcile_reservation(rid,'settle',6) OR private.reconcile_reservation(rid,'settle',6) THEN RAISE EXCEPTION 'settlement CAS failed'; END IF;
 IF EXISTS(SELECT 1 FROM private.quota_buckets WHERE reserved_units<>0 OR consumed_units<>6) THEN RAISE EXCEPTION 'settlement counters invalid'; END IF;
 IF has_function_privilege('travel_planner_worker','private.mark_reservation_dispatched(uuid,uuid,bigint)','EXECUTE') OR has_function_privilege('travel_planner_api','private.reconcile_reservation(uuid,text,bigint)','EXECUTE') THEN RAISE EXCEPTION 'ledger exposed'; END IF;
 IF has_function_privilege('travel_planner_worker','private.reserve_job_units(uuid,bigint,text,text,text,bigint,uuid[],timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'reserve exposed'; END IF;
END $$;
-- Guest cancellation and reaper; cross-scope and stale fence denied.
SET LOCAL ROLE travel_planner_api;
DO $$ BEGIN
 IF private.cancel_guest_job(decode(repeat('11',32),'hex'),'b0000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'cross guest cancel'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE j record; h bytea; n integer; BEGIN
 SELECT id,fencing_token,guest_session_id INTO j FROM private.generation_jobs WHERE status='running';
 SELECT session_token_hash INTO h FROM private.guest_sessions WHERE id=j.guest_session_id;
 IF NOT private.cancel_guest_job(h,j.id) THEN RAISE EXCEPTION 'own guest cancel failed'; END IF;
 IF private.renew_job(j.id,j.fencing_token,interval '1 min') OR private.fail_job(j.id,j.fencing_token,'WORKER_FAILURE') THEN RAISE EXCEPTION 'cancelled worker still valid'; END IF;
 n:=private.reap_jobs(2,10,interval '0');
 IF n<>1 THEN RAISE EXCEPTION 'cancel reaper affected % rows',n; END IF;
 IF (SELECT status FROM private.generation_jobs WHERE id=j.id)<>'cancelled' THEN RAISE EXCEPTION 'cancel reaper status invalid'; END IF;
 UPDATE private.guest_sessions SET revoked_at=clock_timestamp() WHERE id=j.guest_session_id;
 IF EXISTS(SELECT 1 FROM private.guest_job_status(h,j.id)) THEN RAISE EXCEPTION 'revoked guest read'; END IF;
END $$;
-- DB-23: private tables and functions are inaccessible to client roles.
DO $$ DECLARE t record; r text; BEGIN
 FOR t IN SELECT c.oid,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='private' AND c.relkind='r' LOOP
  IF NOT t.relrowsecurity THEN RAISE EXCEPTION 'private RLS inactive'; END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated','travel_planner_api','travel_planner_worker'] LOOP
   IF has_table_privilege(r,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'private direct grant'; END IF;
  END LOOP;
 END LOOP;
 IF has_schema_privilege('anon','private','USAGE') OR has_schema_privilege('authenticated','private','USAGE') THEN RAISE EXCEPTION 'private schema exposed'; END IF;
 IF has_function_privilege('authenticated','private.claim_job(smallint,text,integer,interval)','EXECUTE') THEN RAISE EXCEPTION 'claim exposed'; END IF;
END $$;
ROLLBACK;

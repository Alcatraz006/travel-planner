-- Run ONLY after WP-07.02 test checkpoint in a newly created disposable DB.
DO $$ BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'disposable DB only'; END IF;
END $$;
BEGIN;
-- Clear ONLY previous synthetic test metric, so the same inherited global cap is testable anew.
DELETE FROM private.quota_reservation_allocations a USING private.quota_reservations r WHERE a.reservation_id=r.id AND r.metric='mock_matrix_v1';
DELETE FROM private.quota_reservations WHERE metric='mock_matrix_v1';
DELETE FROM private.quota_buckets WHERE metric='mock_matrix_v1';
INSERT INTO private.guest_sessions(id,session_token_hash,expires_at) VALUES
('a2000000-0000-4000-8000-000000000001',decode(repeat('b1',32),'hex'),now()+interval '10 min');
INSERT INTO private.generation_jobs(id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,status,lease_until,fencing_token,deadline_at,expires_at) VALUES
('b2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','bound-provider',decode(repeat('b2',32),'hex'),1,'fixture-v0.1','{}','running',now()+interval '4 min',1,now()+interval '5 min',now()+interval '10 min'),
('b2000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','bound-mismatch',decode(repeat('b3',32),'hex'),1,'fixture-v0.1','{}','running',now()+interval '4 min',1,now()+interval '5 min',now()+interval '10 min');
DO $$ BEGIN
 IF has_function_privilege('travel_planner_worker','private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer)','EXECUTE')
 OR has_function_privilege('anon','private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea)','EXECUTE')
 OR has_function_privilege('travel_planner_api','private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea)','EXECUTE')
 OR NOT has_function_privilege('travel_planner_worker','private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea)','EXECUTE')
 THEN RAISE EXCEPTION 'bound role isolation failed'; END IF;
END $$;
SET LOCAL ROLE travel_planner_worker;
DO $$
DECLARE job uuid:='b2000000-0000-4000-8000-000000000002'; a bytea:=decode(repeat('01',32),'hex'); b bytea:=decode(repeat('02',32),'hex'); r jsonb; rid uuid;
BEGIN
 r:=private.mock_quota_reserve_bound(job,1,0,0,1,2,a); IF r->>'kind'<>'reserved' THEN RAISE EXCEPTION 'first bound reserve failed'; END IF;
 rid:=(r->>'id')::uuid;
 IF NOT private.mock_quota_dispatch(job,1,rid) OR NOT private.mock_quota_finish(job,1,rid,'timeout') THEN RAISE EXCEPTION 'timeout mark failed'; END IF;
 r:=private.mock_quota_reserve_bound(job,1,0,1,1,2,b); IF r->>'kind'<>'denied' THEN RAISE EXCEPTION 'same size different digest allowed'; END IF;
 r:=private.mock_quota_reserve_bound(job,1,0,1,1,2,a); IF r->>'kind'<>'reserved' THEN RAISE EXCEPTION 'identical retry denied'; END IF;
 rid:=(r->>'id')::uuid;
 IF NOT private.mock_quota_dispatch(job,1,rid) OR NOT private.mock_quota_finish(job,1,rid,'ok') THEN RAISE EXCEPTION 'bound retry settle failed'; END IF;
 IF private.mock_quota_reserve_bound(job,1,0,1,1,2,a)->>'kind'<>'duplicate' THEN RAISE EXCEPTION 'repeated retry permitted'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM private.quota_reservations WHERE job_id='b2000000-0000-4000-8000-000000000002' AND mock_request_digest=decode(repeat('01',32),'hex'))<>2
 THEN RAISE EXCEPTION 'digest accounting mismatch'; END IF;
 IF (SELECT reserved_units+consumed_units FROM private.quota_buckets WHERE metric='mock_matrix_v1' AND scope_type='global')<>4 THEN RAISE EXCEPTION 'mismatched retry consumed quota'; END IF;
END $$;
COMMIT;

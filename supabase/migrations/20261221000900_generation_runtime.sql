BEGIN;
-- Trusted local fixture runtime. No direct client access, live provider or revision writes.
CREATE FUNCTION private.fixture_actor_active(p_owner uuid,p_guest uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (p_owner IS NULL)<>(p_guest IS NULL) AND (
  (p_owner IS NOT NULL AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_owner)) OR
  (p_guest IS NOT NULL AND EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=p_guest AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp())))
$$;
CREATE FUNCTION private.fixture_generation_dto(j private.generation_jobs)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',j.id,'status',j.status,'stage',j.stage,
 'createdAt',j.created_at,'expiresAt',j.expires_at,'pollAfterMs',CASE WHEN j.status IN ('queued','running') THEN 1500 ELSE NULL END,
 'cancelRequested',j.cancel_requested_at IS NOT NULL,'result',j.result_proposal,'errorCode',j.error_code,'cloudContext',NULL)
$$;
CREATE FUNCTION private.fixture_guest_find(p_hash bytea)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',g.id,'digest',encode(g.session_token_hash,'hex'),'expiresAt',floor(extract(epoch FROM g.expires_at)*1000)::bigint,'revoked',g.revoked_at IS NOT NULL)
 FROM private.guest_sessions g WHERE g.session_token_hash=p_hash
$$;
CREATE FUNCTION private.fixture_guest_create(p_id uuid,p_hash bytea,p_expires timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF p_id IS NULL OR octet_length(p_hash) IS DISTINCT FROM 32 OR p_expires IS NULL OR p_expires<=clock_timestamp() OR p_expires>clock_timestamp()+interval '24 hours' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(505,1);
 IF (SELECT count(*) FROM private.guest_sessions WHERE expires_at>clock_timestamp() AND revoked_at IS NULL)>=256 THEN RETURN false; END IF;
 INSERT INTO private.guest_sessions(id,session_token_hash,expires_at) VALUES(p_id,p_hash,p_expires) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
CREATE FUNCTION private.admit_fixture_generation(p_owner uuid,p_guest uuid,p_key text,p_hash bytea,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; t timestamptz;
BEGIN
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(p_hash) IS DISTINCT FROM 32
 OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text)>32768
 OR p_input->>'intent' IS DISTINCT FROM 'generate' OR p_input->'cloudContext' IS DISTINCT FROM 'null'::jsonb
 OR p_input->'edit' IS DISTINCT FROM 'null'::jsonb OR p_input->'input'->>'schemaVersion' IS DISTINCT FROM '1'
 OR p_input->'input'->>'mode' IS DISTINCT FROM 'manual' THEN RAISE EXCEPTION 'invalid generation admission'; END IF;
 -- Short serialized admission for this bounded local queue: duplicate check and both caps atomic.
 PERFORM pg_advisory_xact_lock(505,2);
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND idempotency_key=p_key;
 IF FOUND THEN
  IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
  IF j.input_fingerprint IS DISTINCT FROM p_hash OR j.input_snapshot IS DISTINCT FROM p_input OR j.engine_version<>'fixture-v0.1' THEN RETURN jsonb_build_object('kind','conflict'); END IF;
  RETURN jsonb_build_object('kind','replay','generation',private.fixture_generation_dto(j));
 END IF;
 IF (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running'))>=128
 OR (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running') AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest)>=4
 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 t:=clock_timestamp();
 INSERT INTO private.generation_jobs(owner_id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,created_at,updated_at,available_at,deadline_at,expires_at)
 VALUES(p_owner,p_guest,p_key,p_hash,1,'fixture-v0.1',p_input,t,t,t,t+interval '120 seconds',t+interval '1 hour') RETURNING * INTO j;
 RETURN jsonb_build_object('kind','created','generation',private.fixture_generation_dto(j));
END $$;
CREATE FUNCTION private.read_fixture_generation(p_owner uuid,p_guest uuid,p_job uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE;
BEGIN
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND engine_version='fixture-v0.1';
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF j.expires_at<=statement_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
 RETURN jsonb_build_object('kind','found','generation',private.fixture_generation_dto(j));
END $$;
CREATE FUNCTION private.cancel_fixture_generation(p_owner uuid,p_guest uuid,p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE;
BEGIN
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND engine_version='fixture-v0.1' FOR UPDATE;
 IF NOT FOUND OR NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
 IF j.status IN ('queued','running') THEN
  UPDATE private.generation_jobs SET cancel_requested_at=coalesce(cancel_requested_at,clock_timestamp()),
  status=CASE WHEN j.status='queued' THEN 'cancelled' ELSE j.status END,
  finished_at=CASE WHEN j.status='queued' THEN clock_timestamp() ELSE NULL END,updated_at=clock_timestamp()
  WHERE id=j.id RETURNING * INTO j;
 END IF;
 RETURN jsonb_build_object('kind','found','generation',private.fixture_generation_dto(j));
END $$;
CREATE FUNCTION private.fixture_job_stage(p_job uuid,p_fence bigint,p_stage text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF p_stage IS NULL OR p_stage NOT IN ('validate','candidates','routing','schedule','validate_result') THEN RETURN false; END IF;
 UPDATE private.generation_jobs j SET stage=p_stage,updated_at=clock_timestamp()
 WHERE id=p_job AND engine_version='fixture-v0.1' AND status='running' AND fencing_token=p_fence
 AND lease_until>clock_timestamp() AND deadline_at>clock_timestamp() AND cancel_requested_at IS NULL
 AND private.fixture_actor_active(j.owner_id,j.guest_session_id);
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
CREATE FUNCTION private.finish_fixture_generation(p_job uuid,p_fence bigint,p_result jsonb,p_error text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; n integer;
BEGIN
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job AND engine_version='fixture-v0.1' FOR UPDATE;
 IF NOT FOUND OR j.status<>'running' OR j.fencing_token IS DISTINCT FROM p_fence OR j.lease_until<=clock_timestamp()
 OR j.deadline_at<=clock_timestamp() OR j.cancel_requested_at IS NOT NULL OR NOT private.fixture_actor_active(j.owner_id,j.guest_session_id) THEN RETURN false; END IF;
 IF p_result IS NOT NULL THEN
  IF p_error IS NOT NULL OR jsonb_typeof(p_result) IS DISTINCT FROM 'object' OR octet_length(p_result::text)>65536
  OR coalesce(p_result->>'status','') NOT IN ('ready','partial') OR p_result->>'dataMode' IS DISTINCT FROM 'fixture'
  OR p_result->>'routeValidation' IS DISTINCT FROM 'fixture_only' OR p_result->>'engineVersion' IS DISTINCT FROM j.engine_version
  OR p_result->'input' IS DISTINCT FROM j.input_snapshot->'input' OR p_result->>'schemaVersion' IS DISTINCT FROM '1'
  OR jsonb_typeof(p_result->'days') IS DISTINCT FROM 'array' OR jsonb_typeof(p_result->'candidates') IS DISTINCT FROM 'array'
  OR jsonb_typeof(p_result->'unplaced') IS DISTINCT FROM 'array' OR jsonb_typeof(p_result->'warnings') IS DISTINCT FROM 'array'
  THEN RETURN false; END IF;
 ELSE
  IF p_error IS NULL OR p_error NOT IN ('WORKER_FAILURE','VALIDATION_FAILED','CONFLICT_REQUIRES_REVIEW','DATA_RIGHTS_BLOCKED') THEN RETURN false; END IF;
 END IF;
 UPDATE private.generation_jobs SET status=coalesce(p_result->>'status','failed'),result_proposal=p_result,error_code=p_error,
 stage='validate_result',lease_until=NULL,finished_at=clock_timestamp(),updated_at=clock_timestamp()
 WHERE id=j.id AND lease_until>clock_timestamp() AND deadline_at>clock_timestamp() AND cancel_requested_at IS NULL
 AND private.fixture_actor_active(j.owner_id,j.guest_session_id);
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
CREATE FUNCTION private.retry_fixture_generation(p_job uuid,p_fence bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 UPDATE private.generation_jobs j SET status='queued',stage=NULL,lease_until=NULL,fencing_token=fencing_token+1,
 available_at=clock_timestamp()+interval '1 second',updated_at=clock_timestamp()
 WHERE id=p_job AND engine_version='fixture-v0.1' AND status='running' AND fencing_token=p_fence AND attempt_count<2
 AND lease_until>clock_timestamp() AND deadline_at>clock_timestamp()+interval '1 second'
 AND cancel_requested_at IS NULL AND private.fixture_actor_active(j.owner_id,j.guest_session_id);
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
CREATE FUNCTION private.reap_fixture_jobs(p_max_attempts integer,p_limit integer,p_retry_delay interval)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF p_max_attempts IS NULL OR p_max_attempts<1 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
 OR p_retry_delay IS NULL OR p_retry_delay<interval '0' THEN RAISE EXCEPTION 'invalid reaper configuration'; END IF;
 WITH selected AS (
 SELECT j.id,CASE
 WHEN j.cancel_requested_at IS NOT NULL OR j.expires_at<=statement_timestamp()
 OR (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>statement_timestamp())) THEN 'cancelled'
 WHEN j.deadline_at<=statement_timestamp()+p_retry_delay OR j.attempt_count>=p_max_attempts THEN 'failed'
 ELSE 'queued' END AS next_status
 FROM private.generation_jobs j WHERE j.engine_version='fixture-v0.1' AND j.status IN ('queued','running')
 AND (j.cancel_requested_at IS NOT NULL OR j.deadline_at<=statement_timestamp() OR (j.status='running' AND j.lease_until<=statement_timestamp())
 OR (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>statement_timestamp())))
 ORDER BY j.id LIMIT p_limit FOR UPDATE OF j SKIP LOCKED
 )
 UPDATE private.generation_jobs j SET status=s.next_status,lease_until=NULL,fencing_token=j.fencing_token+1,
 available_at=CASE WHEN s.next_status='queued' THEN statement_timestamp()+p_retry_delay ELSE j.available_at END,
 finished_at=CASE WHEN s.next_status='queued' THEN NULL ELSE statement_timestamp() END,
 error_code=CASE WHEN s.next_status='failed' THEN CASE WHEN j.deadline_at<=statement_timestamp()+p_retry_delay THEN 'DEADLINE_EXCEEDED' ELSE 'WORKER_FAILURE' END ELSE NULL END,
 stage=NULL,updated_at=statement_timestamp()
 FROM selected s WHERE j.id=s.id;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;

-- Local retention: owned 410 tombstone during the bounded replay window, then delete only expired fixture jobs.
CREATE FUNCTION private.purge_fixture_generations()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 DELETE FROM private.generation_jobs WHERE id IN (
 SELECT id FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('ready','partial','failed','cancelled')
 AND expires_at<=clock_timestamp()-interval '24 hours' ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED);
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION private.fixture_actor_active(uuid,uuid),private.fixture_generation_dto(private.generation_jobs),
 private.fixture_guest_find(bytea),private.fixture_guest_create(uuid,bytea,timestamptz),
 private.admit_fixture_generation(uuid,uuid,text,bytea,jsonb),private.read_fixture_generation(uuid,uuid,uuid),private.cancel_fixture_generation(uuid,uuid,uuid),
 private.fixture_job_stage(uuid,bigint,text),private.finish_fixture_generation(uuid,bigint,jsonb,text),private.retry_fixture_generation(uuid,bigint),private.reap_fixture_jobs(integer,integer,interval),private.purge_fixture_generations()
 FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.fixture_guest_find(bytea),private.fixture_guest_create(uuid,bytea,timestamptz),
 private.admit_fixture_generation(uuid,uuid,text,bytea,jsonb),private.read_fixture_generation(uuid,uuid,uuid),private.cancel_fixture_generation(uuid,uuid,uuid) TO travel_planner_api;
GRANT EXECUTE ON FUNCTION private.fixture_job_stage(uuid,bigint,text),private.finish_fixture_generation(uuid,bigint,jsonb,text),private.retry_fixture_generation(uuid,bigint),private.reap_fixture_jobs(integer,integer,interval),private.purge_fixture_generations() TO travel_planner_worker;
COMMIT;

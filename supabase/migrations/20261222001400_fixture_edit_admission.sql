BEGIN;
-- Permit a new edit job only against an owned, unexpired terminal fixture proposal. No revision writes.
CREATE OR REPLACE FUNCTION private.admit_fixture_generation(p_owner uuid,p_guest uuid,p_key text,p_hash bytea,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; b private.generation_jobs%ROWTYPE; t timestamptz;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(p_hash) IS DISTINCT FROM 32
 OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text)>32768
 OR coalesce(p_input->>'intent','') NOT IN ('generate','edit') OR p_input->'cloudContext' IS DISTINCT FROM 'null'::jsonb
 OR (p_input->>'intent'='generate' AND p_input->'edit' IS DISTINCT FROM 'null'::jsonb)
 OR (p_input->>'intent'='edit' AND (jsonb_typeof(p_input->'edit') IS DISTINCT FROM 'object' OR coalesce(p_input->'edit'->>'baseGenerationId','') !~ '^[0-9a-fA-F-]{36}$' OR p_input->'input'->>'mode' IS DISTINCT FROM 'manual'))
 OR p_input->'input'->>'schemaVersion' IS DISTINCT FROM '1'
 OR coalesce(p_input->'input'->>'mode','') NOT IN ('manual','auto') THEN RAISE EXCEPTION 'invalid generation admission'; END IF;
 -- Short serialized admission for this bounded local queue: duplicate check and both caps atomic.
 PERFORM pg_advisory_xact_lock(505,2);
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND idempotency_key=p_key;
 IF FOUND THEN
  IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
  IF j.input_fingerprint IS DISTINCT FROM p_hash OR j.input_snapshot IS DISTINCT FROM p_input OR j.engine_version<>'fixture-v0.1' THEN RETURN jsonb_build_object('kind','conflict'); END IF;
  RETURN jsonb_build_object('kind','replay','generation',private.fixture_generation_dto(j));
 END IF;
 IF p_input->>'intent'='edit' THEN
  SELECT * INTO b FROM private.generation_jobs WHERE id=(p_input->'edit'->>'baseGenerationId')::uuid AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND engine_version='fixture-v0.1' FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
  IF b.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
  IF b.status NOT IN ('ready','partial') OR b.result_proposal->>'dataMode' IS DISTINCT FROM 'fixture' OR b.result_proposal->>'routeValidation' IS DISTINCT FROM 'fixture_only' THEN RETURN jsonb_build_object('kind','missing'); END IF;
 END IF;
 IF (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running'))>=128
 OR (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running') AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest)>=4
 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 t:=clock_timestamp();
 INSERT INTO private.generation_jobs(owner_id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,created_at,updated_at,available_at,deadline_at,expires_at)
 VALUES(p_owner,p_guest,p_key,p_hash,1,'fixture-v0.1',p_input,t,t,t,t+interval '120 seconds',t+interval '1 hour') RETURNING * INTO j;
 RETURN jsonb_build_object('kind','created','generation',private.fixture_generation_dto(j));
END $$;
-- The worker can read only the base of its currently running fenced edit job, never an arbitrary ID.
CREATE FUNCTION private.fixture_edit_base(p_job uuid,p_fence bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; b private.generation_jobs%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN NULL; END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job AND engine_version='fixture-v0.1' AND status='running' AND fencing_token=p_fence AND lease_until>clock_timestamp() AND deadline_at>clock_timestamp() AND cancel_requested_at IS NULL;
 IF NOT FOUND OR j.input_snapshot->>'intent' IS DISTINCT FROM 'edit' OR NOT private.fixture_actor_active(j.owner_id,j.guest_session_id) THEN RETURN NULL; END IF;
 SELECT * INTO b FROM private.generation_jobs WHERE id=(j.input_snapshot->'edit'->>'baseGenerationId')::uuid AND owner_id IS NOT DISTINCT FROM j.owner_id AND guest_session_id IS NOT DISTINCT FROM j.guest_session_id AND engine_version='fixture-v0.1' AND status IN ('ready','partial') AND expires_at>clock_timestamp();
 IF NOT FOUND OR b.result_proposal->>'dataMode' IS DISTINCT FROM 'fixture' OR b.result_proposal->>'routeValidation' IS DISTINCT FROM 'fixture_only' THEN RETURN NULL; END IF;
 RETURN b.result_proposal;
END $$;
REVOKE ALL ON FUNCTION private.fixture_edit_base(uuid,bigint) FROM PUBLIC,anon,authenticated,travel_planner_api;
GRANT EXECUTE ON FUNCTION private.fixture_edit_base(uuid,bigint) TO travel_planner_worker;
COMMIT;

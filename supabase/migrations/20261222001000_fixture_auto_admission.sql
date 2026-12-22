BEGIN;
-- Replace only local fixture admission mode gate; original grants, scope, atomic limits and fences unchanged.
CREATE OR REPLACE FUNCTION private.admit_fixture_generation(p_owner uuid,p_guest uuid,p_key text,p_hash bytea,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; t timestamptz;
BEGIN
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(p_hash) IS DISTINCT FROM 32
 OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text)>32768
 OR p_input->>'intent' IS DISTINCT FROM 'generate' OR p_input->'cloudContext' IS DISTINCT FROM 'null'::jsonb
 OR p_input->'edit' IS DISTINCT FROM 'null'::jsonb OR p_input->'input'->>'schemaVersion' IS DISTINCT FROM '1'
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
 IF (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running'))>=128
 OR (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running') AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest)>=4
 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 t:=clock_timestamp();
 INSERT INTO private.generation_jobs(owner_id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,created_at,updated_at,available_at,deadline_at,expires_at)
 VALUES(p_owner,p_guest,p_key,p_hash,1,'fixture-v0.1',p_input,t,t,t,t+interval '120 seconds',t+interval '1 hour') RETURNING * INTO j;
 RETURN jsonb_build_object('kind','created','generation',private.fixture_generation_dto(j));
END $$;
COMMIT;

BEGIN;
ALTER TABLE private.quota_reservations ADD COLUMN mock_request_digest bytea
 CHECK(mock_request_digest IS NULL OR octet_length(mock_request_digest)=32);

CREATE FUNCTION private.mock_quota_reserve_bound(p_job uuid,p_fence bigint,p_batch integer,p_retry integer,p_origins integer,p_destinations integer,p_digest bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; prior private.quota_reservations%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR p_digest IS NULL OR octet_length(p_digest)<>32
 OR p_job IS NULL OR p_fence IS NULL OR p_batch IS NULL OR p_retry IS NULL THEN RETURN '{"kind":"denied"}'; END IF;
 -- Lock job before checking previous binding and reserve; old wrapper repeats fence/cap validation.
 PERFORM 1 FROM private.generation_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"kind":"denied"}'; END IF;
 IF p_retry=1 THEN
  SELECT * INTO prior FROM private.quota_reservations WHERE job_id=p_job AND metric='mock_matrix_v1'
    AND attempt_key='mock_matrix_v1:'||p_job::text||':'||p_batch::text||':0' FOR UPDATE;
  IF NOT FOUND OR prior.mock_request_digest IS DISTINCT FROM p_digest OR prior.state<>'uncertain' THEN RETURN '{"kind":"denied"}'; END IF;
 END IF;
 result:=private.mock_quota_reserve(p_job,p_fence,p_batch,p_retry,p_origins,p_destinations);
 IF result->>'kind'='reserved' THEN
  UPDATE private.quota_reservations SET mock_request_digest=p_digest WHERE id=(result->>'id')::uuid;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.mock_quota_reserve_bound(uuid,bigint,integer,integer,integer,integer,bytea) TO travel_planner_worker;
-- Old unbound reserve is internal after migration 012. WP-07.02 regression runs against its 011 checkpoint first.
REVOKE EXECUTE ON FUNCTION private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer) FROM travel_planner_worker;
COMMIT;

BEGIN;
-- Local-only synthetic refresh admissions. Neither route payload nor provider data is persisted.
CREATE TABLE private.fixture_preview_admissions(
 scope text NOT NULL,
 request_key text NOT NULL CHECK(length(request_key) BETWEEN 16 AND 128),
 job_id uuid NOT NULL REFERENCES private.generation_jobs(id) ON DELETE CASCADE,
 admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(scope,request_key)
);
ALTER TABLE private.fixture_preview_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.fixture_preview_admissions FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
CREATE INDEX fixture_preview_admissions_time ON private.fixture_preview_admissions(admitted_at);
CREATE FUNCTION private.admit_fixture_preview(p_owner uuid,p_guest uuid,p_key text,p_job uuid,p_day integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; s text; t timestamptz;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9._~-]{16,128}$' OR p_day IS NULL OR p_day NOT BETWEEN 1 AND 7 THEN RETURN jsonb_build_object('kind','invalid_day'); END IF;
 IF NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 s=CASE WHEN p_owner IS NOT NULL THEN 'account:'||p_owner::text ELSE 'guest:'||p_guest::text END;
 -- One bounded local lock makes replay and both rate caps atomic.
 PERFORM pg_advisory_xact_lock(704013);
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job AND owner_id IS NOT DISTINCT FROM p_owner AND guest_session_id IS NOT DISTINCT FROM p_guest AND engine_version='fixture-v0.1' FOR SHARE;
 IF NOT FOUND OR NOT private.fixture_actor_active(p_owner,p_guest) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 t=clock_timestamp();
 IF j.expires_at<=t THEN RETURN jsonb_build_object('kind','expired'); END IF;
 IF j.status NOT IN ('ready','partial') OR j.result_proposal->>'dataMode' IS DISTINCT FROM 'fixture' OR j.result_proposal->>'routeValidation' IS DISTINCT FROM 'fixture_only' THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j.result_proposal->'days') d WHERE d->'dayIndex'=to_jsonb(p_day)) THEN RETURN jsonb_build_object('kind','invalid_day'); END IF;
 IF EXISTS(SELECT 1 FROM private.fixture_preview_admissions WHERE scope=s AND request_key=p_key) THEN RETURN jsonb_build_object('kind','replay'); END IF;
 IF (SELECT count(*) FROM private.fixture_preview_admissions WHERE scope=s AND admitted_at>t-interval '1 minute')>=8
 OR (SELECT count(*) FROM private.fixture_preview_admissions WHERE admitted_at>t-interval '1 minute')>=128 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 INSERT INTO private.fixture_preview_admissions(scope,request_key,job_id,admitted_at) VALUES(s,p_key,p_job,t);
 RETURN jsonb_build_object('kind','admitted','proposal',j.result_proposal);
END $$;
REVOKE ALL ON FUNCTION private.admit_fixture_preview(uuid,uuid,text,uuid,integer) FROM PUBLIC,anon,authenticated,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.admit_fixture_preview(uuid,uuid,text,uuid,integer) TO travel_planner_api;
COMMIT;

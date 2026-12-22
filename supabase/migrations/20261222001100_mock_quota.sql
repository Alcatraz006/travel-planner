BEGIN;
-- Dedicated synthetic metric; no live SKU, credentials, network, or public API.
ALTER TABLE private.quota_reservations ADD COLUMN mock_fence bigint CHECK(mock_fence IS NULL OR mock_fence>=0);

CREATE FUNCTION private.mock_quota_reserve(p_job uuid,p_fence bigint,p_batch integer,p_retry integer,p_origins integer,p_destinations integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 j private.generation_jobs%ROWTYPE; t timestamptz; day_start timestamptz; day_end timestamptz;
 actor text; k text; prior text; units bigint; ids uuid[]; reservation uuid; expiry timestamptz;
 metric_name CONSTANT text:='mock_matrix_v1';
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN '{"kind":"denied"}'; END IF;
 IF p_job IS NULL OR p_fence IS NULL OR p_batch IS NULL OR p_batch NOT BETWEEN 0 AND 63
 OR p_retry IS NULL OR p_retry NOT IN (0,1) OR p_origins IS NULL OR p_origins NOT BETWEEN 1 AND 64
 OR p_destinations IS NULL OR p_destinations NOT BETWEEN 1 AND 64 THEN RETURN '{"kind":"denied"}'; END IF;
 units:=p_origins::bigint*p_destinations;
 IF units>64 THEN RETURN '{"kind":"limited"}'; END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.engine_version<>'fixture-v0.1' OR j.status<>'running' OR j.fencing_token<>p_fence
 OR j.cancel_requested_at IS NOT NULL OR j.lease_until<=clock_timestamp() OR j.deadline_at<=clock_timestamp()
 OR (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()))
 THEN RETURN '{"kind":"denied"}'; END IF;
 -- Actor is server-derived; callers cannot choose actor, bucket, SKU, limits or period.
 actor:=CASE WHEN j.owner_id IS NOT NULL THEN 'account:'||j.owner_id::text ELSE 'guest:'||j.guest_session_id::text END;
 PERFORM pg_advisory_xact_lock(hashtextextended('mock_matrix_v1:'||actor,0));
 t:=clock_timestamp();
 day_start:=date_trunc('day',t,'UTC'); day_end:=day_start+interval '24 hours';
 expiry:=least(j.lease_until,j.deadline_at,day_end,t+interval '15 seconds');
 IF expiry<=t THEN RETURN '{"kind":"denied"}'; END IF;
 k:='mock_matrix_v1:'||p_job::text||':'||p_batch::text||':'||p_retry::text;
 prior:='mock_matrix_v1:'||p_job::text||':'||p_batch::text||':0';
 -- Even after worker restart, the same logical attempt cannot be dispatched twice.
 IF EXISTS(SELECT 1 FROM private.quota_reservations r WHERE r.attempt_key=k) THEN RETURN '{"kind":"duplicate"}'; END IF;
 IF p_retry=1 AND NOT EXISTS(SELECT 1 FROM private.quota_reservations r WHERE r.attempt_key=prior AND r.metric=metric_name
 AND r.job_id=p_job AND r.actor_key=actor AND r.state='uncertain' AND r.reserved_units=units) THEN RETURN '{"kind":"denied"}'; END IF;
 -- Rolling attempt cap includes released and uncertain reservations; daily caps count units.
 IF (SELECT count(*) FROM private.quota_reservations r WHERE r.metric=metric_name AND r.actor_key=actor AND r.created_at>t-interval '1 minute')>=8
 THEN RETURN '{"kind":"limited"}'; END IF;
 INSERT INTO private.quota_buckets(scope_type,scope_key,metric,period_start,period_end,limit_units) VALUES
 ('global','GLOBAL',metric_name,day_start,day_end,256),
 ('actor',actor,metric_name,day_start,day_end,128),
 ('job',p_job::text,metric_name,j.created_at,j.deadline_at,64)
 ON CONFLICT(scope_type,scope_key,metric,period_start,period_end) DO NOTHING;
 SELECT array_agg(b.id ORDER BY b.id) INTO ids FROM private.quota_buckets b
 WHERE b.metric=metric_name AND ((b.scope_type='global' AND b.scope_key='GLOBAL' AND b.period_start=day_start AND b.period_end=day_end AND b.limit_units=256)
 OR (b.scope_type='actor' AND b.scope_key=actor AND b.period_start=day_start AND b.period_end=day_end AND b.limit_units=128)
 OR (b.scope_type='job' AND b.scope_key=p_job::text AND b.period_start=j.created_at AND b.period_end=j.deadline_at AND b.limit_units=64));
 IF cardinality(ids) IS DISTINCT FROM 3 THEN RETURN '{"kind":"denied"}'; END IF;
 BEGIN
  reservation:=private.reserve_job_units(p_job,p_fence,actor,k,metric_name,units,ids,expiry);
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='quota exceeded' THEN RETURN '{"kind":"limited"}'; END IF;
  RETURN '{"kind":"denied"}';
 END;
 UPDATE private.quota_reservations SET mock_fence=p_fence WHERE id=reservation;
 RETURN jsonb_build_object('kind','reserved','id',reservation);
END $$;

CREATE FUNCTION private.mock_quota_dispatch(p_job uuid,p_fence bigint,p_reservation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.quota_reservations r WHERE r.id=p_reservation AND r.job_id=p_job AND r.mock_fence=p_fence AND r.metric='mock_matrix_v1') THEN RETURN false; END IF;
 RETURN private.mark_reservation_dispatched(p_reservation,p_job,p_fence);
END $$;

CREATE FUNCTION private.mock_quota_finish(p_job uuid,p_fence bigint,p_reservation uuid,p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r private.quota_reservations%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN false; END IF;
 SELECT * INTO r FROM private.quota_reservations WHERE id=p_reservation AND job_id=p_job AND mock_fence=p_fence AND metric='mock_matrix_v1' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- A stale worker can reconcile only its already-dispatched attempt, never dispatch new work.
 -- Full units for 429 and success; unknown charge remains reserved until reconciled.
 IF p_outcome='timeout' THEN RETURN private.reconcile_reservation(r.id,'uncertain',NULL); END IF;
 IF p_outcome IN ('ok','429','reconcile_full') THEN RETURN private.reconcile_reservation(r.id,'settle',r.reserved_units); END IF;
 RETURN false;
END $$;

CREATE FUNCTION private.mock_quota_reap()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r record; n integer:=0;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN 0; END IF;
 -- Expired reservations known never dispatched may be released. Dispatched ones remain charged.
 FOR r IN SELECT id,state FROM private.quota_reservations WHERE metric='mock_matrix_v1' AND mock_fence IS NOT NULL
 AND state IN ('reserved','dispatched') AND expires_at<=clock_timestamp()
 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED LOOP
  IF private.reconcile_reservation(r.id,CASE WHEN r.state='reserved' THEN 'release' ELSE 'uncertain' END,NULL) THEN n:=n+1; END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer),private.mock_quota_dispatch(uuid,bigint,uuid),private.mock_quota_finish(uuid,bigint,uuid,text),private.mock_quota_reap() FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.mock_quota_reserve(uuid,bigint,integer,integer,integer,integer),private.mock_quota_dispatch(uuid,bigint,uuid),private.mock_quota_finish(uuid,bigint,uuid,text),private.mock_quota_reap() TO travel_planner_worker;
COMMIT;

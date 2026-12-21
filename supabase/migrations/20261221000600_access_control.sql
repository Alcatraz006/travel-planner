BEGIN;
-- No client writes. Only signed account ownership can read its own trips.
-- Safe published catalog projections remain fail closed until rights field mapping is reviewed.
GRANT SELECT ON public.trips,public.trip_preferences,public.trip_selections TO authenticated;
-- Restrict raw snapshots, provenance and catalog-derived text until the approved
-- rights-aware BFF projection can redact withdrawn source fields.
GRANT SELECT(id,trip_id,version,base_revision_id,accepted_at,engine_version,schema_version,mode,days,start_date,time_zone,validation_status,partial_acknowledged)
 ON public.itinerary_revisions TO authenticated;
GRANT SELECT(revision_id,destination_id,origin,required) ON public.revision_candidates TO authenticated;
GRANT SELECT(id,revision_id,day_index,local_date,start_minute,end_minute,day_status) ON public.itinerary_days TO authenticated;
GRANT SELECT(id,revision_id,day_id,destination_id,sequence_no,locked,schedule_status) ON public.itinerary_items TO authenticated;
GRANT SELECT(revision_id,destination_id,reason_codes) ON public.unscheduled_items TO authenticated;
CREATE POLICY trips_owner_read ON public.trips FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));
CREATE POLICY preferences_owner_read ON public.trip_preferences FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.trips t WHERE t.id=trip_preferences.trip_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY selections_owner_read ON public.trip_selections FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.trips t WHERE t.id=trip_selections.trip_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY revision_owner_read ON public.itinerary_revisions FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.trips t WHERE t.id=itinerary_revisions.trip_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY candidates_owner_read ON public.revision_candidates FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.itinerary_revisions r JOIN public.trips t ON t.id=r.trip_id WHERE r.id=revision_candidates.revision_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY days_owner_read ON public.itinerary_days FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.itinerary_revisions r JOIN public.trips t ON t.id=r.trip_id WHERE r.id=itinerary_days.revision_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY items_owner_read ON public.itinerary_items FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.itinerary_revisions r JOIN public.trips t ON t.id=r.trip_id WHERE r.id=itinerary_items.revision_id AND t.owner_id=(SELECT auth.uid())));
CREATE POLICY unscheduled_owner_read ON public.unscheduled_items FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.itinerary_revisions r JOIN public.trips t ON t.id=r.trip_id WHERE r.id=unscheduled_items.revision_id AND t.owner_id=(SELECT auth.uid())));
-- Roles are NOLOGIN and not assigned to any client or live service.
CREATE ROLE travel_planner_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE travel_planner_api NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA private TO travel_planner_worker,travel_planner_api;
-- Trusted API must verify cookie/CSRF before invoking scoped read; no raw token is persisted.
CREATE FUNCTION private.guest_job_status(p_token_hash bytea,p_job_id uuid)
RETURNS TABLE(id uuid,status text,stage text,error_code text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT j.id,j.status,j.stage,j.error_code
 FROM private.generation_jobs j JOIN private.guest_sessions g ON g.id=j.guest_session_id
 WHERE j.id=p_job_id AND g.session_token_hash=p_token_hash AND g.revoked_at IS NULL
 AND g.expires_at>statement_timestamp() AND j.expires_at>statement_timestamp();
$$;
REVOKE ALL ON FUNCTION private.guest_job_status(bytea,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.guest_job_status(bytea,uuid) TO travel_planner_api;
-- Claim only supported queued jobs of valid actor, in deterministic order.
CREATE FUNCTION private.claim_job(p_schema_version smallint,p_engine_version text,p_max_attempts integer,p_lease interval)
RETURNS TABLE(id uuid,fencing_token bigint,lease_until timestamptz,input_snapshot jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_max_attempts IS NULL OR p_max_attempts<1 OR p_lease IS NULL OR p_lease<=interval '0' THEN RAISE EXCEPTION 'invalid worker configuration'; END IF;
 RETURN QUERY
 WITH selected AS (
  SELECT j.id FROM private.generation_jobs j
  WHERE j.status='queued' AND j.available_at<=statement_timestamp() AND j.deadline_at>statement_timestamp()
  AND j.expires_at>statement_timestamp() AND j.cancel_requested_at IS NULL AND j.schema_version=p_schema_version AND j.engine_version=p_engine_version
  AND j.attempt_count<p_max_attempts AND (j.owner_id IS NOT NULL OR EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>statement_timestamp()))
  ORDER BY j.available_at,j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
 )
 UPDATE private.generation_jobs j SET status='running',fencing_token=j.fencing_token+1,attempt_count=j.attempt_count+1,
 lease_until=least(j.deadline_at,statement_timestamp()+p_lease),updated_at=statement_timestamp()
 FROM selected s WHERE j.id=s.id RETURNING j.id,j.fencing_token,j.lease_until,j.input_snapshot;
END $$;
REVOKE ALL ON FUNCTION private.claim_job(smallint,text,integer,interval) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.claim_job(smallint,text,integer,interval) TO travel_planner_worker;
-- Stale leases cannot complete a job. This failure-only operation never persists an
-- unvalidated proposal; success/partial finalize awaits typed result validation.
CREATE FUNCTION private.fail_job(p_job uuid,p_fence bigint,p_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE affected integer;
BEGIN
 IF p_code IS NULL OR p_code NOT IN ('WORKER_FAILURE','DEADLINE_EXCEEDED','PROVIDER_UNAVAILABLE') THEN RAISE EXCEPTION 'unsupported error code'; END IF;
 UPDATE private.generation_jobs j SET status='failed',error_code=p_code,lease_until=NULL,finished_at=statement_timestamp(),updated_at=statement_timestamp()
 WHERE j.id=p_job AND j.status='running' AND j.fencing_token=p_fence
 AND j.lease_until>clock_timestamp() AND j.deadline_at>clock_timestamp() AND j.cancel_requested_at IS NULL
 AND (j.owner_id IS NOT NULL OR EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>statement_timestamp()));
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected=1;
END $$;
REVOKE ALL ON FUNCTION private.fail_job(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.fail_job(uuid,bigint,text) TO travel_planner_worker;
-- Prevent in-place updates even by privileged mutation pathways; children deleted only in controlled trip cleanup.
CREATE FUNCTION private.reject_revision_update() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'accepted revision immutable'; END $$;
REVOKE ALL ON FUNCTION private.reject_revision_update() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER revision_immutable BEFORE UPDATE ON public.itinerary_revisions FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
CREATE TRIGGER candidate_immutable BEFORE UPDATE ON public.revision_candidates FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
CREATE TRIGGER day_immutable BEFORE UPDATE ON public.itinerary_days FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
CREATE TRIGGER item_immutable BEFORE UPDATE ON public.itinerary_items FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
CREATE TRIGGER unscheduled_immutable BEFORE UPDATE ON public.unscheduled_items FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
-- Internal reserve primitive. Not granted to the worker/API until the trusted
-- actor-key derivation and release/settle paths are reviewed. No live dispatch.
CREATE FUNCTION private.reserve_job_units(p_job uuid,p_fence bigint,p_actor_key text,p_attempt_key text,p_metric text,p_units bigint,p_buckets uuid[],p_expires_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; b private.quota_buckets%ROWTYPE; matched integer:=0; scopes text[]:=ARRAY[]::text[]; reservation uuid;
BEGIN
 IF p_units IS NULL OR p_units<=0 OR p_actor_key IS NULL OR btrim(p_actor_key)='' OR p_attempt_key IS NULL OR btrim(p_attempt_key)='' OR p_metric IS NULL OR btrim(p_metric)='' OR cardinality(p_buckets) IS DISTINCT FROM 3 OR p_expires_at IS NULL OR p_expires_at<=statement_timestamp() THEN
  RAISE EXCEPTION 'invalid reservation';
 END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'running' OR j.fencing_token IS DISTINCT FROM p_fence OR j.lease_until<=clock_timestamp()
 OR j.deadline_at<=clock_timestamp() OR j.cancel_requested_at IS NOT NULL OR p_expires_at>j.deadline_at
 OR (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>statement_timestamp())) THEN
  RAISE EXCEPTION 'job fence or scope invalid';
 END IF;
 FOR b IN SELECT * FROM private.quota_buckets WHERE id=ANY(p_buckets) ORDER BY id FOR UPDATE LOOP
  IF b.metric<>p_metric OR b.period_start>statement_timestamp() OR b.period_end<=statement_timestamp()
  OR b.scope_type=ANY(scopes)
  OR b.scope_key<>(CASE b.scope_type WHEN 'global' THEN 'GLOBAL' WHEN 'actor' THEN p_actor_key WHEN 'job' THEN p_job::text END) THEN
   RAISE EXCEPTION 'bucket scope invalid';
  END IF;
  IF b.reserved_units::numeric+b.consumed_units::numeric+p_units>b.limit_units THEN RAISE EXCEPTION 'quota exceeded'; END IF;
  matched:=matched+1; scopes:=array_append(scopes,b.scope_type);
 END LOOP;
 IF matched<>3 THEN RAISE EXCEPTION 'required buckets unavailable'; END IF;
 -- A lock wait must not extend lease/deadline or authorize an expired bucket.
 IF j.lease_until<=clock_timestamp() OR j.deadline_at<=clock_timestamp() OR p_expires_at<=clock_timestamp()
 OR EXISTS(SELECT 1 FROM private.quota_buckets WHERE id=ANY(p_buckets) AND period_end<=clock_timestamp())
 OR (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp())) THEN RAISE EXCEPTION 'reservation expired while waiting'; END IF;
 INSERT INTO private.quota_reservations(job_id,actor_key,attempt_key,metric,reserved_units,expires_at)
 VALUES(p_job,p_actor_key,p_attempt_key,p_metric,p_units,p_expires_at) RETURNING id INTO reservation;
 INSERT INTO private.quota_reservation_allocations(reservation_id,bucket_id,reserved_units)
 SELECT reservation,id,p_units FROM private.quota_buckets WHERE id=ANY(p_buckets);
 UPDATE private.quota_buckets SET reserved_units=reserved_units+p_units,updated_at=statement_timestamp() WHERE id=ANY(p_buckets);
 RETURN reservation;
END $$;
REVOKE ALL ON FUNCTION private.reserve_job_units(uuid,bigint,text,text,text,bigint,uuid[],timestamptz) FROM PUBLIC,anon,authenticated,travel_planner_worker,travel_planner_api;

-- Lifecycle RPCs are scoped and fenced; no success result can be written yet.
CREATE FUNCTION private.renew_job(p_job uuid,p_fence bigint,p_lease interval)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF p_lease IS NULL OR p_lease<=interval '0' THEN RAISE EXCEPTION 'invalid lease'; END IF;
 UPDATE private.generation_jobs j SET lease_until=least(j.deadline_at,greatest(j.lease_until,clock_timestamp()+p_lease)),updated_at=clock_timestamp()
 WHERE j.id=p_job AND j.status='running' AND j.fencing_token=p_fence
 AND j.lease_until>clock_timestamp() AND j.deadline_at>clock_timestamp() AND j.cancel_requested_at IS NULL
 AND (j.owner_id IS NOT NULL OR EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()));
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION private.renew_job(uuid,bigint,interval) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.renew_job(uuid,bigint,interval) TO travel_planner_worker;

CREATE FUNCTION private.cancel_guest_job(p_token_hash bytea,p_job uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 UPDATE private.generation_jobs j SET cancel_requested_at=coalesce(j.cancel_requested_at,clock_timestamp()),
 status=CASE WHEN j.status='queued' THEN 'cancelled' ELSE j.status END,
 finished_at=CASE WHEN j.status='queued' THEN clock_timestamp() ELSE j.finished_at END,updated_at=clock_timestamp()
 WHERE j.id=p_job AND j.status IN ('queued','running') AND j.expires_at>clock_timestamp()
 AND EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.session_token_hash=p_token_hash AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp());
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION private.cancel_guest_job(bytea,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cancel_guest_job(bytea,uuid) TO travel_planner_api;

CREATE FUNCTION private.reap_jobs(p_max_attempts integer,p_limit integer,p_retry_delay interval)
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
 FROM private.generation_jobs j WHERE j.status IN ('queued','running')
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
REVOKE ALL ON FUNCTION private.reap_jobs(integer,integer,interval) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.reap_jobs(integer,integer,interval) TO travel_planner_worker;

-- Ledger reconciliation primitives are internal only. No live dispatch grant.
-- Marking a synthetic reservation dispatched does not make a network request.
CREATE FUNCTION private.mark_reservation_dispatched(p_reservation uuid,p_job uuid,p_fence bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j private.generation_jobs%ROWTYPE; n integer;
BEGIN
 SELECT * INTO j FROM private.generation_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'running' OR j.fencing_token IS DISTINCT FROM p_fence OR j.lease_until<=clock_timestamp()
 OR j.deadline_at<=clock_timestamp() OR j.cancel_requested_at IS NOT NULL OR
 (j.guest_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=j.guest_session_id AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp())) THEN RETURN false; END IF;
 UPDATE private.quota_reservations r SET state='dispatched',dispatched_at=clock_timestamp(),updated_at=clock_timestamp()
 WHERE r.id=p_reservation AND r.job_id=p_job AND r.state='reserved' AND r.expires_at>clock_timestamp()
 AND j.lease_until>clock_timestamp() AND j.deadline_at>clock_timestamp();
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION private.mark_reservation_dispatched(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;

CREATE FUNCTION private.reconcile_reservation(p_reservation uuid,p_action text,p_actual bigint DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r private.quota_reservations%ROWTYPE; a record;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('release','uncertain','settle') OR (p_action='settle' AND (p_actual IS NULL OR p_actual<0)) OR (p_action<>'settle' AND p_actual IS NOT NULL) THEN RAISE EXCEPTION 'invalid reconciliation'; END IF;
 SELECT * INTO r FROM private.quota_reservations WHERE id=p_reservation FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_action='uncertain' THEN
  IF r.state<>'dispatched' THEN RETURN false; END IF;
  UPDATE private.quota_reservations SET state='uncertain',updated_at=clock_timestamp() WHERE id=r.id;
  RETURN true;
 END IF;
 IF (p_action='release' AND (r.state<>'reserved' OR r.expires_at>clock_timestamp()))
 OR (p_action='settle' AND r.state NOT IN ('dispatched','uncertain')) THEN RETURN false; END IF;
 -- The same sorted bucket lock order as reserve; uncertainty retains all reserved units.
 PERFORM 1 FROM private.quota_buckets b JOIN private.quota_reservation_allocations x ON x.bucket_id=b.id WHERE x.reservation_id=r.id ORDER BY b.id FOR UPDATE OF b;
 FOR a IN SELECT * FROM private.quota_reservation_allocations WHERE reservation_id=r.id ORDER BY bucket_id LOOP
  UPDATE private.quota_buckets SET reserved_units=reserved_units-a.reserved_units,
  consumed_units=consumed_units+coalesce(p_actual,0),updated_at=clock_timestamp() WHERE id=a.bucket_id;
 END LOOP;
 UPDATE private.quota_reservation_allocations SET accounted_units=coalesce(p_actual,0),updated_at=clock_timestamp() WHERE reservation_id=r.id;
 UPDATE private.quota_reservations SET state=CASE WHEN p_action='release' THEN 'released' ELSE 'settled' END,
 accounted_units=coalesce(p_actual,0),settled_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=r.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION private.reconcile_reservation(uuid,text,bigint) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
COMMIT;

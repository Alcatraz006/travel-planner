BEGIN;
DO $$ BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Fixture erase requires disposable local database'; END IF;
END $$;
-- No raw session credential or OTP. Mock-only, one-hour session; one-time reauth.
CREATE TABLE private.fixture_account_sessions(
 token_hash bytea PRIMARY KEY CHECK(octet_length(token_hash)=32),
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, reauth_until timestamptz
);
CREATE INDEX ON private.fixture_account_sessions(owner_id);
-- No FK to Auth: completed tombstone prevents replay even after identity deletion.
CREATE TABLE private.fixture_account_erase(
 owner_id uuid PRIMARY KEY, retry_hash bytea NOT NULL CHECK(octet_length(retry_hash)=32),
 state text NOT NULL CHECK(state IN ('pending','done')), finished_at timestamptz, expires_at timestamptz,
 CHECK((state='done')=(finished_at IS NOT NULL AND expires_at IS NOT NULL))
);
ALTER TABLE private.fixture_account_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fixture_account_erase ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.fixture_account_sessions,private.fixture_account_erase FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
CREATE OR REPLACE FUNCTION private.fixture_actor_active(p_owner uuid,p_guest uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (p_owner IS NULL)<>(p_guest IS NULL) AND (
  (p_owner IS NOT NULL AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_owner) AND NOT EXISTS(SELECT 1 FROM private.fixture_account_erase e WHERE e.owner_id=p_owner)) OR
  (p_guest IS NOT NULL AND EXISTS(SELECT 1 FROM private.guest_sessions g WHERE g.id=p_guest AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp())))
$$;
-- Direct authenticated RLS reads also deny pending erasure; caller cannot supply a different subject.
CREATE FUNCTION public.fixture_owner_visible() RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT private.fixture_actor_active(auth.uid(),NULL)
$$;
REVOKE ALL ON FUNCTION public.fixture_owner_visible() FROM PUBLIC,anon,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION public.fixture_owner_visible() TO authenticated;
CREATE POLICY fixture_erase_read_gate ON public.trips AS RESTRICTIVE FOR SELECT TO authenticated USING((SELECT public.fixture_owner_visible()));
-- Children already require a visible trip under RLS.
CREATE FUNCTION private.fixture_account_session(o uuid,h bytea,op text,expiry timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR o IS NULL OR octet_length(h) IS DISTINCT FROM 32 OR op NOT IN ('create','verify','logout','reauth') THEN RETURN false; END IF;
 IF op='verify' THEN RETURN private.fixture_actor_active(o,NULL) AND EXISTS(SELECT 1 FROM private.fixture_account_sessions s WHERE s.owner_id=o AND s.token_hash=h AND s.expires_at>clock_timestamp()); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 IF op='logout' THEN DELETE FROM private.fixture_account_sessions WHERE owner_id=o AND token_hash=h; RETURN true; END IF;
 IF NOT private.fixture_actor_active(o,NULL) THEN RETURN false; END IF;
 DELETE FROM private.fixture_account_sessions WHERE owner_id=o AND expires_at<=clock_timestamp();
 IF op='create' THEN
  IF expiry IS NULL OR expiry<=clock_timestamp() OR expiry>clock_timestamp()+interval '1 hour' OR (SELECT count(*) FROM private.fixture_account_sessions WHERE owner_id=o)>=16 THEN RETURN false; END IF;
  INSERT INTO private.fixture_account_sessions(token_hash,owner_id,expires_at) VALUES(h,o,expiry) ON CONFLICT DO NOTHING;
 ELSE
  UPDATE private.fixture_account_sessions SET reauth_until=least(expires_at,clock_timestamp()+interval '5 minutes') WHERE owner_id=o AND token_hash=h AND expires_at>clock_timestamp();
 END IF;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n=1;
END $$;
-- Fence all active jobs before cleanup. No new dispatch or late finalize after this transaction.
CREATE FUNCTION private.fixture_fence_jobs(o uuid,t uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM private.generation_jobs j WHERE j.owner_id=o AND (t IS NULL OR j.trip_id=t) ORDER BY j.id FOR UPDATE;
 UPDATE private.generation_jobs j SET status='cancelled',cancel_requested_at=coalesce(cancel_requested_at,clock_timestamp()),lease_until=NULL,fencing_token=fencing_token+1,finished_at=clock_timestamp(),updated_at=clock_timestamp(),error_code=NULL
 WHERE j.owner_id=o AND (t IS NULL OR j.trip_id=t) AND j.status IN ('queued','running');
 UPDATE private.share_links SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE owner_id=o AND (t IS NULL OR trip_id=t);
END $$;
-- Synthetic accounting only. Release known never-dispatched; settle dispatched/uncertain conservatively.
-- Caller holds job fences and owner lock; allocation/bucket locks match existing ledger order.
CREATE FUNCTION private.fixture_close_reservations(o uuid,t uuid DEFAULT NULL,erase boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r private.quota_reservations%ROWTYPE;a record; removable uuid[];
BEGIN
 FOR r IN SELECT q.* FROM private.quota_reservations q WHERE q.actor_key='account:'||o::text AND (t IS NULL OR EXISTS(SELECT 1 FROM private.generation_jobs j WHERE j.id=q.job_id AND j.trip_id=t AND j.owner_id=o))
 ORDER BY q.id FOR UPDATE OF q LOOP
  IF r.state='reserved' THEN
   PERFORM 1 FROM private.quota_buckets b JOIN private.quota_reservation_allocations x ON x.bucket_id=b.id WHERE x.reservation_id=r.id ORDER BY b.id FOR UPDATE OF b;
   FOR a IN SELECT * FROM private.quota_reservation_allocations WHERE reservation_id=r.id ORDER BY bucket_id LOOP
    UPDATE private.quota_buckets SET reserved_units=reserved_units-a.reserved_units,updated_at=clock_timestamp() WHERE id=a.bucket_id;
   END LOOP;
   UPDATE private.quota_reservation_allocations SET accounted_units=0,updated_at=clock_timestamp() WHERE reservation_id=r.id;
   UPDATE private.quota_reservations SET state='released',accounted_units=0,settled_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=r.id;
  ELSIF r.state IN ('dispatched','uncertain') THEN
   IF NOT private.reconcile_reservation(r.id,'settle',r.reserved_units) THEN RAISE EXCEPTION 'fixture reservation close failed'; END IF;
  END IF;
 END LOOP;
 IF erase THEN
  SELECT array_agg(DISTINCT b.id) INTO removable FROM private.quota_buckets b
   LEFT JOIN private.quota_reservation_allocations x ON x.bucket_id=b.id
   LEFT JOIN private.quota_reservations q ON q.id=x.reservation_id
   WHERE (b.scope_type='actor' AND b.scope_key='account:'||o::text) OR
    (b.scope_type='job' AND (q.actor_key='account:'||o::text OR EXISTS(SELECT 1 FROM private.generation_jobs j WHERE j.owner_id=o AND j.id::text=b.scope_key)));
  DELETE FROM private.quota_reservation_allocations x USING private.quota_reservations q WHERE x.reservation_id=q.id AND q.actor_key='account:'||o::text;
  DELETE FROM private.quota_reservations WHERE actor_key='account:'||o::text;
  DELETE FROM private.quota_buckets WHERE id=ANY(removable) AND scope_type<>'global' AND NOT EXISTS(SELECT 1 FROM private.quota_reservation_allocations x WHERE x.bucket_id=quota_buckets.id);
 END IF;
END $$;
-- First durable checkpoint. Proof is session-bound; retry requires the same initiating digest.
CREATE FUNCTION private.fixture_begin_erase(o uuid,h bytea)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e private.fixture_account_erase%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR o IS NULL OR octet_length(h) IS DISTINCT FROM 32 THEN RETURN 'missing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 SELECT * INTO e FROM private.fixture_account_erase WHERE owner_id=o;
 IF FOUND THEN
  IF e.retry_hash<>h OR (e.state='done' AND e.expires_at<=clock_timestamp()) THEN RETURN 'missing'; END IF;
  RETURN e.state;
 END IF;
 IF NOT private.fixture_actor_active(o,NULL) OR NOT EXISTS(SELECT 1 FROM private.fixture_account_sessions s WHERE s.owner_id=o AND s.token_hash=h AND s.expires_at>clock_timestamp()) THEN RETURN 'missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.fixture_account_sessions s WHERE s.owner_id=o AND s.token_hash=h AND s.reauth_until>clock_timestamp()) THEN RETURN 'reauth'; END IF;
 -- Lock admission after owner lock, same order as cloud admission. Legacy admission rechecks actor under queue lock.
 PERFORM pg_advisory_xact_lock(505,2);
 INSERT INTO private.fixture_account_erase(owner_id,retry_hash,state) VALUES(o,h,'pending');
 DELETE FROM private.fixture_account_sessions WHERE owner_id=o;
 PERFORM private.fixture_fence_jobs(o,NULL);
 RETURN 'pending';
END $$;
-- Second checkpoint is atomic: no partial payload deletion on failure. Global aggregate quota remains.
CREATE FUNCTION private.fixture_finish_erase(o uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e private.fixture_account_erase%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 SELECT * INTO e FROM private.fixture_account_erase WHERE owner_id=o FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF e.state='done' THEN RETURN true; END IF;
 PERFORM private.fixture_fence_jobs(o,NULL);
 PERFORM private.fixture_close_reservations(o,NULL,true);
 -- Explicit child cleanup; Auth identity is removed only after private payloads and links.
 DELETE FROM private.share_links WHERE owner_id=o;
 DELETE FROM private.fixture_preview_admissions WHERE scope='account:'||o::text;
 DELETE FROM private.generation_jobs WHERE owner_id=o;
 DELETE FROM private.fixture_trip_ops WHERE owner_id=o;
 DELETE FROM private.operation_keys WHERE owner_id=o;
 DELETE FROM public.trips WHERE owner_id=o;
 DELETE FROM private.fixture_account_sessions WHERE owner_id=o;
 DELETE FROM auth.users WHERE id=o;
 UPDATE private.fixture_account_erase SET state='done',finished_at=clock_timestamp(),expires_at=clock_timestamp()+interval '24 hours' WHERE owner_id=o;
 RETURN true;
END $$;
CREATE FUNCTION private.fixture_erase_account(o uuid,h bytea,op text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e private.fixture_account_erase%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR octet_length(h) IS DISTINCT FROM 32 OR op NOT IN ('status','begin','finish') THEN RETURN 'missing'; END IF;
 IF op='begin' THEN RETURN private.fixture_begin_erase(o,h); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 SELECT * INTO e FROM private.fixture_account_erase WHERE owner_id=o AND retry_hash=h AND (state='pending' OR expires_at>clock_timestamp());
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 IF op='status' THEN RETURN e.state; END IF;
 IF private.fixture_finish_erase(o) THEN RETURN 'done'; END IF;
 RETURN 'pending';
END $$;
-- Explicit local recovery worker: one pending account per pass, no client proof needed.
CREATE FUNCTION private.fixture_erase_sweep() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o uuid;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RETURN 0; END IF;
 DELETE FROM private.fixture_account_erase WHERE state='done' AND expires_at<=clock_timestamp();
 DELETE FROM private.fixture_account_sessions WHERE expires_at<=clock_timestamp();
 SELECT owner_id INTO o FROM private.fixture_account_erase WHERE state='pending' ORDER BY owner_id LIMIT 1;
 IF o IS NULL OR NOT pg_try_advisory_xact_lock(hashtextextended(o::text,802)) THEN RETURN 0; END IF;
 IF private.fixture_finish_erase(o) THEN RETURN 1; END IF;
 RETURN 0;
END $$;
REVOKE ALL ON FUNCTION private.fixture_account_session(uuid,bytea,text,timestamptz),private.fixture_fence_jobs(uuid,uuid),private.fixture_close_reservations(uuid,uuid,boolean),private.fixture_begin_erase(uuid,bytea),private.fixture_finish_erase(uuid),private.fixture_erase_account(uuid,bytea,text),private.fixture_erase_sweep() FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.fixture_account_session(uuid,bytea,text,timestamptz),private.fixture_erase_account(uuid,bytea,text) TO travel_planner_api;
GRANT EXECUTE ON FUNCTION private.fixture_erase_sweep() TO travel_planner_worker;
CREATE OR REPLACE FUNCTION private.fixture_trip_command(o uuid,g uuid,op text,tid uuid,rid uuid,k text,h bytea,b jsonb,cur uuid,lim integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public.trips%ROWTYPE; j private.generation_jobs%ROWTYPE; prev private.fixture_trip_ops%ROWTYPE; d jsonb; output_data jsonb; newrid uuid; guest_used uuid; gen uuid; ack boolean; result_kind text:='ok'; ids uuid[]; nextcur uuid;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF op NOT IN ('list','read','create','patch','delete','revisions','revision','accept') OR lim NOT BETWEEN 1 AND 50 THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 IF NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF op IN ('create','patch','delete','accept') THEN
 IF k IS NULL OR k !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(h) IS DISTINCT FROM 32 THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 DELETE FROM private.fixture_trip_ops WHERE owner_id=o AND expires_at<=clock_timestamp();
 SELECT * INTO prev FROM private.fixture_trip_ops WHERE owner_id=o AND fixture_trip_ops.op=fixture_trip_command.op AND key=k;
 IF FOUND THEN
 IF prev.response IS NULL AND op<>'delete' THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF prev.fingerprint<>h THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 IF prev.guest_id IS NOT NULL AND (g IS DISTINCT FROM prev.guest_id OR NOT private.fixture_actor_active(NULL,g)) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 RETURN jsonb_build_object('kind','replay','data',prev.response);
 END IF;
 IF (SELECT count(*) FROM private.fixture_trip_ops WHERE owner_id=o)>=1000 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 END IF;
 IF op='list' THEN
 SELECT array_agg(id ORDER BY id) INTO ids FROM (SELECT t0.id FROM public.trips t0 JOIN private.fixture_trip_drafts x ON x.trip_id=t0.id WHERE t0.owner_id=o AND (cur IS NULL OR t0.id>cur) ORDER BY t0.id LIMIT lim+1) z;
 IF cardinality(ids)>lim THEN nextcur:=ids[lim]; END IF;
 SELECT coalesce(jsonb_agg(private.fixture_trip_summary(t0) ORDER BY t0.id),'[]') INTO d FROM public.trips t0 WHERE t0.id=ANY(ids[1:lim]);
 RETURN jsonb_build_object('kind','ok','data',jsonb_build_object('items',d,'nextCursor',nextcur));
 END IF;
 IF op='create' THEN
 d:=b->'draft'->'input'; IF d->>'regionId' IS DISTINCT FROM '10000000-0000-4000-8000-000000000001' THEN RETURN jsonb_build_object('kind','invalid'); END IF; gen:=(b->>'generationId')::uuid; ack:=(b->>'partialAcknowledged')::boolean;
 IF gen IS NOT NULL THEN
 SELECT * INTO j FROM private.generation_jobs WHERE id=gen AND engine_version='fixture-v0.1' AND trip_id IS NULL AND ((owner_id=o AND guest_session_id IS NULL) OR (guest_session_id=g AND owner_id IS NULL AND private.fixture_actor_active(NULL,g))) FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
 IF j.input_snapshot->'input' IS DISTINCT FROM d THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 IF j.status NOT IN ('ready','partial') OR NOT private.fixture_acceptable(j.result_proposal,ack) THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 guest_used:=j.guest_session_id;
 END IF;
 SELECT t0.* INTO t FROM public.trips t0 JOIN private.fixture_trip_drafts x ON x.trip_id=t0.id WHERE t0.owner_id=o AND t0.client_draft_id=(b->>'clientDraftId')::uuid FOR UPDATE OF t0;
 IF FOUND THEN
 IF (SELECT import_hash FROM private.fixture_trip_drafts WHERE trip_id=t.id)<>h THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 result_kind:='replay';output_data:=private.fixture_trip_dto(t.id);
 ELSE
 IF (SELECT count(*) FROM private.fixture_trip_drafts x JOIN public.trips t0 ON t0.id=x.trip_id WHERE t0.owner_id=o)>=100 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 IF gen IS NOT NULL AND EXISTS(SELECT 1 FROM private.fixture_revision_payloads WHERE generation_id=gen) THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 INSERT INTO public.trips(owner_id,region_id,title,client_draft_id) VALUES(o,(d->>'regionId')::uuid,b->'draft'->>'title',(b->>'clientDraftId')::uuid) RETURNING * INTO t;
 INSERT INTO private.fixture_trip_drafts VALUES(t.id,d,h);
 PERFORM private.fixture_sync_draft(t.id,d);
 IF gen IS NOT NULL THEN PERFORM private.fixture_commit_revision(t,j,ack); END IF;
 result_kind:='created';output_data:=private.fixture_trip_dto(t.id);
 END IF;
 tid:=t.id;
 ELSE
 SELECT t0.* INTO t FROM public.trips t0 JOIN private.fixture_trip_drafts x ON x.trip_id=t0.id WHERE t0.id=tid AND t0.owner_id=o FOR UPDATE OF t0;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF op='read' THEN RETURN jsonb_build_object('kind','ok','data',private.fixture_trip_dto(tid)); END IF;
 IF op='revisions' THEN
 SELECT array_agg(id ORDER BY id) INTO ids FROM (SELECT r.id FROM public.itinerary_revisions r JOIN private.fixture_revision_payloads x ON x.revision_id=r.id WHERE r.trip_id=tid AND (cur IS NULL OR r.id>cur) ORDER BY r.id LIMIT lim+1) z;
 IF cardinality(ids)>lim THEN nextcur:=ids[lim]; END IF;
 SELECT coalesce(jsonb_agg(private.fixture_revision_summary(r) ORDER BY r.id),'[]') INTO d FROM public.itinerary_revisions r WHERE r.id=ANY(ids[1:lim]);
 RETURN jsonb_build_object('kind','ok','data',jsonb_build_object('items',d,'nextCursor',nextcur));
 END IF;
 IF op='revision' THEN
 IF NOT EXISTS(SELECT 1 FROM public.itinerary_revisions r JOIN private.fixture_revision_payloads x ON x.revision_id=r.id WHERE r.id=rid AND r.trip_id=tid) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 RETURN jsonb_build_object('kind','ok','data',private.fixture_revision_dto(rid));
 END IF;
 IF op='delete' THEN
 PERFORM private.fixture_fence_jobs(o,tid);
 PERFORM private.fixture_close_reservations(o,tid,false);
 UPDATE private.fixture_trip_ops SET response=NULL,guest_id=NULL WHERE owner_id=o AND target_id=tid;
 DELETE FROM public.trips WHERE id=tid; output_data:=NULL;
 ELSIF op='patch' THEN
 IF t.row_version<>(b->>'expectedRowVersion')::bigint THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 IF b?'input' THEN
 IF b->'input'->>'regionId'<>t.region_id::text THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 PERFORM private.fixture_sync_draft(tid,b->'input');
 END IF;
 UPDATE public.trips SET title=coalesce(b->>'title',title),row_version=row_version+1,updated_at=clock_timestamp() WHERE id=tid AND row_version=t.row_version;
 output_data:=private.fixture_trip_dto(tid);
 ELSE
 gen:=(b->>'generationId')::uuid;ack:=(b->>'partialAcknowledged')::boolean;
 SELECT * INTO j FROM private.generation_jobs WHERE id=gen AND owner_id=o AND trip_id=tid AND engine_version='fixture-v0.1' FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF EXISTS(SELECT 1 FROM private.fixture_revision_payloads x JOIN public.itinerary_revisions r ON r.id=x.revision_id WHERE x.generation_id=gen AND r.trip_id=tid) THEN
 SELECT x.revision_id INTO newrid FROM private.fixture_revision_payloads x WHERE x.generation_id=gen;
 -- Same accepted operation may be replayed only with the original generation context and ack.
 IF j.base_row_version IS DISTINCT FROM (b->>'expectedRowVersion')::bigint OR j.base_revision_id IS DISTINCT FROM (b->>'baseRevisionId')::uuid OR (SELECT partial_acknowledged FROM public.itinerary_revisions WHERE id=newrid) IS DISTINCT FROM ack THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 result_kind:='replay';output_data:=private.fixture_revision_dto(newrid);
 ELSE
 IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
 IF t.row_version<>(b->>'expectedRowVersion')::bigint OR t.active_revision_id IS DISTINCT FROM (b->>'baseRevisionId')::uuid OR j.base_row_version<>t.row_version OR j.base_revision_id IS DISTINCT FROM t.active_revision_id OR j.input_snapshot->'input' IS DISTINCT FROM (SELECT input FROM private.fixture_trip_drafts WHERE trip_id=tid) THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 IF j.status NOT IN ('ready','partial') OR NOT private.fixture_acceptable(j.result_proposal,ack) THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 newrid:=private.fixture_commit_revision(t,j,ack);output_data:=private.fixture_revision_dto(newrid);result_kind:='created';
 END IF;
 END IF;
 END IF;
 INSERT INTO private.fixture_trip_ops(owner_id,op,key,target_id,fingerprint,response,guest_id) VALUES(o,op,k,tid,h,output_data,guest_used);
 RETURN jsonb_build_object('kind',result_kind,'data',output_data);
END $$;
-- Narrow cloud admission for owned current draft only, no guest or cross-trip context.
CREATE OR REPLACE FUNCTION private.admit_fixture_cloud_generation(o uuid,k text,h bytea,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public.trips%ROWTYPE;j private.generation_jobs%ROWTYPE;c jsonb:=b->'cloudContext'; ts timestamptz;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF k !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(h) IS DISTINCT FROM 32 OR b->>'intent'<>'generate' OR b->'edit' IS DISTINCT FROM 'null'::jsonb OR octet_length(b::text)>32768 THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 PERFORM pg_advisory_xact_lock(505,2);
 IF NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 SELECT * INTO j FROM private.generation_jobs WHERE owner_id=o AND idempotency_key=k;
 IF FOUND THEN
 IF j.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('kind','expired'); END IF;
 IF j.input_fingerprint<>h OR j.input_snapshot<>b OR j.engine_version<>'fixture-v0.1' THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 RETURN jsonb_build_object('kind','replay','generation',private.fixture_generation_dto(j));
 END IF;
 SELECT t0.* INTO t FROM public.trips t0 JOIN private.fixture_trip_drafts x ON x.trip_id=t0.id WHERE t0.id=(c->>'tripId')::uuid AND t0.owner_id=o FOR SHARE OF t0;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF t.row_version<>(c->>'expectedRowVersion')::bigint OR t.active_revision_id IS DISTINCT FROM (c->>'baseRevisionId')::uuid OR b->'input' IS DISTINCT FROM (SELECT input FROM private.fixture_trip_drafts WHERE trip_id=t.id) THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 IF (SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND status IN ('queued','running'))>=128 OR (SELECT count(*) FROM private.generation_jobs WHERE owner_id=o AND engine_version='fixture-v0.1' AND status IN ('queued','running'))>=4 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 ts:=clock_timestamp();
 INSERT INTO private.generation_jobs(owner_id,trip_id,base_revision_id,base_row_version,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,created_at,updated_at,available_at,deadline_at,expires_at)
 VALUES(o,t.id,t.active_revision_id,t.row_version,k,h,1,'fixture-v0.1',b,ts,ts,ts,ts+interval '120 seconds',ts+interval '1 hour') RETURNING * INTO j;
 RETURN jsonb_build_object('kind','created','generation',private.fixture_generation_dto(j));
END $$;

COMMIT;

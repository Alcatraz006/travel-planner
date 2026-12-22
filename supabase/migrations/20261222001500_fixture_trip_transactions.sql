BEGIN;
-- Only disposable socket-backed database. Synthetic catalog IDs match the engine, never publish.
DO $$ BEGIN IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Fixture trip transactions require disposable local database'; END IF; END $$;
INSERT INTO public.regions(id,slug,name,admin_type,time_zone,supported,source_id) VALUES
('10000000-0000-4000-8000-000000000001','bali-engine-fixture','Bali (engine fixture)','province','Asia/Makassar',true,'10000000-0000-4000-8000-000000000001');
INSERT INTO public.venues(id,region_id,name,source_id) VALUES
('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Kuta — fixture','10000000-0000-4000-8000-000000000001'),
('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Tanah Lot — fixture','10000000-0000-4000-8000-000000000001'),
('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','Uluwatu — fixture','10000000-0000-4000-8000-000000000001');
INSERT INTO public.destinations(id,region_id,venue_id,slug,name,kind,source_id) VALUES
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','tanah-engine-fixture','Tanah Lot','attraction','10000000-0000-4000-8000-000000000001'),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003','uluwatu-engine-fixture','Pura Uluwatu','attraction','10000000-0000-4000-8000-000000000001'),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003','kecak-engine-fixture','Tari Kecak Uluwatu','event','10000000-0000-4000-8000-000000000001');
CREATE TABLE private.fixture_trip_drafts (
 trip_id uuid PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
 input jsonb NOT NULL, import_hash bytea NOT NULL CHECK(octet_length(import_hash)=32)
);
CREATE TABLE private.fixture_revision_payloads (
 revision_id uuid PRIMARY KEY REFERENCES public.itinerary_revisions(id) ON DELETE CASCADE,
 generation_id uuid NOT NULL UNIQUE, title_snapshot text NOT NULL, proposal jsonb NOT NULL
);
CREATE TRIGGER fixture_payload_immutable BEFORE UPDATE ON private.fixture_revision_payloads FOR EACH ROW EXECUTE FUNCTION private.reject_revision_update();
CREATE TABLE private.fixture_trip_ops (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, op text NOT NULL,key text NOT NULL,
 target_id uuid NOT NULL, fingerprint bytea NOT NULL CHECK(octet_length(fingerprint)=32),
 response jsonb, guest_id uuid, expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 PRIMARY KEY(owner_id,op,key)
);
ALTER TABLE private.fixture_trip_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fixture_revision_payloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fixture_trip_ops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.fixture_trip_drafts,private.fixture_revision_payloads,private.fixture_trip_ops FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
CREATE FUNCTION private.fixture_trip_summary(t public.trips) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',t.id,'title',t.title,'regionId',t.region_id,'status',t.status,'rowVersion',t.row_version,'activeRevisionId',t.active_revision_id,'updatedAt',t.updated_at)
$$;
CREATE FUNCTION private.fixture_revision_summary(r public.itinerary_revisions) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',r.id,'tripId',r.trip_id,'version',r.version,'baseRevisionId',r.base_revision_id,'acceptedAt',r.accepted_at,'status',r.validation_status)
$$;
CREATE FUNCTION private.fixture_revision_dto(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT private.fixture_revision_summary(r)||jsonb_build_object('titleSnapshot',p.title_snapshot,'proposal',p.proposal,'partialAcknowledged',r.partial_acknowledged)
 FROM public.itinerary_revisions r JOIN private.fixture_revision_payloads p ON p.revision_id=r.id WHERE r.id=p_id
$$;
CREATE FUNCTION private.fixture_trip_dto(p_id uuid) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT private.fixture_trip_summary(t)||jsonb_build_object('draft',jsonb_build_object('title',t.title,'input',d.input),'activeRevision',private.fixture_revision_dto(t.active_revision_id))
 FROM public.trips t JOIN private.fixture_trip_drafts d ON d.trip_id=t.id WHERE t.id=p_id
$$;
CREATE FUNCTION private.fixture_sync_draft(p_trip uuid,p_input jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 UPDATE private.fixture_trip_drafts SET input=p_input WHERE trip_id=p_trip;
 INSERT INTO public.trip_preferences(trip_id,mode,days,start_date,time_zone,transport,pace,daily_start_minute,daily_end_minute,start_point,end_point,interests)
 VALUES(p_trip,p_input->>'mode',(p_input->>'days')::smallint,(p_input->>'startDate')::date,'Asia/Makassar',p_input->>'transport',p_input->>'pace',(p_input->>'dailyStartMinute')::smallint,(p_input->>'dailyEndMinute')::smallint,nullif(p_input->'startPoint','null'::jsonb),nullif(p_input->'endPoint','null'::jsonb),p_input->'interests')
 ON CONFLICT(trip_id) DO UPDATE SET mode=excluded.mode,days=excluded.days,start_date=excluded.start_date,transport=excluded.transport,pace=excluded.pace,daily_start_minute=excluded.daily_start_minute,daily_end_minute=excluded.daily_end_minute,start_point=excluded.start_point,end_point=excluded.end_point,interests=excluded.interests,updated_at=clock_timestamp();
 DELETE FROM public.trip_selections WHERE trip_id=p_trip;
 INSERT INTO public.trip_selections(trip_id,destination_id,required,priority,lock_spec)
 SELECT p_trip,(s->>'destinationId')::uuid,(s->>'required')::boolean OR p_input->'requiredIds' ? (s->>'destinationId'),(s->>'priority')::smallint,
 (SELECT l FROM jsonb_array_elements(p_input->'locks') l WHERE l->>'destinationId'=s->>'destinationId')
 FROM jsonb_array_elements(p_input->'selections') s;
END $$;
-- Accept only server-generated immutable proposal, exact accounting and no blocking warnings.
CREATE FUNCTION private.fixture_acceptable(p jsonb,ack boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(p->>'dataMode'='fixture' AND p->>'routeValidation'='fixture_only' AND p->>'engineVersion'='fixture-v0.1'
 AND p->>'status' IN ('ready','partial') AND (p->>'status'='ready' OR ack)
 AND (p->>'status'<>'ready' OR jsonb_array_length(p->'unplaced')=0)
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'warnings') w WHERE w->>'severity'='blocking')
 AND jsonb_array_length(p->'candidates')=(SELECT count(DISTINCT c->>'destinationId') FROM jsonb_array_elements(p->'candidates') c)
 AND (SELECT array_agg(c->>'destinationId' ORDER BY c->>'destinationId') FROM jsonb_array_elements(p->'candidates') c)
 IS NOT DISTINCT FROM (SELECT array_agg(x ORDER BY x) FROM (SELECT i->>'destinationId' x FROM jsonb_array_elements(p->'days') d CROSS JOIN LATERAL jsonb_array_elements(d->'items') i UNION ALL SELECT u->>'destinationId' FROM jsonb_array_elements(p->'unplaced') u) a)
 AND jsonb_array_length(p->'days')=(p->'input'->>'days')::integer
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'days') WITH ORDINALITY AS d(day,n) WHERE (day->>'dayIndex')::integer<>n OR day->>'startMinute'<>p->'input'->>'dailyStartMinute' OR day->>'endMinute'<>p->'input'->>'dailyEndMinute' OR (day->>'status'='flexible')<>(jsonb_array_length(day->'items')=0)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(day->'items') WITH ORDINALITY AS i(item,k) WHERE (item->>'sequenceNo')::integer<>k OR (item->>'startMinute')::integer<(day->>'startMinute')::integer OR (item->>'startMinute')::integer+(item->>'visitMinutes')::integer>(day->>'endMinute')::integer OR (k>1 AND (item->>'startMinute')::integer<((day->'items'->((k-2)::integer)->>'startMinute')::integer+(day->'items'->((k-2)::integer)->>'visitMinutes')::integer))))
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'input'->'locks') l WHERE NOT EXISTS(
 SELECT 1 FROM jsonb_array_elements(p->'days') d CROSS JOIN LATERAL jsonb_array_elements(d->'items') i WHERE i->>'destinationId'=l->>'destinationId' AND i->>'locked'='true'
 AND (NOT l?'dayIndex' OR l->>'dayIndex'=d->>'dayIndex') AND (NOT l?'sequenceNo' OR l->>'sequenceNo'=i->>'sequenceNo') AND (NOT l?'startMinute' OR l->>'startMinute'=i->>'startMinute'))),false)
$$;
CREATE FUNCTION private.fixture_commit_revision(t public.trips,j private.generation_jobs,ack boolean) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p jsonb:=j.result_proposal; input jsonb:=p->'input'; rid uuid; did uuid; d jsonb;
BEGIN
 IF NOT private.fixture_acceptable(p,ack) THEN RAISE EXCEPTION 'invalid fixture proposal'; END IF;
 INSERT INTO public.itinerary_revisions(trip_id,version,base_revision_id,engine_version,schema_version,mode,days,start_date,time_zone,validation_status,partial_acknowledged,input_snapshot,warnings,result_provenance)
 VALUES(t.id,(SELECT coalesce(max(version),0)+1 FROM public.itinerary_revisions WHERE trip_id=t.id),t.active_revision_id,j.engine_version,1,input->>'mode',(input->>'days')::smallint,(input->>'startDate')::date,p->>'timeZone',p->>'status',ack,input,p->'warnings',jsonb_build_object('dataMode','fixture','routeValidation','fixture_only','generationId',j.id)) RETURNING id INTO rid;
 INSERT INTO private.fixture_revision_payloads VALUES(rid,j.id,t.title,p);
 INSERT INTO public.revision_candidates(revision_id,destination_id,origin,required,name_snapshot,source_id,reason_codes,lock_spec,visit_minutes_snapshot)
 SELECT rid,(c->>'destinationId')::uuid,c->>'origin',(c->>'required')::boolean,c->>'name',dest.source_id,c->'reasonCodes',
 (SELECT l FROM jsonb_array_elements(input->'locks') l WHERE l->>'destinationId'=c->>'destinationId'),(c->>'visitMinutes')::smallint
 FROM jsonb_array_elements(p->'candidates') c JOIN public.destinations dest ON dest.id=(c->>'destinationId')::uuid AND dest.region_id=t.region_id;
 IF (SELECT count(*) FROM public.revision_candidates WHERE revision_id=rid)<>jsonb_array_length(p->'candidates') THEN RAISE EXCEPTION 'unknown fixture candidate'; END IF;
 FOR d IN SELECT value FROM jsonb_array_elements(p->'days') LOOP
 INSERT INTO public.itinerary_days(revision_id,day_index,local_date,start_minute,end_minute,day_status)
 VALUES(rid,(d->>'dayIndex')::smallint,(d->>'localDate')::date,(d->>'startMinute')::smallint,(d->>'endMinute')::smallint,d->>'status') RETURNING id INTO did;
 INSERT INTO public.itinerary_items(revision_id,day_id,destination_id,sequence_no,start_minute,visit_minutes,locked,schedule_status)
 SELECT rid,did,(i->>'destinationId')::uuid,(i->>'sequenceNo')::smallint,(i->>'startMinute')::smallint,(i->>'visitMinutes')::smallint,(i->>'locked')::boolean,i->>'scheduleStatus' FROM jsonb_array_elements(d->'items') i;
 END LOOP;
 INSERT INTO public.unscheduled_items(revision_id,destination_id,reason_codes,suggested_actions)
 SELECT rid,(u->>'destinationId')::uuid,u->'reasonCodes',u->'suggestedActions' FROM jsonb_array_elements(p->'unplaced') u;
 UPDATE public.trips SET active_revision_id=rid,status='saved',row_version=row_version+1,updated_at=clock_timestamp() WHERE id=t.id AND row_version=t.row_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'stale fixture CAS'; END IF;
 RETURN rid;
END $$;
-- Single bounded RPC. Owner lock serializes replay, import duplicates and mutations; row CAS still explicit.
CREATE FUNCTION private.fixture_trip_command(o uuid,g uuid,op text,tid uuid,rid uuid,k text,h bytea,b jsonb,cur uuid,lim integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public.trips%ROWTYPE; j private.generation_jobs%ROWTYPE; prev private.fixture_trip_ops%ROWTYPE; d jsonb; output_data jsonb; newrid uuid; guest_used uuid; gen uuid; ack boolean; result_kind text:='ok'; ids uuid[]; nextcur uuid;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF op NOT IN ('list','read','create','patch','delete','revisions','revision','accept') OR lim NOT BETWEEN 1 AND 50 THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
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
CREATE FUNCTION private.admit_fixture_cloud_generation(o uuid,k text,h bytea,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public.trips%ROWTYPE;j private.generation_jobs%ROWTYPE;c jsonb:=b->'cloudContext'; ts timestamptz;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR NOT private.fixture_actor_active(o,NULL) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF k !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(h) IS DISTINCT FROM 32 OR b->>'intent'<>'generate' OR b->'edit' IS DISTINCT FROM 'null'::jsonb OR octet_length(b::text)>32768 THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 PERFORM pg_advisory_xact_lock(505,2);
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
CREATE OR REPLACE FUNCTION private.fixture_generation_dto(j private.generation_jobs) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',j.id,'status',j.status,'stage',j.stage,'createdAt',j.created_at,'expiresAt',j.expires_at,'pollAfterMs',CASE WHEN j.status IN ('queued','running') THEN 1500 ELSE NULL END,'cancelRequested',j.cancel_requested_at IS NOT NULL,'result',j.result_proposal,'errorCode',j.error_code,'cloudContext',CASE WHEN j.trip_id IS NULL THEN NULL ELSE j.input_snapshot->'cloudContext' END)
$$;
REVOKE ALL ON FUNCTION private.fixture_trip_summary(public.trips),private.fixture_revision_summary(public.itinerary_revisions),private.fixture_revision_dto(uuid),private.fixture_trip_dto(uuid),private.fixture_sync_draft(uuid,jsonb),private.fixture_acceptable(jsonb,boolean),private.fixture_commit_revision(public.trips,private.generation_jobs,boolean),private.fixture_trip_command(uuid,uuid,text,uuid,uuid,text,bytea,jsonb,uuid,integer),private.admit_fixture_cloud_generation(uuid,text,bytea,jsonb) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.fixture_trip_command(uuid,uuid,text,uuid,uuid,text,bytea,jsonb,uuid,integer),private.admit_fixture_cloud_generation(uuid,text,bytea,jsonb) TO travel_planner_api;
COMMIT;

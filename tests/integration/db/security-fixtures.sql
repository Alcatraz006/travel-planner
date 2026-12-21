-- 007: test-only synthetic security fixtures; isolated cluster only.
DO $$ BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'security fixtures require disposable local database'; END IF;
END $$;
INSERT INTO public.trips(id,owner_id,region_id,title) VALUES
 ('70000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test owner A'),
 ('70000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Test owner B');
INSERT INTO public.trip_selections(trip_id,destination_id) VALUES
 ('70000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001'),
 ('70000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002');
INSERT INTO public.itinerary_revisions(id,trip_id,version,engine_version,schema_version,mode,days,time_zone,validation_status,input_snapshot,result_provenance) VALUES
 ('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',1,'test',1,'manual',3,'Asia/Makassar','ready','{}','{}'),
 ('80000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000002',1,'test',1,'manual',3,'Asia/Makassar','ready','{}','{}');
INSERT INTO public.itinerary_days(revision_id,day_index,start_minute,end_minute,day_status) VALUES
 ('80000000-0000-4000-8000-000000000001',1,480,1200,'planned'),('80000000-0000-4000-8000-000000000002',1,480,1200,'planned');
INSERT INTO private.guest_sessions(id,session_token_hash,expires_at) VALUES
 ('a0000000-0000-4000-8000-000000000001',decode(repeat('11',32),'hex'),now()+interval '1 hour'),
 ('a0000000-0000-4000-8000-000000000002',decode(repeat('22',32),'hex'),now()+interval '1 hour');
INSERT INTO private.generation_jobs(id,guest_session_id,idempotency_key,input_fingerprint,schema_version,engine_version,input_snapshot,deadline_at,expires_at) VALUES
 ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','fixture-1',decode(repeat('33',32),'hex'),1,'test','{}',now()+interval '10 min',now()+interval '1 hour'),
 ('b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000002','fixture-2',decode(repeat('44',32),'hex'),1,'test','{}',now()+interval '10 min',now()+interval '1 hour');

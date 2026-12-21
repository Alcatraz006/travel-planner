\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.trips(id,owner_id,region_id,title) VALUES
 ('70000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Bali test A'),
 ('70000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Bali test B');
INSERT INTO public.trip_selections(trip_id,destination_id) VALUES ('70000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');
INSERT INTO public.itinerary_revisions(id,trip_id,version,engine_version,schema_version,mode,days,time_zone,validation_status,input_snapshot,result_provenance) VALUES
 ('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',1,'test',1,'manual',3,'Asia/Makassar','ready','{}','{}'),
 ('80000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000002',1,'test',1,'manual',3,'Asia/Makassar','ready','{}','{}');
INSERT INTO public.revision_candidates(revision_id,destination_id,origin,required,name_snapshot,source_id) VALUES
 ('80000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','explicit',true,'Synthetic A','10000000-0000-4000-8000-000000000001'),
 ('80000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','explicit',true,'Synthetic B','10000000-0000-4000-8000-000000000001');
INSERT INTO public.itinerary_days(id,revision_id,day_index,start_minute,end_minute,day_status) VALUES
 ('90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',1,480,1200,'planned'),
 ('90000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002',1,480,1200,'planned');
INSERT INTO public.itinerary_items(revision_id,day_id,destination_id,sequence_no,start_minute,visit_minutes,schedule_status)
 VALUES ('80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,480,60,'estimated');
DO $$
BEGIN
 -- DB-01 duplicates, each subtransaction must raise the expected SQLSTATE.
 BEGIN INSERT INTO public.trip_selections SELECT * FROM public.trip_selections LIMIT 1; RAISE EXCEPTION 'DB-01 selection accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO public.destination_categories SELECT * FROM public.destination_categories LIMIT 1; RAISE EXCEPTION 'DB-01 category accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO public.revision_candidates SELECT * FROM public.revision_candidates LIMIT 1; RAISE EXCEPTION 'DB-01 candidate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO public.itinerary_items(revision_id,day_id,destination_id,sequence_no,start_minute,visit_minutes,schedule_status) VALUES ('80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',1,600,60,'estimated'); RAISE EXCEPTION 'DB-01 sequence accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 -- DB-02 mismatch region/venue.
 BEGIN UPDATE public.destinations SET region_id='20000000-0000-4000-8000-000000000002' WHERE slug='tanah-lot-test'; RAISE EXCEPTION 'DB-02 mismatch accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 -- DB-03 wrong revision/day or absent candidate.
 BEGIN UPDATE public.itinerary_items SET day_id='90000000-0000-4000-8000-000000000002'; RAISE EXCEPTION 'DB-03 day accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN UPDATE public.itinerary_items SET destination_id='50000000-0000-4000-8000-000000000003'; RAISE EXCEPTION 'DB-03 candidate accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN SET CONSTRAINTS ALL IMMEDIATE; UPDATE public.itinerary_revisions SET base_revision_id='80000000-0000-4000-8000-000000000002' WHERE id='80000000-0000-4000-8000-000000000001'; RAISE EXCEPTION 'DB-03 base revision accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 -- DB-04 other trip's active revision.
 BEGIN SET CONSTRAINTS ALL IMMEDIATE; UPDATE public.trips SET active_revision_id='80000000-0000-4000-8000-000000000002' WHERE id='70000000-0000-4000-8000-000000000001'; RAISE EXCEPTION 'DB-04 active pointer accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 -- DB-05 negative duration, out-of-range day and invalid time window.
 BEGIN UPDATE public.itinerary_items SET visit_minutes=-1; RAISE EXCEPTION 'DB-05 duration accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.itinerary_days SET day_index=8; RAISE EXCEPTION 'DB-05 day accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.destination_schedules(destination_id,schedule_kind,weekday,start_minute,end_minute,confirmation_status,source_id) VALUES ('50000000-0000-4000-8000-000000000001','open_window',1,600,500,'estimated','10000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'DB-05 interval accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 RAISE NOTICE 'DB-01 through DB-05 passed';
END $$;
-- Check every new table has RLS enabled and zero direct privileges for both app roles.
DO $$
DECLARE t record; n integer:=0; role_name text;
BEGIN
 FOR t IN SELECT c.oid,c.relrowsecurity,nspname,relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE nspname IN ('private','public') AND relkind='r' LOOP
  n:=n+1;
  IF NOT t.relrowsecurity THEN RAISE EXCEPTION 'RLS missing on %.%',t.nspname,t.relname; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_table_privilege(role_name,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Direct grant %.% to %',t.nspname,t.relname,role_name; END IF;
  END LOOP;
 END LOOP;
 IF n<>17 THEN RAISE EXCEPTION 'Expected 17 migration tables, got %',n; END IF;
 IF has_schema_privilege('anon','private','USAGE') OR has_schema_privilege('authenticated','private','USAGE') THEN RAISE EXCEPTION 'Private schema exposed'; END IF;
 RAISE NOTICE '17 tables default-deny';
END $$;
ROLLBACK;

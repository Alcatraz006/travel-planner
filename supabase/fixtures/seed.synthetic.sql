-- Explicit disposable database only. Never included in production migrations.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'travel_planner_test' OR current_setting('travel_planner.fixture_mode',true) IS DISTINCT FROM 'synthetic_test' THEN
  RAISE EXCEPTION 'Synthetic seed requires disposable travel_planner_test and explicit fixture mode';
 END IF;
END $$;
INSERT INTO private.data_sources(id,source_type,publisher,review_status) VALUES
 ('10000000-0000-4000-8000-000000000001','synthetic_test','Synthetic development fixture','pending');
INSERT INTO public.regions(id,slug,name,admin_type,time_zone,supported,source_id) VALUES
 ('20000000-0000-4000-8000-000000000001','bali-test','Bali (synthetic)','province','Asia/Makassar',true,'10000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002','other-test','Other (synthetic)','supported_area','Asia/Jakarta',false,'10000000-0000-4000-8000-000000000001');
INSERT INTO public.categories(id,slug,name) VALUES ('30000000-0000-4000-8000-000000000001','budaya-test','Budaya (synthetic)');
INSERT INTO public.venues(id,region_id,name,source_id) VALUES
 ('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Tanah Lot (synthetic)','10000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Uluwatu (synthetic)','10000000-0000-4000-8000-000000000001');
INSERT INTO public.destinations(id,region_id,venue_id,slug,name,kind,source_id) VALUES
 ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','tanah-lot-test','Tanah Lot (synthetic)','attraction','10000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','uluwatu-test','Pura Uluwatu (synthetic)','attraction','10000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','kecak-test','Tari Kecak (synthetic)','event','10000000-0000-4000-8000-000000000001');
INSERT INTO public.destination_categories(destination_id,category_id)
 SELECT id,'30000000-0000-4000-8000-000000000001' FROM public.destinations WHERE slug LIKE '%-test';
-- No facts about actual opening times, coordinates, images, or external Place IDs.
COMMIT;

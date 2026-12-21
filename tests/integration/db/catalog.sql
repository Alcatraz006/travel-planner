\set ON_ERROR_STOP on
BEGIN;
-- Real curated pilot rows published ONLY in the disposable local review DB.
DO $$ DECLARE d uuid; kecak uuid; temple uuid; src uuid; BEGIN
 IF (SELECT count(*) FROM public.regions WHERE slug='bali' AND publication='published' AND time_zone='Asia/Makassar')<>1 THEN RAISE EXCEPTION 'pilot region missing'; END IF;
 IF (SELECT count(*) FROM public.venues WHERE publication='published')<>5 OR (SELECT count(*) FROM public.destinations WHERE publication='published')<>6 THEN RAISE EXCEPTION 'pilot cardinality'; END IF;
 IF EXISTS(SELECT 1 FROM public.destinations WHERE publication='published' AND (availability_status<>'unknown' OR NOT private.catalog_destination_eligible(id,'display') OR NOT private.catalog_destination_eligible(id,'scheduling') OR private.catalog_destination_eligible(id,'share') OR private.catalog_destination_eligible(id,'export'))) THEN RAISE EXCEPTION 'catalog rights or availability invalid'; END IF;
 SELECT id INTO kecak FROM public.destinations WHERE slug='tari-kecak-uluwatu';
 SELECT id INTO temple FROM public.destinations WHERE slug='pura-uluwatu';
 IF kecak IS NULL OR temple IS NULL OR kecak=temple OR (SELECT venue_id FROM public.destinations WHERE id=kecak) IS DISTINCT FROM (SELECT venue_id FROM public.destinations WHERE id=temple) THEN RAISE EXCEPTION 'event venue model'; END IF;
 IF EXISTS(SELECT 1 FROM public.destination_schedules) OR EXISTS(SELECT 1 FROM public.destination_assets) THEN RAISE EXCEPTION 'unexpected schedule or asset'; END IF;
 SELECT id,(provenance->>'name')::uuid INTO d,src FROM public.destinations WHERE slug='tanah-lot';
 UPDATE private.data_sources SET review_status='withdrawn' WHERE id=src;
 IF private.catalog_destination_eligible(d,'display') OR private.catalog_destination_eligible(d,'scheduling') OR NOT private.catalog_destination_eligible(temple,'display') THEN RAISE EXCEPTION 'withdrawal not enforced'; END IF;
 BEGIN UPDATE public.destinations SET publication='published' WHERE id=d; RAISE EXCEPTION 'republish accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog destination publication blocked' THEN RAISE; END IF; END;
 UPDATE private.data_sources SET review_status='approved' WHERE id=src;
 IF NOT private.catalog_destination_eligible(d,'display') THEN RAISE EXCEPTION 'restore failed'; END IF;
 UPDATE private.data_sources SET valid_until=statement_timestamp()-interval '1 second' WHERE id=src;
 IF private.catalog_destination_eligible(d,'display') THEN RAISE EXCEPTION 'expiry ignored'; END IF;
 UPDATE private.data_sources SET valid_until=NULL WHERE id=src;
 BEGIN UPDATE public.destinations SET description='unreviewed raw provider data' WHERE id=d; RAISE EXCEPTION 'raw field published'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog destination publication blocked' THEN RAISE; END IF; END;
 BEGIN UPDATE public.destinations SET provenance=provenance||'{"raw_provider_payload":"bad"}'::jsonb WHERE id=d; RAISE EXCEPTION 'bad provenance published'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog destination publication blocked' THEN RAISE; END IF; END;
 BEGIN UPDATE public.regions SET publication='published' WHERE slug='bali-test'; RAISE EXCEPTION 'synthetic fixture published'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog region publication blocked' THEN RAISE; END IF; END;
 BEGIN INSERT INTO public.destination_assets(destination_id,storage_key,alt_text,source_id,publication) VALUES(d,'unreviewed','Unreviewed',src,'published'); RAISE EXCEPTION 'asset published'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog asset publication blocked' THEN RAISE; END IF; END;
 IF has_function_privilege('anon','private.catalog_destination_eligible(uuid,text)','EXECUTE') OR has_function_privilege('travel_planner_worker','private.catalog_destination_eligible(uuid,text)','EXECUTE') OR has_table_privilege('anon','public.destinations','SELECT') THEN RAISE EXCEPTION 'catalog exposed directly'; END IF;
END $$;
ROLLBACK;
\echo Catalog publication, field rights, expiry, synthetic isolation and withdrawal gates passed

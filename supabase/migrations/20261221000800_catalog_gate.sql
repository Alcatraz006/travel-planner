BEGIN;
-- WP-03.01: minimal Bali pilot publication gate. No public grants or raw provider storage.
CREATE FUNCTION private.catalog_source_allowed(p_source uuid,p_use text,p_field text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS (
  SELECT 1 FROM private.data_sources s WHERE s.id=p_source
  AND p_use IN ('display','durable_storage','scheduling','derived_storage','share','export')
  AND ((s.source_type='curated' AND s.license_code='FIRST_PARTY_FACTS') OR (s.source_type='licensed' AND s.license_code='CC0-1.0'))
  AND s.review_status='approved' AND s.reviewed_at IS NOT NULL AND s.verified_at IS NOT NULL
  AND s.verified_at<=s.reviewed_at AND s.reviewed_at<=statement_timestamp()
  AND (s.valid_until IS NULL OR s.valid_until>statement_timestamp())
  AND s.rights->p_use='true'::jsonb
  AND (p_field IS NULL OR s.permitted_fields->p_field->p_use='true'::jsonb)
 );
$$;
REVOKE ALL ON FUNCTION private.catalog_source_allowed(uuid,text,text) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;

CREATE FUNCTION private.catalog_row_allowed(p_source uuid,p_provenance jsonb,p_group text,p_use text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE fields text[]; f text; ref text;
BEGIN
 fields:=CASE p_group
 WHEN 'region' THEN ARRAY['name','slug','admin_type','country_code','time_zone','supported']
 WHEN 'venue' THEN ARRAY['name','region_id']
 WHEN 'destination' THEN ARRAY['name','slug','region_id','venue_id','kind','availability_status']
 ELSE NULL END;
 IF fields IS NULL OR jsonb_typeof(p_provenance) IS DISTINCT FROM 'object'
 OR NOT private.catalog_source_allowed(p_source,p_use) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_provenance))<>cardinality(fields) THEN RETURN false; END IF;
 FOREACH f IN ARRAY fields LOOP
  ref:=p_provenance->>f;
  IF ref IS NULL OR ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  IF NOT private.catalog_source_allowed(ref::uuid,p_use,p_group||'.'||f) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION private.catalog_row_allowed(uuid,jsonb,text,text) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;

CREATE FUNCTION private.catalog_region_eligible(p_id uuid,p_use text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.regions r WHERE r.id=p_id AND r.publication='published'
 AND r.slug='bali' AND r.name='Bali' AND r.admin_type='province' AND r.country_code='ID'
 AND r.parent_id IS NULL AND r.time_zone='Asia/Makassar' AND r.supported
 AND private.catalog_row_allowed(r.source_id,r.provenance,'region',p_use));
$$;
CREATE FUNCTION private.catalog_venue_eligible(p_id uuid,p_use text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.venues v WHERE v.id=p_id AND v.publication='published'
 AND v.latitude IS NULL AND v.longitude IS NULL AND v.location_label IS NULL
 AND private.catalog_region_eligible(v.region_id,p_use)
 AND private.catalog_row_allowed(v.source_id,v.provenance,'venue',p_use));
$$;
CREATE FUNCTION private.catalog_destination_eligible(p_id uuid,p_use text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.destinations d WHERE d.id=p_id AND d.publication='published'
 AND d.venue_id IS NOT NULL AND d.description IS NULL AND d.default_visit_minutes IS NULL AND d.availability_status='unknown'
 AND private.catalog_region_eligible(d.region_id,p_use) AND private.catalog_venue_eligible(d.venue_id,p_use)
 AND private.catalog_row_allowed(d.source_id,d.provenance,'destination',p_use)
 AND EXISTS(SELECT 1 FROM public.destination_categories c JOIN public.categories a ON a.id=c.category_id WHERE c.destination_id=d.id AND a.active)
 AND NOT EXISTS(SELECT 1 FROM public.destination_categories c JOIN public.categories a ON a.id=c.category_id WHERE c.destination_id=d.id AND NOT a.active)
 AND NOT EXISTS(SELECT 1 FROM public.destination_schedules x WHERE x.destination_id=d.id)
 AND NOT EXISTS(SELECT 1 FROM public.destination_assets x WHERE x.destination_id=d.id AND x.publication='published'));
$$;
REVOKE ALL ON FUNCTION private.catalog_region_eligible(uuid,text),private.catalog_venue_eligible(uuid,text),private.catalog_destination_eligible(uuid,text) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;

-- Publication changes must be checked inside the transaction. Eligibility must
-- be re-evaluated at consumption time, including rights withdrawal/expiry.
CREATE FUNCTION private.catalog_guard_publish()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE use_name text;
BEGIN
 IF NEW.publication<>'published' THEN RETURN NEW; END IF;
 FOREACH use_name IN ARRAY ARRAY['display','durable_storage'] LOOP
  IF TG_TABLE_NAME='regions' THEN
   IF NEW.slug<>'bali' OR NEW.name<>'Bali' OR NEW.admin_type<>'province' OR NEW.country_code<>'ID' OR NEW.parent_id IS NOT NULL
   OR NEW.time_zone<>'Asia/Makassar' OR NOT NEW.supported
   OR NOT private.catalog_row_allowed(NEW.source_id,NEW.provenance,'region',use_name) THEN RAISE EXCEPTION 'catalog region publication blocked'; END IF;
  ELSIF TG_TABLE_NAME='venues' THEN
   IF NEW.latitude IS NOT NULL OR NEW.longitude IS NOT NULL OR NEW.location_label IS NOT NULL
   OR NOT private.catalog_region_eligible(NEW.region_id,use_name)
   OR NOT private.catalog_row_allowed(NEW.source_id,NEW.provenance,'venue',use_name) THEN RAISE EXCEPTION 'catalog venue publication blocked'; END IF;
  ELSIF TG_TABLE_NAME='destinations' THEN
   IF NEW.venue_id IS NULL OR NEW.description IS NOT NULL OR NEW.default_visit_minutes IS NOT NULL OR NEW.availability_status<>'unknown'
   OR NOT private.catalog_region_eligible(NEW.region_id,use_name) OR NOT private.catalog_venue_eligible(NEW.venue_id,use_name)
   OR NOT private.catalog_row_allowed(NEW.source_id,NEW.provenance,'destination',use_name)
   OR NOT EXISTS(SELECT 1 FROM public.destination_categories c JOIN public.categories a ON a.id=c.category_id WHERE c.destination_id=NEW.id AND a.active)
   OR EXISTS(SELECT 1 FROM public.destination_categories c JOIN public.categories a ON a.id=c.category_id WHERE c.destination_id=NEW.id AND NOT a.active)
   OR EXISTS(SELECT 1 FROM public.destination_schedules x WHERE x.destination_id=NEW.id)
   OR EXISTS(SELECT 1 FROM public.destination_assets x WHERE x.destination_id=NEW.id AND x.publication='published')
   THEN RAISE EXCEPTION 'catalog destination publication blocked'; END IF;
  ELSE RAISE EXCEPTION 'catalog asset publication blocked'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.catalog_guard_publish() FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
CREATE TRIGGER catalog_region_publish BEFORE INSERT OR UPDATE ON public.regions FOR EACH ROW EXECUTE FUNCTION private.catalog_guard_publish();
CREATE TRIGGER catalog_venue_publish BEFORE INSERT OR UPDATE ON public.venues FOR EACH ROW EXECUTE FUNCTION private.catalog_guard_publish();
CREATE TRIGGER catalog_destination_publish BEFORE INSERT OR UPDATE ON public.destinations FOR EACH ROW EXECUTE FUNCTION private.catalog_guard_publish();
CREATE TRIGGER catalog_asset_publish BEFORE INSERT OR UPDATE ON public.destination_assets FOR EACH ROW EXECUTE FUNCTION private.catalog_guard_publish();
COMMIT;

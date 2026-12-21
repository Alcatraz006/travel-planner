BEGIN;
CREATE TABLE private.data_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_type text NOT NULL CHECK(source_type IN ('curated','official','licensed','user_authored','synthetic_test','external_reference')),
 publisher text NOT NULL CHECK(btrim(publisher)<>''),
 source_uri text, license_code text,
 rights jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(rights)='object'),
 permitted_fields jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(permitted_fields)='object'),
 review_status text NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','approved','withdrawn')),
 reviewed_at timestamptz, verified_at timestamptz, valid_until timestamptz, notes text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 -- Synthetic data is permitted only in the explicitly named disposable test DB.
 CONSTRAINT synthetic_test_database CHECK(source_type <> 'synthetic_test' OR current_database() = 'travel_planner_test')
);
CREATE TABLE public.regions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), parent_id uuid REFERENCES public.regions(id) ON DELETE RESTRICT,
 slug text NOT NULL UNIQUE CHECK(btrim(slug)<>''), name text NOT NULL CHECK(btrim(name)<>''),
 admin_type text NOT NULL CHECK(admin_type IN ('province','regency','city','district','supported_area')),
 country_code char(2) NOT NULL DEFAULT 'ID', time_zone text NOT NULL CHECK(btrim(time_zone)<>''),
 supported boolean NOT NULL DEFAULT false, publication text NOT NULL DEFAULT 'draft' CHECK(publication IN ('draft','published','archived')),
 source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT,
 provenance jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(provenance)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(parent_id IS DISTINCT FROM id)
);
CREATE TABLE public.categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE CHECK(btrim(slug)<>''),
 name text NOT NULL CHECK(btrim(name)<>''), active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.venues (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), region_id uuid NOT NULL REFERENCES public.regions(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK(btrim(name)<>''), latitude numeric(9,6), longitude numeric(9,6), location_label text,
 source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT,
 provenance jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(provenance)='object'),
 publication text NOT NULL DEFAULT 'draft' CHECK(publication IN ('draft','published','archived')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,region_id),
 CHECK((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
CREATE TABLE public.destinations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), region_id uuid NOT NULL REFERENCES public.regions(id) ON DELETE RESTRICT,
 venue_id uuid, slug text NOT NULL CHECK(btrim(slug)<>''), name text NOT NULL CHECK(btrim(name)<>''),
 kind text NOT NULL CHECK(kind IN ('attraction','event','experience')), description text,
 default_visit_minutes smallint CHECK(default_visit_minutes BETWEEN 1 AND 1440),
 availability_status text NOT NULL DEFAULT 'unknown' CHECK(availability_status IN ('known','unknown','needs_review')),
 publication text NOT NULL DEFAULT 'draft' CHECK(publication IN ('draft','published','archived')),
 source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT,
 provenance jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(provenance)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,region_id), UNIQUE(region_id,slug),
 FOREIGN KEY(venue_id,region_id) REFERENCES public.venues(id,region_id) ON DELETE RESTRICT
);
CREATE TABLE public.destination_categories (
 destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
 category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(destination_id,category_id)
);
CREATE TABLE public.destination_schedules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
 schedule_kind text NOT NULL CHECK(schedule_kind IN ('open_window','event_slot','closed')),
 weekday smallint CHECK(weekday BETWEEN 1 AND 7), local_date date,
 start_minute smallint, end_minute smallint,
 confirmation_status text NOT NULL CHECK(confirmation_status IN ('verified','estimated','unknown')),
 source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT, verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((weekday IS NULL) <> (local_date IS NULL)),
 CHECK((schedule_kind='closed' AND start_minute IS NULL AND end_minute IS NULL)
 OR (start_minute IS NOT NULL AND end_minute IS NOT NULL AND start_minute>=0 AND start_minute<end_minute AND end_minute<=1440)),
 CHECK(schedule_kind<>'event_slot' OR confirmation_status<>'verified' OR (local_date IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE TABLE public.destination_assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
 storage_key text NOT NULL UNIQUE CHECK(btrim(storage_key)<>''), alt_text text NOT NULL CHECK(btrim(alt_text)<>''),
 attribution text, sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT,
 publication text NOT NULL DEFAULT 'draft' CHECK(publication IN ('draft','published','archived')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.place_references (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider='google'), external_place_id text NOT NULL CHECK(btrim(external_place_id)<>''),
 verified_at timestamptz, status text NOT NULL CHECK(status IN ('active','stale','disabled')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(destination_id,provider,external_place_id)
);
CREATE INDEX ON private.data_sources(review_status,valid_until);
CREATE INDEX ON public.regions(parent_id);
CREATE INDEX ON public.regions(publication,supported);
CREATE INDEX ON public.venues(region_id,publication);
CREATE INDEX ON public.destinations(region_id,publication,id);
CREATE INDEX ON public.destinations(venue_id);
CREATE INDEX ON public.destination_categories(category_id,destination_id);
CREATE INDEX ON public.destination_schedules(destination_id,local_date);
CREATE INDEX ON public.destination_schedules(destination_id,weekday);
CREATE INDEX ON public.destination_assets(destination_id,publication,sort_order);
CREATE INDEX ON private.place_references(destination_id,provider,status);
-- RLS with no policies: default-deny from creation; no client grants.
DO $$
DECLARE name text;
BEGIN
 FOREACH name IN ARRAY ARRAY['public.regions','public.categories','public.venues','public.destinations','public.destination_categories','public.destination_schedules','public.destination_assets','private.data_sources','private.place_references'] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated',name);
 END LOOP;
END $$;
COMMIT;

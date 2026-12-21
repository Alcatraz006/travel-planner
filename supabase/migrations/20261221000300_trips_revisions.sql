BEGIN;
CREATE TABLE public.trips (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 region_id uuid NOT NULL REFERENCES public.regions(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK(btrim(title)<>'' AND char_length(title)<=120), client_draft_id uuid,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','saved','archived')),
 active_revision_id uuid, row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>=1),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,owner_id)
);
CREATE UNIQUE INDEX ON public.trips(owner_id,client_draft_id) WHERE client_draft_id IS NOT NULL;
CREATE TABLE public.trip_preferences (
 trip_id uuid PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
 mode text NOT NULL CHECK(mode IN ('manual','auto')), days smallint NOT NULL CHECK(days BETWEEN 1 AND 7),
 start_date date, time_zone text NOT NULL CHECK(btrim(time_zone)<>''), transport text NOT NULL CHECK(transport='car'),
 pace text NOT NULL CHECK(pace IN ('relaxed','balanced','packed')),
 daily_start_minute smallint NOT NULL CHECK(daily_start_minute BETWEEN 0 AND 1439),
 daily_end_minute smallint NOT NULL CHECK(daily_end_minute BETWEEN 1 AND 1440 AND daily_end_minute>daily_start_minute),
 start_point jsonb CHECK(jsonb_typeof(start_point)='object'), end_point jsonb CHECK(jsonb_typeof(end_point)='object'),
 interests jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(interests)='array'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.trip_selections (
 trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
 destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE RESTRICT,
 required boolean NOT NULL DEFAULT false, priority smallint NOT NULL DEFAULT 0 CHECK(priority>=0),
 lock_spec jsonb CHECK(jsonb_typeof(lock_spec)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(trip_id,destination_id)
);
CREATE TABLE public.itinerary_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
 version integer NOT NULL CHECK(version>=1), base_revision_id uuid, accepted_at timestamptz NOT NULL DEFAULT now(),
 engine_version text NOT NULL CHECK(btrim(engine_version)<>''), schema_version smallint NOT NULL CHECK(schema_version>=1),
 mode text NOT NULL CHECK(mode IN ('manual','auto')), days smallint NOT NULL CHECK(days BETWEEN 1 AND 7),
 start_date date, time_zone text NOT NULL CHECK(btrim(time_zone)<>''), validation_status text NOT NULL CHECK(validation_status IN ('ready','partial')),
 partial_acknowledged boolean NOT NULL DEFAULT false CHECK(validation_status<>'partial' OR partial_acknowledged),
 input_snapshot jsonb NOT NULL CHECK(jsonb_typeof(input_snapshot)='object'),
 warnings jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(warnings)='array'),
 result_provenance jsonb NOT NULL CHECK(jsonb_typeof(result_provenance)='object'),
 UNIQUE(trip_id,id), UNIQUE(trip_id,version),
 FOREIGN KEY(trip_id,base_revision_id) REFERENCES public.itinerary_revisions(trip_id,id) DEFERRABLE INITIALLY DEFERRED,
 CHECK(base_revision_id IS DISTINCT FROM id)
);
ALTER TABLE public.trips ADD CONSTRAINT trips_active_revision_fk FOREIGN KEY(id,active_revision_id)
 REFERENCES public.itinerary_revisions(trip_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.revision_candidates (
 revision_id uuid NOT NULL REFERENCES public.itinerary_revisions(id) ON DELETE CASCADE,
 destination_id uuid NOT NULL REFERENCES public.destinations(id) ON DELETE RESTRICT,
 origin text NOT NULL CHECK(origin IN ('explicit','recommended')), required boolean NOT NULL,
 name_snapshot text NOT NULL CHECK(btrim(name_snapshot)<>''), source_id uuid NOT NULL REFERENCES private.data_sources(id) ON DELETE RESTRICT,
 reason_codes jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(reason_codes)='array'), lock_spec jsonb CHECK(jsonb_typeof(lock_spec)='object'),
 visit_minutes_snapshot smallint CHECK(visit_minutes_snapshot BETWEEN 1 AND 1440),
 PRIMARY KEY(revision_id,destination_id)
);
CREATE TABLE public.itinerary_days (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), revision_id uuid NOT NULL REFERENCES public.itinerary_revisions(id) ON DELETE CASCADE,
 day_index smallint NOT NULL CHECK(day_index BETWEEN 1 AND 7), local_date date,
 start_minute smallint NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),
 end_minute smallint NOT NULL CHECK(end_minute BETWEEN 1 AND 1440 AND end_minute>start_minute),
 day_status text NOT NULL CHECK(day_status IN ('planned','flexible')), UNIQUE(revision_id,id), UNIQUE(revision_id,day_index)
);
CREATE TABLE public.itinerary_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), revision_id uuid NOT NULL, day_id uuid NOT NULL, destination_id uuid NOT NULL,
 sequence_no smallint NOT NULL CHECK(sequence_no>=1), start_minute smallint NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),
 visit_minutes smallint NOT NULL CHECK(visit_minutes>0 AND start_minute::integer+visit_minutes<=1440),
 locked boolean NOT NULL DEFAULT false,
 schedule_status text NOT NULL CHECK(schedule_status IN ('estimated','confirmed_window','unknown_availability')),
 FOREIGN KEY(revision_id,day_id) REFERENCES public.itinerary_days(revision_id,id) ON DELETE CASCADE,
 FOREIGN KEY(revision_id,destination_id) REFERENCES public.revision_candidates(revision_id,destination_id) ON DELETE CASCADE,
 UNIQUE(day_id,sequence_no), UNIQUE(revision_id,destination_id)
);
CREATE TABLE public.unscheduled_items (
 revision_id uuid NOT NULL, destination_id uuid NOT NULL,
 reason_codes jsonb NOT NULL CHECK(jsonb_typeof(reason_codes)='array' AND jsonb_array_length(reason_codes)>0),
 detail text, suggested_actions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(suggested_actions)='array'),
 PRIMARY KEY(revision_id,destination_id),
 FOREIGN KEY(revision_id,destination_id) REFERENCES public.revision_candidates(revision_id,destination_id) ON DELETE CASCADE
);
CREATE INDEX ON public.trips(owner_id,updated_at DESC);
CREATE INDEX ON public.trips(region_id);
CREATE INDEX ON public.trip_selections(destination_id);
CREATE INDEX ON public.itinerary_revisions(trip_id,base_revision_id);
CREATE INDEX ON public.revision_candidates(destination_id);
CREATE INDEX ON public.itinerary_items(revision_id,day_id);
DO $$
DECLARE name text;
BEGIN
 FOREACH name IN ARRAY ARRAY['public.trips','public.trip_preferences','public.trip_selections','public.itinerary_revisions','public.revision_candidates','public.itinerary_days','public.itinerary_items','public.unscheduled_items'] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated',name);
 END LOOP;
END $$;
COMMIT;

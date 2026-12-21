BEGIN;
CREATE TABLE private.quota_buckets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 scope_type text NOT NULL CHECK(scope_type IN ('global','actor','job')),
 scope_key text NOT NULL CHECK(btrim(scope_key) <> ''),
 metric text NOT NULL CHECK(btrim(metric) <> ''),
 period_start timestamptz NOT NULL, period_end timestamptz NOT NULL CHECK(period_end>period_start),
 limit_units bigint NOT NULL CHECK(limit_units>=0),
 reserved_units bigint NOT NULL DEFAULT 0 CHECK(reserved_units>=0),
 consumed_units bigint NOT NULL DEFAULT 0 CHECK(consumed_units>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(scope_type,scope_key,metric,period_start,period_end),
 CHECK(scope_type<>'global' OR scope_key='GLOBAL')
);
CREATE TABLE private.quota_reservations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid REFERENCES private.generation_jobs(id) ON DELETE SET NULL,
 actor_key text NOT NULL CHECK(btrim(actor_key)<>''), attempt_key text NOT NULL UNIQUE CHECK(btrim(attempt_key)<>''),
 metric text NOT NULL CHECK(btrim(metric)<>''), reserved_units bigint NOT NULL CHECK(reserved_units>0),
 accounted_units bigint NOT NULL DEFAULT 0 CHECK(accounted_units>=0),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','dispatched','settled','released','uncertain')),
 expires_at timestamptz NOT NULL, dispatched_at timestamptz, settled_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at>created_at),
 CHECK(state NOT IN ('dispatched','settled','uncertain') OR dispatched_at IS NOT NULL),
 CHECK(state NOT IN ('settled','released') OR settled_at IS NOT NULL)
);
CREATE TABLE private.quota_reservation_allocations (
 reservation_id uuid NOT NULL REFERENCES private.quota_reservations(id) ON DELETE RESTRICT,
 bucket_id uuid NOT NULL REFERENCES private.quota_buckets(id) ON DELETE RESTRICT,
 reserved_units bigint NOT NULL CHECK(reserved_units>0), accounted_units bigint NOT NULL DEFAULT 0 CHECK(accounted_units>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(reservation_id,bucket_id)
);
CREATE TABLE private.operation_keys (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 operation text NOT NULL CHECK(operation IN ('import_draft','accept_revision','delete_trip','create_share','revoke_share')),
 idempotency_key text NOT NULL CHECK(char_length(idempotency_key) BETWEEN 1 AND 128),
 request_fingerprint bytea NOT NULL CHECK(octet_length(request_fingerprint)=32),
 target_id uuid, result_code text NOT NULL CHECK(btrim(result_code)<>''),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL CHECK(expires_at>created_at),
 UNIQUE(owner_id,operation,idempotency_key)
);
CREATE TABLE private.share_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 trip_id uuid NOT NULL, revision_id uuid NOT NULL,
 token_hash bytea NOT NULL UNIQUE CHECK(octet_length(token_hash)=32),
 projection_version integer NOT NULL CHECK(projection_version>=1),
 projection_policy jsonb NOT NULL CHECK(jsonb_typeof(projection_policy)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, revoked_at timestamptz,
 CHECK(expires_at IS NULL OR expires_at>created_at), CHECK(revoked_at IS NULL OR revoked_at>=created_at),
 FOREIGN KEY(trip_id,owner_id) REFERENCES public.trips(id,owner_id) ON DELETE CASCADE,
 FOREIGN KEY(trip_id,revision_id) REFERENCES public.itinerary_revisions(trip_id,id) ON DELETE CASCADE
);
CREATE INDEX ON private.quota_buckets(period_end);
CREATE INDEX ON private.quota_reservations(job_id);
CREATE INDEX ON private.quota_reservations(state,expires_at);
CREATE INDEX ON private.quota_reservations(actor_key,created_at);
CREATE INDEX ON private.quota_reservation_allocations(bucket_id,reservation_id);
CREATE INDEX ON private.operation_keys(expires_at);
CREATE INDEX ON private.share_links(owner_id,created_at);
CREATE INDEX ON private.share_links(trip_id,revision_id);
CREATE INDEX ON private.share_links(expires_at);
DO $$
DECLARE name text;
BEGIN
 FOREACH name IN ARRAY ARRAY['private.quota_buckets','private.quota_reservations','private.quota_reservation_allocations','private.operation_keys','private.share_links'] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated',name);
 END LOOP;
END $$;
COMMIT;

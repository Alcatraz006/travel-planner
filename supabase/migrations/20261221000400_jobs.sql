BEGIN;
CREATE TABLE private.guest_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_token_hash bytea NOT NULL UNIQUE CHECK(octet_length(session_token_hash)=32),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at>created_at), CHECK(revoked_at IS NULL OR revoked_at>=created_at)
);
CREATE TABLE private.generation_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
 guest_session_id uuid REFERENCES private.guest_sessions(id) ON DELETE CASCADE,
 trip_id uuid, base_revision_id uuid, base_row_version bigint,
 idempotency_key text NOT NULL CHECK(char_length(idempotency_key) BETWEEN 1 AND 128),
 input_fingerprint bytea NOT NULL CHECK(octet_length(input_fingerprint)=32),
 schema_version smallint NOT NULL CHECK(schema_version>=1), engine_version text NOT NULL CHECK(btrim(engine_version)<>''),
 input_snapshot jsonb NOT NULL CHECK(jsonb_typeof(input_snapshot)='object'),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','ready','partial','failed','cancelled')),
 stage text CHECK(stage IN ('validate','candidates','routing','schedule','validate_result')),
 attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count>=0),
 available_at timestamptz NOT NULL DEFAULT now(), deadline_at timestamptz NOT NULL,
 lease_until timestamptz, fencing_token bigint NOT NULL DEFAULT 0 CHECK(fencing_token>=0),
 cancel_requested_at timestamptz,
 result_proposal jsonb CHECK(jsonb_typeof(result_proposal)='object'),
 error_code text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz, expires_at timestamptz NOT NULL,
 CHECK((owner_id IS NULL) <> (guest_session_id IS NULL)),
 CHECK(trip_id IS NULL OR (owner_id IS NOT NULL AND base_row_version IS NOT NULL AND base_row_version>=1)),
 CHECK(base_revision_id IS NULL OR trip_id IS NOT NULL),
 CHECK(base_row_version IS NULL OR base_row_version>=1),
 CHECK(deadline_at>created_at AND expires_at>deadline_at),
 CHECK((status='running') = (lease_until IS NOT NULL)),
 CHECK(lease_until IS NULL OR lease_until<=deadline_at),
 CHECK((status IN ('ready','partial','failed','cancelled')) = (finished_at IS NOT NULL)),
 CHECK((status IN ('ready','partial')) = (result_proposal IS NOT NULL)),
 CHECK(status <> 'failed' OR error_code IS NOT NULL),
 FOREIGN KEY(trip_id,owner_id) REFERENCES public.trips(id,owner_id) ON DELETE CASCADE,
 FOREIGN KEY(trip_id,base_revision_id) REFERENCES public.itinerary_revisions(trip_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX generation_account_idem_uq ON private.generation_jobs(owner_id,idempotency_key) WHERE owner_id IS NOT NULL;
CREATE UNIQUE INDEX generation_guest_idem_uq ON private.generation_jobs(guest_session_id,idempotency_key) WHERE guest_session_id IS NOT NULL;
CREATE INDEX ON private.guest_sessions(expires_at);
CREATE INDEX ON private.generation_jobs(available_at,created_at,id) WHERE status='queued';
CREATE INDEX ON private.generation_jobs(lease_until) WHERE status='running';
CREATE INDEX ON private.generation_jobs(expires_at);
CREATE INDEX ON private.generation_jobs(trip_id);
ALTER TABLE private.guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.generation_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.guest_sessions,private.generation_jobs FROM PUBLIC,anon,authenticated;
COMMIT;

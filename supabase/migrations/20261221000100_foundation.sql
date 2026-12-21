BEGIN;
-- Supabase provides these roles and auth.users; fail closed on a different target.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon')
      OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    RAISE EXCEPTION 'Required Supabase auth schema/roles are missing';
  END IF;
END $$;
CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
-- No client access until reviewed policies/projections in 006.
COMMIT;

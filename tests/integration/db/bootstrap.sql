-- ONLY in a newly initialized disposable PostgreSQL cluster, not Supabase/prod.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('60000000-0000-4000-8000-000000000001'), ('60000000-0000-4000-8000-000000000002');

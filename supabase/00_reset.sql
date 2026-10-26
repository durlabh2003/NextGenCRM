-- ═══════════════════════════════════════════════════════════════════════════
-- NextGen Education CRM — OPTIONAL: wipe the database before a clean install
-- Use this if you already ran an older 01_schema.sql / 02_seed.sql (demo data,
-- 4 roles). It DELETES ALL CRM TABLES AND DATA in the public schema.
-- Then run 01_schema.sql and 02_seed.sql again.
-- ═══════════════════════════════════════════════════════════════════════════

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO postgres;
GRANT ALL ON SCHEMA public TO postgres;
DO $$
DECLARE r text;
BEGIN
  -- restore Supabase's standard schema grants (roles that don't exist are skipped)
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', r);
    END IF;
  END LOOP;
END $$;

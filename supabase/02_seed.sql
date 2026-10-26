-- ═══════════════════════════════════════════════════════════════════════════
-- NextGen Education CRM — STEP 2 of 2: system defaults + your Admin login
-- No demo / mock data. Run in Supabase → SQL Editor AFTER 01_schema.sql.
--
--   >>> EDIT the three values in the "YOUR ADMIN LOGIN" block below first <<<
--
-- Creates:
--   • lead stages, admission stages, lost reasons (needed by the app; edit them
--     later in Administration → Masters & stages)
--   • one ADMIN user (skipped if an Admin already exists)
-- Everything else — centers, Center and Counsellor logins, courses,
-- universities, sessions, leads — you add inside the app.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

BEGIN;

-- ── Lead stages ────────────────────────────────────────────────────────────
INSERT INTO "LeadStage" ("id","key","name","order","category","color","isDefault") VALUES
  (gen_random_uuid()::text,'new','New',1,'OPEN','sky',true),
  (gen_random_uuid()::text,'contacted','Contacted',2,'OPEN','indigo',false),
  (gen_random_uuid()::text,'interested','Interested',3,'OPEN','violet',false),
  (gen_random_uuid()::text,'counselling_done','Counselling Done',4,'OPEN','purple',false),
  (gen_random_uuid()::text,'follow_up','Follow-up',5,'OPEN','amber',false),
  (gen_random_uuid()::text,'application_started','Application Started',6,'OPEN','orange',false),
  (gen_random_uuid()::text,'documents_pending','Documents Pending',7,'OPEN','yellow',false),
  (gen_random_uuid()::text,'application_submitted','Application Submitted',8,'OPEN','teal',false),
  (gen_random_uuid()::text,'admission_confirmed','Admission Confirmed',9,'WON','emerald',false),
  (gen_random_uuid()::text,'not_interested','Not Interested',10,'LOST','rose',false),
  (gen_random_uuid()::text,'lost','Lost',11,'LOST','red',false),
  (gen_random_uuid()::text,'invalid','Invalid / Junk',12,'LOST','slate',false)
ON CONFLICT ("key") DO NOTHING;

-- ── Admission (application) stages ─────────────────────────────────────────
INSERT INTO "AdmissionStage" ("id","key","name","order","category") VALUES
  (gen_random_uuid()::text,'docs_collected','Documents Collected',1,'OPEN'),
  (gen_random_uuid()::text,'form_filled','Form Filled',2,'OPEN'),
  (gen_random_uuid()::text,'submitted','Submitted to University',3,'OPEN'),
  (gen_random_uuid()::text,'under_review','Under Review',4,'OPEN'),
  (gen_random_uuid()::text,'provisional','Offer / Provisional Admission',5,'OPEN'),
  (gen_random_uuid()::text,'enrolled','Enrollment Confirmed',6,'WON'),
  (gen_random_uuid()::text,'rejected','Rejected',7,'LOST'),
  (gen_random_uuid()::text,'withdrawn','Withdrawn',8,'LOST')
ON CONFLICT ("key") DO NOTHING;

-- ── Lost reasons ───────────────────────────────────────────────────────────
INSERT INTO "LostReason" ("id","label")
SELECT gen_random_uuid()::text, x FROM unnest(ARRAY[
  'Not reachable','Joined another institute','Course not available','Not eligible',
  'Budget constraints','Plans postponed','Wrong number / invalid',
  'Not interested in online/distance mode','Other']) AS x
ON CONFLICT ("label") DO NOTHING;

COMMIT;

-- ── YOUR ADMIN LOGIN ───────────────────────────────────────────────────────
DO $$
DECLARE
  admin_name     text := 'Admin';               -- ← your name
  admin_email    text := 'you@example.com';     -- ← your login email
  admin_password text := 'ChangeMe123';         -- ← 8+ chars, a letter and a number
  existing       text;
BEGIN
  SELECT "email" INTO existing FROM "User" WHERE "role" = 'ADMIN' LIMIT 1;
  IF existing IS NOT NULL THEN
    RAISE NOTICE 'An Admin already exists (%) - no user created.', existing;
    RETURN;
  END IF;
  IF lower(admin_email) LIKE '%@example.com' OR admin_password = 'Change' || 'Me123' THEN
    RAISE EXCEPTION 'Edit admin_email and admin_password in the "YOUR ADMIN LOGIN" block, then run this script again.';
  END IF;
  IF length(admin_password) < 8 OR admin_password !~ '[A-Za-z]' OR admin_password !~ '[0-9]' THEN
    RAISE EXCEPTION 'admin_password must be 8+ characters with at least one letter and one number.';
  END IF;

  INSERT INTO "User" ("id","name","email","passwordHash","role","canCreateLeads","canUploadDocuments","updatedAt")
  VALUES (gen_random_uuid()::text, admin_name, lower(trim(admin_email)),
          extensions.crypt(admin_password, extensions.gen_salt('bf', 10)),
          'ADMIN', true, true, now());
  RAISE NOTICE 'Admin created: %', lower(trim(admin_email));
END $$;

-- Quick check
SELECT
  (SELECT count(*) FROM "LeadStage")      AS lead_stages,
  (SELECT count(*) FROM "AdmissionStage") AS admission_stages,
  (SELECT count(*) FROM "LostReason")     AS lost_reasons,
  (SELECT string_agg("email" || ' (' || "role" || ')', ', ') FROM "User") AS users;

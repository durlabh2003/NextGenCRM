-- ═══════════════════════════════════════════════════════════════════════════
-- NextGen Education CRM — STEP 2 of 2: master data + demo users + demo leads
-- Run in Supabase → SQL Editor AFTER 01_schema.sql.  Safe to re-run.
-- All demo users get the password:  Admin@123   (change it below if you like)
-- ═══════════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

BEGIN;

-- ── Lead stages (configurable pipeline) ────────────────────────────────────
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

-- ── Universities ───────────────────────────────────────────────────────────
INSERT INTO "University" ("id","name","shortName","city","state") VALUES
  (gen_random_uuid()::text,'Amity University Online','Amity','Noida','Uttar Pradesh'),
  (gen_random_uuid()::text,'Manipal University Jaipur (Online)','MUJ','Jaipur','Rajasthan'),
  (gen_random_uuid()::text,'Lovely Professional University (Online)','LPU','Phagwara','Punjab'),
  (gen_random_uuid()::text,'NMIMS Centre for Distance and Online Education','NMIMS','Mumbai','Maharashtra'),
  (gen_random_uuid()::text,'Chandigarh University Online','CU','Mohali','Punjab'),
  (gen_random_uuid()::text,'Jain (Deemed-to-be University) Online','JAIN','Bengaluru','Karnataka'),
  (gen_random_uuid()::text,'DY Patil University Online','DYP','Navi Mumbai','Maharashtra'),
  (gen_random_uuid()::text,'Indira Gandhi National Open University','IGNOU','New Delhi','Delhi')
ON CONFLICT ("name") DO NOTHING;

-- ── Courses + specializations ──────────────────────────────────────────────
INSERT INTO "Course" ("id","name","level","durationMonths") VALUES
  (gen_random_uuid()::text,'MBA','PG',24),
  (gen_random_uuid()::text,'BBA','UG',36),
  (gen_random_uuid()::text,'BCA','UG',36),
  (gen_random_uuid()::text,'MCA','PG',24),
  (gen_random_uuid()::text,'B.Com','UG',36),
  (gen_random_uuid()::text,'M.Com','PG',24),
  (gen_random_uuid()::text,'BA','UG',36),
  (gen_random_uuid()::text,'MA','PG',24)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "Specialization" ("id","name","courseId")
SELECT gen_random_uuid()::text, s.spec, c."id"
FROM (VALUES
  ('MBA','Marketing'),('MBA','Finance'),('MBA','Human Resources'),('MBA','Business Analytics'),('MBA','IT Management'),('MBA','Operations'),
  ('BBA','General'),('BBA','Marketing'),('BBA','Finance'),
  ('BCA','General'),('BCA','Data Science'),('BCA','Cloud Computing'),
  ('MCA','General'),('MCA','Data Science'),('MCA','AI & ML'),('MCA','Cyber Security'),
  ('B.Com','General'),('B.Com','Accounting & Taxation'),
  ('M.Com','General'),('M.Com','Finance'),
  ('BA','General'),('BA','English'),('BA','Political Science'),
  ('MA','English'),('MA','Psychology'),('MA','Economics')
) AS s(course, spec)
JOIN "Course" c ON c."name" = s.course
ON CONFLICT ("courseId","name") DO NOTHING;

-- every university offers every course (IGNOU distance only)
INSERT INTO "UniversityCourse" ("id","universityId","courseId","modes")
SELECT gen_random_uuid()::text, u."id", c."id",
       CASE WHEN u."shortName" = 'IGNOU' THEN ARRAY['DISTANCE']::"StudyMode"[]
            ELSE ARRAY['ONLINE','DISTANCE']::"StudyMode"[] END
FROM "University" u CROSS JOIN "Course" c
ON CONFLICT ("universityId","courseId") DO NOTHING;

-- ── Admission sessions ─────────────────────────────────────────────────────
INSERT INTO "AdmissionSession" ("id","name","startDate","endDate") VALUES
  (gen_random_uuid()::text,'July 2026','2026-07-01','2026-10-31'),
  (gen_random_uuid()::text,'January 2027','2027-01-01','2027-04-30'),
  (gen_random_uuid()::text,'July 2027','2027-07-01','2027-10-31')
ON CONFLICT ("name") DO NOTHING;

-- ── Centers ────────────────────────────────────────────────────────────────
INSERT INTO "Center" ("id","code","name","city","state","updatedAt") VALUES
  (gen_random_uuid()::text,'DEL','NextGen Delhi (Laxmi Nagar)','Delhi','Delhi',now()),
  (gen_random_uuid()::text,'NOI','NextGen Noida (Sector 18)','Noida','Uttar Pradesh',now()),
  (gen_random_uuid()::text,'JAI','NextGen Jaipur (Malviya Nagar)','Jaipur','Rajasthan',now())
ON CONFLICT ("code") DO NOTHING;

-- ── Users (bcrypt hash via pgcrypto — compatible with the app's bcryptjs) ──
INSERT INTO "User" ("id","name","email","passwordHash","role","centerId","canUploadDocuments","organizationName","updatedAt")
SELECT gen_random_uuid()::text, u.name, u.email,
       extensions.crypt('Admin@123', extensions.gen_salt('bf', 10)),
       u.role::"Role",
       (SELECT "id" FROM "Center" WHERE "code" = u.center),
       u.docs, u.org, now()
FROM (VALUES
  ('Owner (Super Admin)',   'owner@nextgen.in',           'SUPER_ADMIN',  NULL,  true,  NULL),
  ('Delhi Center Admin',    'admin.del@nextgen.in',       'CENTER_ADMIN', 'DEL', true,  NULL),
  ('Noida Center Admin',    'admin.noi@nextgen.in',       'CENTER_ADMIN', 'NOI', true,  NULL),
  ('Jaipur Center Admin',   'admin.jai@nextgen.in',       'CENTER_ADMIN', 'JAI', true,  NULL),
  ('Anjali Rawat',          'counselor1.del@nextgen.in',  'COUNSELOR',    'DEL', true,  NULL),
  ('Vikas Tomar',           'counselor2.del@nextgen.in',  'COUNSELOR',    'DEL', false, NULL),
  ('Sonal Arora',           'counselor1.noi@nextgen.in',  'COUNSELOR',    'NOI', true,  NULL),
  ('Pankaj Dubey',          'counselor2.noi@nextgen.in',  'COUNSELOR',    'NOI', false, NULL),
  ('Kritika Shekhawat',     'counselor1.jai@nextgen.in',  'COUNSELOR',    'JAI', true,  NULL),
  ('Mohit Saini',           'counselor2.jai@nextgen.in',  'COUNSELOR',    'JAI', false, NULL),
  ('Rakesh Bhatia',         'partner1@nextgen.in',        'PARTNER',      'DEL', false, 'Bhatia Career Point'),
  ('Sunita Meena',          'partner2@nextgen.in',        'PARTNER',      'JAI', false, 'Shiksha Mitra Associates')
) AS u(name, email, role, center, docs, org)
ON CONFLICT ("email") DO NOTHING;

COMMIT;

-- ── 150 demo leads with activities and follow-ups (only if no leads exist) ─
DO $$
DECLARE
  first_names text[] := ARRAY['Aarav','Vivaan','Aditya','Vihaan','Arjun','Sai','Reyansh','Krishna','Ishaan','Rohan','Ananya','Diya','Priya','Saanvi','Aadhya','Kavya','Isha','Neha','Pooja','Riya','Karan','Rahul','Simran','Tanvi','Manish','Deepak','Sneha','Nikhil','Meera','Yash'];
  last_names  text[] := ARRAY['Sharma','Verma','Gupta','Singh','Kumar','Agarwal','Jain','Yadav','Chauhan','Mehta','Malhotra','Bansal','Saxena','Mishra','Rathore','Choudhary','Kapoor','Joshi'];
  cities      text[] := ARRAY['Delhi','Noida','Ghaziabad','Gurugram','Faridabad','Jaipur','Ajmer','Lucknow','Meerut','Dehradun','Chandigarh','Bhopal'];
  states      text[] := ARRAY['Delhi','Uttar Pradesh','Uttar Pradesh','Haryana','Haryana','Rajasthan','Rajasthan','Uttar Pradesh','Uttar Pradesh','Uttarakhand','Chandigarh','Madhya Pradesh'];
  sources     text[] := ARRAY['META_ADS','META_ADS','FACEBOOK','INSTAGRAM','WEBSITE','WEBSITE','WHATSAPP','GOOGLE','GOOGLE','ORGANIC','STUDENT_REFERRAL','BUSINESS_PARTNER','CALLING','WALK_IN','OTHER'];
  modes       text[] := ARRAY['ONLINE','ONLINE','DISTANCE','REGULAR'];
  prios       text[] := ARRAY['HOT','WARM','WARM','COLD'];
  stage_keys  text[] := ARRAY['new','new','new','contacted','contacted','interested','counselling_done','follow_up','follow_up','application_started','documents_pending','application_submitted','admission_confirmed','admission_confirmed','not_interested','lost','invalid'];
  goals       text[] := ARRAY['Promotion in current job','Switch to analytics role','Government job eligibility','Start own business','Higher studies abroad','Salary hike','Career change into IT'];
  reasons     text[] := ARRAY['Not reachable','Joined another institute','Course not available','Not eligible','Budget constraints','Plans postponed','Other'];
  yr int := extract(year FROM now())::int;
  owner_id text;
  i int; ci int;
  v_center record; v_counselor text; v_partner text; v_creator text;
  v_stage record; v_course record; v_spec text; v_uni text; v_session text;
  v_name text; v_mobile text; v_email text; v_source text;
  v_created timestamp; v_follow timestamp; v_orig text; v_lead text;
  is_meta boolean;
  v_key text;
BEGIN
  IF EXISTS (SELECT 1 FROM "Lead") THEN
    RAISE NOTICE 'Leads already exist - skipping demo leads.';
    RETURN;
  END IF;
  SELECT "id" INTO owner_id FROM "User" WHERE "email" = 'owner@nextgen.in';
  PERFORM setseed(0.42);

  FOR i IN 1..150 LOOP
    SELECT "id","code" INTO v_center FROM "Center" ORDER BY random() LIMIT 1;
    v_counselor := NULL; v_partner := NULL;
    IF random() < 0.85 THEN
      SELECT "id" INTO v_counselor FROM "User" WHERE "role"='COUNSELOR' AND "centerId"=v_center."id" ORDER BY random() LIMIT 1;
    END IF;
    IF random() < 0.12 THEN
      SELECT "id" INTO v_partner FROM "User" WHERE "role"='PARTNER' AND "centerId"=v_center."id" LIMIT 1;
    END IF;
    v_source := CASE WHEN v_partner IS NOT NULL THEN 'BUSINESS_PARTNER' ELSE sources[1 + floor(random()*array_length(sources,1))::int] END;
    is_meta := v_source IN ('META_ADS','FACEBOOK','INSTAGRAM');

    v_name := first_names[1 + floor(random()*array_length(first_names,1))::int] || ' ' || last_names[1 + floor(random()*array_length(last_names,1))::int];
    v_orig := NULL;
    IF i > 10 AND i % 15 = 0 THEN
      -- demo duplicate: reuse an earlier student's mobile
      SELECT COALESCE("duplicateOfId","id"), "mobileNorm" INTO v_orig, v_mobile FROM "Lead" ORDER BY random() LIMIT 1;
    ELSE
      v_mobile := '9' || lpad((floor(random()*1e9))::bigint::text, 9, '0');
    END IF;
    ci := 1 + floor(random()*array_length(cities,1))::int;
    v_email := CASE WHEN random() < 0.8 THEN lower(replace(v_name,' ','.')) || i || '@example.com' ELSE NULL END;

    v_key := stage_keys[1 + floor(random()*array_length(stage_keys,1))::int];  -- pick first: random() inside WHERE runs per row
    SELECT "id","key","category" INTO v_stage FROM "LeadStage" WHERE "key" = v_key;
    SELECT "id","level" INTO v_course FROM "Course" ORDER BY random() LIMIT 1;
    SELECT "id" INTO v_spec FROM "Specialization" WHERE "courseId"=v_course."id" ORDER BY random() LIMIT 1;
    v_uni := NULL;
    IF random() < 0.7 THEN SELECT "id" INTO v_uni FROM "University" ORDER BY random() LIMIT 1; END IF;
    SELECT "id" INTO v_session FROM "AdmissionSession" ORDER BY random() LIMIT 1;

    v_created := (now() at time zone 'utc') - (floor(random()*90) || ' days')::interval - (floor(random()*86400) || ' seconds')::interval;
    v_follow := NULL;
    IF v_stage."category" = 'OPEN' AND v_counselor IS NOT NULL AND random() < 0.8 THEN
      v_follow := (now() at time zone 'utc') + ((floor(random()*10) - 3) || ' days')::interval + (floor(random()*8) || ' hours')::interval;
    END IF;
    v_creator := COALESCE(v_partner, v_counselor, owner_id);
    v_lead := gen_random_uuid()::text;

    INSERT INTO "Lead" ("id","leadCode","fullName","mobile","mobileNorm","whatsapp","whatsappNorm","email","emailNorm",
      "city","state","qualification","passingYear","courseId","specializationId","universityId","sessionId","studyMode",
      "source","campaignName","utmSource","utmMedium","utmCampaign","centerId","counselorId","partnerId","createdById",
      "stageId","priority","lastContactedAt","nextFollowUpAt","careerGoals","counsellingNotes","lostReason",
      "isDuplicate","duplicateOfId","consentSource","createdAt","updatedAt")
    VALUES (v_lead, 'NG-' || yr || '-' || lpad(i::text, 6, '0'), v_name,
      '+91 ' || substr(v_mobile,1,5) || ' ' || substr(v_mobile,6), v_mobile,
      '+91 ' || substr(v_mobile,1,5) || ' ' || substr(v_mobile,6), v_mobile,
      v_email, v_email,
      cities[ci], states[ci],
      CASE WHEN v_course."level" = 'PG' THEN 'Graduate' ELSE '12th' END,
      2015 + floor(random()*11)::int,
      v_course."id", v_spec, v_uni, v_session,
      modes[1 + floor(random()*array_length(modes,1))::int]::"StudyMode",
      v_source::"LeadSource",
      CASE WHEN is_meta THEN (ARRAY['MBA Oct Leadgen','Online Degrees Diwali','BCA Retargeting'])[1 + floor(random()*3)::int] END,
      CASE WHEN is_meta THEN 'facebook' WHEN v_source='GOOGLE' THEN 'google' END,
      CASE WHEN is_meta OR v_source='GOOGLE' THEN 'cpc' END,
      CASE WHEN is_meta THEN 'oct26_online_mba' WHEN v_source='GOOGLE' THEN 'search_brand' END,
      v_center."id", v_counselor, v_partner, v_creator,
      v_stage."id", prios[1 + floor(random()*array_length(prios,1))::int]::"Priority",
      CASE WHEN v_stage."key" = 'new' THEN NULL ELSE v_created + interval '1 day' END,
      v_follow,
      CASE WHEN random() < 0.6 THEN goals[1 + floor(random()*array_length(goals,1))::int] END,
      CASE WHEN v_stage."key" <> 'new' THEN 'Discussed course structure, eligibility and exam pattern. Student wants weekend classes.' END,
      CASE WHEN v_stage."category" = 'LOST' THEN reasons[1 + floor(random()*array_length(reasons,1))::int] END,
      v_orig IS NOT NULL, v_orig,
      CASE WHEN is_meta THEN 'Lead form consent' ELSE 'Verbal' END,
      v_created, v_created);

    INSERT INTO "Activity" ("id","leadId","userId","type","notes","internal","createdAt")
    VALUES (gen_random_uuid()::text, v_lead, v_creator, 'SYSTEM', 'Lead created', false, v_created);

    IF v_stage."key" <> 'new' AND v_counselor IS NOT NULL THEN
      INSERT INTO "Activity" ("id","leadId","userId","type","outcome","notes","createdAt")
      VALUES (gen_random_uuid()::text, v_lead, v_counselor, 'CALL', 'Connected', 'Initial counselling call done.', v_created + interval '1 day');
    END IF;

    IF v_follow IS NOT NULL THEN
      INSERT INTO "FollowUp" ("id","leadId","assignedToId","createdById","dueAt","type","notes")
      VALUES (gen_random_uuid()::text, v_lead, v_counselor, v_counselor, v_follow,
              (ARRAY['CALL','WHATSAPP','CALL'])[1 + floor(random()*3)::int]::"FollowUpType",
              'Share brochure and confirm eligibility');
    END IF;
  END LOOP;

  -- keep the Lead ID counter in sync so the app continues at NG-YYYY-000151
  INSERT INTO "Counter" ("key","value") VALUES ('lead-' || yr, 150)
  ON CONFLICT ("key") DO UPDATE SET "value" = GREATEST("Counter"."value", 150);

  RAISE NOTICE 'Seeded 150 demo leads.';
END $$;

-- Quick check
SELECT
  (SELECT count(*) FROM "Center")   AS centers,
  (SELECT count(*) FROM "User")     AS users,
  (SELECT count(*) FROM "Lead")     AS leads,
  (SELECT count(*) FROM "FollowUp") AS follow_ups;

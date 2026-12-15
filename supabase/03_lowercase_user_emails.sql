-- NextGen CRM: store every user's email in lowercase, so sign-in and duplicate checks ignore letter case.
-- Supabase → SQL Editor → New query → paste → Run. Safe to run more than once.
--
-- The app already lowercases emails typed into the login and user forms and matches them ignoring case.
-- This fixes accounts that were stored with capitals (for example added or edited directly in the database).
BEGIN;

-- 1. Lowercase emails that won't clash with another account
UPDATE "User" u
SET "email" = lower(trim(u."email")), "updatedAt" = now()
WHERE u."email" <> lower(trim(u."email"))
  AND NOT EXISTS (
    SELECT 1 FROM "User" o
    WHERE o."id" <> u."id" AND lower(trim(o."email")) = lower(trim(u."email"))
  );

COMMIT;

-- 2. Accounts that share an email apart from letter case (left unchanged; deactivate or rename one of each pair
--    under Administration → Users). An empty result means there are none.
SELECT lower(trim("email")) AS email, string_agg("email" || ' (' || "name" || ', ' || "role" || CASE WHEN "isActive" THEN '' ELSE ', inactive' END || ')', '; ') AS accounts
FROM "User"
GROUP BY lower(trim("email"))
HAVING count(*) > 1;

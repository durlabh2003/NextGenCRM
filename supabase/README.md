# Supabase setup

1. **Create a project** at supabase.com. Pick the Mumbai (ap-south-1) region and save the database password.
2. **SQL Editor → New query** → paste all of `01_schema.sql` → **Run**. This creates the tables and locks them against the public API.
3. **New query** → paste all of `02_seed.sql` → **Run**. This loads masters, 12 demo users (password `Admin@123`) and 150 demo leads.
4. **Connection string:** top bar **Connect** → **Session pooler** → copy the URI, and replace `[YOUR-PASSWORD]` with your DB password.
   If the password contains `@ # / ? %` or spaces, URL-encode them (`@` → `%40`, `#` → `%23`).
5. In the project folder, run `setup.bat` and paste the URI when asked. It skips table creation (already done) and keeps your data.
6. Run `start.bat`, then log in as `owner@nextgen.in` / `Admin@123`.

Notes
- The app connects straight to Postgres, so you don't need Supabase API keys. Row Level Security is enabled on every table with no policies, so the anon/public API can read nothing.
- To start over: run `drop schema public cascade; create schema public; grant all on schema public to postgres, anon, authenticated, service_role;` then repeat steps 2–3.
- Change demo passwords before real use.

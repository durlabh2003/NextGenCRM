# Supabase setup

No demo data: the scripts create only the tables, the system defaults (lead stages, admission stages, lost reasons) and **your Admin login**.

1. **Create a project** at supabase.com. Pick the Mumbai (ap-south-1) region and save the database password.
2. *(Only if you ran an older version of these scripts)* **SQL Editor → New query** → paste `00_reset.sql` → **Run**. This deletes all CRM tables and data.
3. **New query** → paste all of `01_schema.sql` → **Run**. This creates the tables (roles: Admin, Center, Counsellor) and locks them against the public API.
4. Open `02_seed.sql` and **edit the "YOUR ADMIN LOGIN" block** at the bottom (name, email, password). Then **New query** → paste it → **Run**.
5. **Connection string:** top bar **Connect** → **Session pooler** → copy the URI, and replace `[YOUR-PASSWORD]` with your DB password.
   If the password contains `@ # / ? %` or spaces, URL-encode them (`@` → `%40`, `#` → `%23`).
6. In the project folder, run `setup.bat`. Paste the URI when asked, and press Enter to skip the Admin questions (your Admin already exists). It skips table creation and keeps your data.
7. Run `start.bat` and log in with the Admin email and password from step 4.

Notes
- The app connects straight to Postgres, so you don't need Supabase API keys. Row Level Security is enabled on every table with no policies, so the anon/public API can read nothing.
- After logging in, follow the dashboard's **Get started** checklist: centers → Center/Counsellor logins → courses & universities → sessions → leads.

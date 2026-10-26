# NextGen Education Services — Lead & Admission CRM

Next.js 15 · React 19 · TypeScript · Prisma 6 · PostgreSQL / Supabase · Tailwind CSS 4

Full specification and roadmap: **[docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md)**

## User roles

| Role | Sees | Can manage |
|---|---|---|
| **Admin** | Everything, every center | Centers, all users, masters & stages, targets, audit log, lead transfer/delete |
| **Center** | Only its own center's leads | Its center's leads, counsellors, targets and audit log |
| **Counsellor** | Only leads assigned to them | Their leads, follow-ups and applications |

## Quick start (Windows)

Requirements: **Node.js 20+** and a **PostgreSQL** database. Supabase works; see [supabase/README.md](supabase/README.md).

1. Double-click **`setup.bat`** (or run `npm run setup` / `node scripts/setup.mjs`). It:
   - asks for your database URL and writes `.env` with a random `AUTH_SECRET`
   - asks for **your Admin email, name and password**
   - installs dependencies, creates the tables and adds the system defaults (stages, lost reasons) plus your Admin login
2. Double-click **`start.bat`**. It opens http://localhost:3000.
3. Log in with your Admin email. The dashboard's **Get started** checklist walks you through adding centers, Center/Counsellor logins, courses, universities and sessions.

**There is no demo data.** The database starts empty apart from the system defaults, which you can edit under Administration → Masters & stages.

### Upgrading a database that still has the old demo data / 4 roles

All existing data in that database is demo data, so wipe it and reinstall:

- **Supabase:** in the SQL Editor run `supabase/00_reset.sql`, then `01_schema.sql`, then `02_seed.sql` (edit your Admin login at the bottom first)
- **Any PostgreSQL from cmd:** put `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`, then run `npx prisma migrate reset` (answer **y**). It drops everything, recreates the tables and runs the seed.

## Useful scripts

| Command | Does |
|---|---|
| `npm run dev` | dev server |
| `npm run build && npm start` | production build |
| `npm run typecheck` | TypeScript check |
| `npm run db:seed` | add system defaults + first Admin (safe to re-run) |
| `npm run db:studio` | browse the DB in Prisma Studio |
| `npm run db:reset` | **wipe** the DB, re-create tables and re-seed |

## Project layout

```
prisma/schema.prisma        data model
prisma/migrations/0_init    SQL migration (same as supabase/01_schema.sql)
prisma/seed.ts              system defaults + first Admin (no demo data)
supabase/                   SQL scripts for the Supabase SQL Editor
scripts/setup.mjs           one-click setup used by setup.bat
src/lib/                    auth, rbac (roles), audit, validators, utils
src/server/                 domain services (leads, applications, admin, reports, import)
src/app/(app)/              authenticated pages
src/app/api/                CSV export routes
src/components/             UI components
```

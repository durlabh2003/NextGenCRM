# NextGen Education Services — Lead & Admission CRM

Next.js 15 · React 19 · TypeScript · Prisma 6 · PostgreSQL · Tailwind CSS 4

Full specification, roles matrix and roadmap: **[docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md)**

## Quick start (Windows / macOS / Linux)

Requirements: **Node.js 20+** and **PostgreSQL 15+** (install locally, use a free cloud DB such as Neon/Supabase, or run `docker compose up -d`).

```bash
# 1. install dependencies
npm install

# 2. configure environment
copy .env.example .env        # Windows   (macOS/Linux: cp .env.example .env)
#    then edit .env → DATABASE_URL and a long random AUTH_SECRET

# 3. create tables + demo data
npx prisma migrate dev --name init
npm run db:seed

# 4. run
npm run dev                   # http://localhost:3000
```

### Demo logins (password `Admin@123`, change via `SEED_PASSWORD`)

| Role | Email |
|---|---|
| Super Admin (owner) | owner@nextgen.in |
| Center Admin | admin.del@nextgen.in · admin.noi@nextgen.in · admin.jai@nextgen.in |
| Counselor | counselor1.del@nextgen.in · counselor2.del@nextgen.in · counselor1.noi@nextgen.in … |
| Business Partner | partner1@nextgen.in · partner2@nextgen.in |

Log in as different roles to see data isolation: a Delhi center admin never sees Noida leads, a counselor sees only their assigned leads, a partner sees only their referrals (without internal notes).

## What's built (Phase 1)

- Email/password auth (bcrypt + signed httpOnly JWT cookie, login rate-limit, instant deactivation)
- 4-role RBAC with server-side data scoping (`src/lib/rbac.ts`)
- Lead module: auto Lead ID, all spec fields, create/edit, partner referral form
- Search, 15+ filters, sorting, pagination (25/50/100), URL-bookmarkable views
- Bulk actions: assign / unassign counselor, transfer center, change stage / priority, delete, export selected
- Global duplicate detection (mobile / WhatsApp / email) without leaking other centers' data
- Lead detail: activity timeline, log call/WhatsApp/email/meeting, stage change with lost reason, follow-ups
- Follow-ups page (overdue / today / next 7 days, team view for admins)
- CSV import (header auto-mapping, per-row validation report) and CSV export (scope-limited, formula-injection safe)
- Role-aware dashboard: KPIs, stage & source breakdown, counselor performance
- Audit log on every login, create, update, stage change, bulk action, import and export

## Project layout

```
prisma/schema.prisma     data model (all phases)
prisma/seed.ts           demo data
src/lib/                 auth, rbac, audit, validators, utils
src/server/              domain services (leads, import)
src/app/(app)/           authenticated pages
src/app/api/             route handlers (CSV export)
src/components/          UI, layout and lead components
```

## Useful scripts

| Command | Does |
|---|---|
| `npm run dev` | dev server |
| `npm run build && npm start` | production build |
| `npm run typecheck` | TypeScript check |
| `npm run db:studio` | browse the DB in Prisma Studio |
| `npm run db:reset` | drop, re-migrate and re-seed |

## Next phases

2. Admin screens (centers, users, masters, stages, targets), applications & admissions, student documents, partner portal polish, audit viewer
3. Full reports, targets vs achievement, email/WhatsApp reminders, Meta / website lead webhooks, duplicate merge

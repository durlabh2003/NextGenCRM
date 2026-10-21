# NextGen Education Services — Lead & Admission CRM
## Master Specification (v2 — improved prompt)

> Act as a senior SaaS architect, full-stack developer, database architect and UI/UX designer.
> Build a complete, secure, responsive, production-grade CRM for **NextGen Education Services**, an Indian
> education consultancy that works with students, multiple education centers, admission counselors,
> business partners and universities. The CRM manages the full student journey: **lead → counselling →
> application → confirmed admission**.

### Hard exclusions
No payments, fees, commissions, partner payouts, financial transactions, receivables, payables, expenses
or profit calculations — anywhere (schema, UI, reports, exports).

---

## 1. Technical stack (fixed)

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript (strict)** | One codebase for UI + API; Server Components keep data access on the server |
| Mutations | **Server Actions** (forms) + **Route Handlers** (`/api/*`) for CSV export, webhooks, file download | No separate API server to maintain |
| Database | **PostgreSQL 15+** | Relational data, strong indexing, case-insensitive search |
| ORM | **Prisma 6** | Typed queries, migrations, seed |
| Auth | Email + password, **bcrypt** hashes, **JWT (jose, HS256)** in an `httpOnly`, `sameSite=lax`, `secure` cookie; 8 h expiry | Simple, no third-party dependency; user re-checked against DB on every request (deactivation is instant) |
| Validation | **Zod** on every server action / route handler | Never trust the client |
| UI | **Tailwind CSS v4**, hand-built components (`src/components/ui`) | Lightweight, consistent |
| CSV | **PapaParse** | Import / export |
| Files (Phase 2) | Local `uploads/` in dev, S3-compatible bucket (AWS S3 / Cloudflare R2) in prod | Student documents |
| Jobs (Phase 3) | Cron route + `node-cron` or Vercel Cron | Follow-up reminders, missed-follow-up marking |
| Messaging (Phase 3) | WhatsApp Cloud API, SMTP (Nodemailer) | Reminders and lead capture |
| Hosting | Vercel / any Node host + managed Postgres (Neon, Supabase, RDS) — or a VPS with Docker | |

Coding rules: strict TypeScript, no `any` in domain code, every DB read goes through the **scope helpers**
in `src/lib/rbac.ts`, every mutation writes an **audit log** entry, all dates stored in UTC and shown in
`Asia/Kolkata`.

---

## 2. Project structure

```
crm/
├─ docs/PROJECT_SPEC.md          ← this file
├─ prisma/
│  ├─ schema.prisma              ← full data model (all phases)
│  └─ seed.ts                    ← demo centers, users, masters, 120 leads
├─ public/
├─ src/
│  ├─ middleware.ts              ← redirects unauthenticated users to /login
│  ├─ app/
│  │  ├─ layout.tsx, globals.css
│  │  ├─ login/                  ← login page + action
│  │  ├─ (app)/                  ← authenticated shell (sidebar + topbar)
│  │  │  ├─ dashboard/
│  │  │  ├─ leads/               ← list, new, [id], [id]/edit, import
│  │  │  ├─ follow-ups/
│  │  │  ├─ applications/        ← Phase 2
│  │  │  ├─ reports/             ← Phase 3
│  │  │  └─ admin/               ← centers, users, masters, stages, audit (Phase 2)
│  │  └─ api/leads/export/route.ts
│  ├─ components/
│  │  ├─ ui/                     ← Button, Input, Select, Badge, Card…
│  │  ├─ layout/                 ← Sidebar, Topbar
│  │  └─ leads/                  ← LeadForm, LeadFilters, LeadTable, BulkBar…
│  ├─ lib/
│  │  ├─ db.ts                   ← Prisma singleton
│  │  ├─ auth.ts                 ← session create/verify, getCurrentUser
│  │  ├─ rbac.ts                 ← permissions + data-scope helpers
│  │  ├─ audit.ts                ← audit-log writer
│  │  ├─ constants.ts            ← labels for enums
│  │  ├─ validators.ts           ← Zod schemas
│  │  └─ utils.ts                ← phone normalisation, dates, codes
│  └─ server/                    ← domain services (leads, duplicates, followups)
├─ .env.example
└─ package.json
```

---

## 3. Roles, permissions & data isolation

| Capability | Super Admin | Center Admin | Counselor | Partner |
|---|---|---|---|---|
| Lead visibility | All | Own center | Assigned to self | Own referrals |
| Create lead | ✓ | ✓ (own center) | ✓ if `canCreateLeads` | ✓ (referral form) |
| Edit lead | ✓ | ✓ | ✓ (assigned) | ✗ |
| Assign / reassign counselor | ✓ any | ✓ within center | ✗ | ✗ |
| Transfer between centers | ✓ | ✗ | ✗ | ✗ |
| Change stage / priority | ✓ | ✓ | ✓ | ✗ |
| Follow-ups & activities | ✓ | ✓ | ✓ | view progress only |
| Internal notes | ✓ | ✓ | ✓ | **hidden** |
| Upload documents | ✓ | ✓ | if `canUploadDocuments` | ✗ |
| Bulk actions | ✓ | ✓ (center) | ✗ | ✗ |
| Import leads | ✓ | ✓ (into own center) | ✗ | ✗ |
| Export | ✓ | ✓ (center) | ✗ | own referrals |
| Delete (soft) / merge duplicates | ✓ | ✗ | ✗ | ✗ |
| Centers, users, masters, stages, targets | ✓ | manage own counselors | ✗ | ✗ |
| Audit log | ✓ | own center | ✗ | ✗ |

**Isolation rules (enforced server-side, never only in UI):**
1. Every lead query is built from `leadScope(user)`; detail pages call `getLeadForUser(id)` which returns 404 (not 403) if outside scope, so existence is not leaked.
2. Assignment targets are validated: counselor must be active **and** belong to the lead's center.
3. Duplicate checks run globally, but a non-Super-Admin only sees "possible duplicate exists in another record — flagged for admin review", never the other center's data.
4. Deactivated users are rejected on the next request (session is checked against DB).
5. Partners get a field-filtered view (no counselling notes, no internal activity notes, no counselor contact).

---

## 4. Lead management (Phase 1 — built)

**Fields:** auto Lead ID (`NG-YYYY-000001`), full name, mobile, WhatsApp, email, city, state, highest
qualification, passing year, preferred course / specialization / university, study mode (Online / Distance /
Regular), admission session, lead source, campaign name, UTM source / medium / campaign, center, counselor,
referral partner, created at, last contacted at, next follow-up at, priority (Hot / Warm / Cold), stage,
career goals, counselling notes, lost reason, duplicate flag (+ link to original).

**Lead sources:** Meta Ads, Facebook, Instagram, Website, WhatsApp, Google, Organic, Student Referral,
Business Partner, Calling, Walk-in, Other.

**Default lead stages (configurable table):** New → Contacted → Interested → Counselling Done →
Follow-up → Application Started → Documents Pending → Application Submitted → **Admission Confirmed** (won)
| Not Interested · Lost · Invalid / Junk (lost; reason required).

**List view:** keyword search (name, Lead ID, mobile, WhatsApp, email, city), sort on any column,
pagination (25/50/100), and filters for: **center, counselor, partner, stage, priority, source, study mode,
course, university, state, duplicate only, created-date range, follow-up status (overdue / today /
upcoming / none), unassigned only.** Filters live in the URL so views are bookmarkable.

**Bulk actions:** assign counselor, transfer center (Super Admin), change stage, change priority,
export selected, soft-delete (Super Admin).

**Detail view:** summary header, all fields, activity timeline, follow-ups (schedule / complete with
outcome), quick "log activity" (call, WhatsApp, email, meeting, note), stage change with lost-reason
enforcement, duplicate banner.

**Duplicate detection:** mobile and WhatsApp normalised to last 10 digits, email lower-cased; any match
across the whole business flags the new lead `isDuplicate` and links `duplicateOfId` to the oldest match.
Duplicate leads are still saved (no data loss) and listed under the "Duplicates" filter for review/merge.

**Import:** CSV with header mapping to the field names above; per-row validation, duplicate flagging,
summary of created / flagged / failed rows. **Export:** CSV of the current filtered view, scope-limited.

---

## 5. Follow-ups & tasks (Phase 1 — built)
Schedule follow-up (date-time, type, note) → appears on the counselor's **My Follow-ups** page grouped as
Overdue / Today / Upcoming. Completing records an outcome activity and optionally schedules the next one.
`lead.nextFollowUpAt` always mirrors the earliest pending follow-up. Center Admins see their center's
pending/overdue follow-ups per counselor.

## 6. Applications & admissions (Phase 2)
One lead can have several applications: university, course, specialization, session, mode, application
no., admission stage (configurable: Docs Collected → Form Filled → Submitted → Under Review → Offer /
Provisional → Enrollment Confirmed | Rejected | Withdrawn), enrollment no., key dates, remarks.
Confirming an application moves the lead to *Admission Confirmed*.

## 7. Student documents (Phase 2)
Typed uploads (10th / 12th marksheet, graduation, ID proof, photo, migration, other), size/type limits
(PDF/JPG/PNG ≤ 5 MB), verified flag, signed download URLs, scope-checked access.

## 8. Masters & configuration (Phase 2)
Centers, users (with role-specific flags), universities, courses, specializations, university-course
offerings, admission sessions, lead stages, admission stages, lost reasons, monthly targets
(leads, admissions) per counselor and center.

## 9. Partner portal (Phase 2)
Simplified referral form, "My Referrals" list with stage / application status / next follow-up date,
own referral report. No internal notes, no other partners' data.

## 10. Dashboards & reports (Phase 1 basic, Phase 3 full)
KPIs scoped to role: total leads, new today, hot leads, follow-ups due / overdue, applications, admissions,
conversion rate. Reports: center-wise and counselor-wise performance, source & campaign (UTM) performance,
stage funnel, lost-reason analysis, follow-up compliance, target vs achievement, partner referrals —
all filterable by date range and exportable to CSV.

## 11. Audit & activity logs
Every create / update / assign / transfer / stage change / import / export / login writes `AuditLog`
(actor, action, entity, before/after JSON, IP, user agent). Super Admin sees all; Center Admin sees own center.

## 12. Non-functional requirements
- **Security:** bcrypt (cost 10+), httpOnly cookies, CSRF-safe Server Actions, Zod validation, login
  rate-limit, no secrets in client bundles, role checks in every action, soft deletes.
- **Privacy:** India **DPDP Act 2023** — capture consent source, allow export/erase of a student's data on request.
- **Performance:** indexed columns for all filters, server-side pagination, < 1 s list loads at 100k leads.
- **Responsive:** usable on phone (counselors in the field) — tables collapse to cards.
- **Time zone:** store UTC, display IST.

## 13. Delivery phases
1. **Foundation + Leads** — scaffold, schema, auth, RBAC, lead module, follow-ups, import/export, basic dashboard. ✅
2. **Admin & Admissions** — centers/users/masters UI, applications, documents, partner portal, audit viewer.
3. **Insights & Automation** — full reports, targets, reminders (email/WhatsApp), Meta/Website lead webhooks, lead merge.

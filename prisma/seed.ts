/* Seed: system defaults + the first Admin login. No demo / mock data.
 *   - Lead stages, admission stages and lost reasons (required for the app to work; editable in Administration → Masters)
 *   - One ADMIN user from ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD in .env (only if no Admin exists yet)
 * Centers, users, courses, universities, sessions and leads are created by you in the app.
 * Run: npm run db:seed   (safe to re-run — nothing is duplicated or overwritten)
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

const LEAD_STAGES = [
  { key: "new", name: "New", order: 1, category: "OPEN", color: "sky", isDefault: true },
  { key: "contacted", name: "Contacted", order: 2, category: "OPEN", color: "indigo" },
  { key: "interested", name: "Interested", order: 3, category: "OPEN", color: "violet" },
  { key: "counselling_done", name: "Counselling Done", order: 4, category: "OPEN", color: "purple" },
  { key: "follow_up", name: "Follow-up", order: 5, category: "OPEN", color: "amber" },
  { key: "application_started", name: "Application Started", order: 6, category: "OPEN", color: "orange" },
  { key: "documents_pending", name: "Documents Pending", order: 7, category: "OPEN", color: "yellow" },
  { key: "application_submitted", name: "Application Submitted", order: 8, category: "OPEN", color: "teal" },
  { key: "admission_confirmed", name: "Admission Confirmed", order: 9, category: "WON", color: "emerald" },
  { key: "not_interested", name: "Not Interested", order: 10, category: "LOST", color: "rose" },
  { key: "lost", name: "Lost", order: 11, category: "LOST", color: "red" },
  { key: "invalid", name: "Invalid / Junk", order: 12, category: "LOST", color: "slate" },
] as const;

const ADMISSION_STAGES = [
  { key: "docs_collected", name: "Documents Collected", order: 1, category: "OPEN" },
  { key: "form_filled", name: "Form Filled", order: 2, category: "OPEN" },
  { key: "submitted", name: "Submitted to University", order: 3, category: "OPEN" },
  { key: "under_review", name: "Under Review", order: 4, category: "OPEN" },
  { key: "provisional", name: "Offer / Provisional Admission", order: 5, category: "OPEN" },
  { key: "enrolled", name: "Enrollment Confirmed", order: 6, category: "WON" },
  { key: "rejected", name: "Rejected", order: 7, category: "LOST" },
  { key: "withdrawn", name: "Withdrawn", order: 8, category: "LOST" },
] as const;

const LOST_REASONS = [
  "Not reachable",
  "Joined another institute",
  "Course not available",
  "Not eligible",
  "Budget constraints",
  "Plans postponed",
  "Wrong number / invalid",
  "Not interested in online/distance mode",
  "Other",
];

async function main() {
  // ── system defaults: created only when missing, never overwritten (you may have edited them)
  for (const s of LEAD_STAGES) {
    await db.leadStage.upsert({ where: { key: s.key }, update: {}, create: { ...s, isDefault: "isDefault" in s ? s.isDefault : false } });
  }
  for (const s of ADMISSION_STAGES) {
    await db.admissionStage.upsert({ where: { key: s.key }, update: {}, create: s });
  }
  for (const label of LOST_REASONS) await db.lostReason.upsert({ where: { label }, update: {}, create: { label } });
  console.log("✔ Lead stages, admission stages and lost reasons are in place");

  // ── first Admin
  const existing = await db.user.findFirst({ where: { role: "ADMIN" }, select: { email: true } });
  if (existing) {
    console.log(`✔ Admin already exists (${existing.email}) — no user created`);
    return;
  }
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const name = process.env.ADMIN_NAME?.trim() || "Admin";
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error("No Admin exists yet. Set ADMIN_EMAIL, ADMIN_PASSWORD (and optionally ADMIN_NAME) in .env, then run `npm run db:seed` again.");
  }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters with a letter and a number.");
  }
  await db.user.create({
    data: { name, email, passwordHash: await bcrypt.hash(password, 10), role: "ADMIN", canCreateLeads: true, canUploadDocuments: true },
  });
  console.log(`✔ Admin created: ${email}`);
  console.log("  Tip: remove ADMIN_PASSWORD from .env now that the account exists.");
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await db.$disconnect();
    process.exit(1);
  });

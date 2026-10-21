/* Seed: masters, stages, centers, demo users and ~150 demo leads.
 * Run: npm run db:seed      (safe to re-run — masters are upserted, demo leads only created once)
 */
import { PrismaClient, type LeadSource, type Priority, type StudyMode } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();
const PASSWORD = process.env.SEED_PASSWORD || "Admin@123";

// deterministic RNG so every developer gets the same demo data
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;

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

const CENTERS = [
  { code: "DEL", name: "NextGen Delhi (Laxmi Nagar)", city: "Delhi", state: "Delhi" },
  { code: "NOI", name: "NextGen Noida (Sector 18)", city: "Noida", state: "Uttar Pradesh" },
  { code: "JAI", name: "NextGen Jaipur (Malviya Nagar)", city: "Jaipur", state: "Rajasthan" },
];

const UNIVERSITIES = [
  ["Amity University Online", "Amity", "Noida", "Uttar Pradesh"],
  ["Manipal University Jaipur (Online)", "MUJ", "Jaipur", "Rajasthan"],
  ["Lovely Professional University (Online)", "LPU", "Phagwara", "Punjab"],
  ["NMIMS Centre for Distance and Online Education", "NMIMS", "Mumbai", "Maharashtra"],
  ["Chandigarh University Online", "CU", "Mohali", "Punjab"],
  ["Jain (Deemed-to-be University) Online", "JAIN", "Bengaluru", "Karnataka"],
  ["DY Patil University Online", "DYP", "Navi Mumbai", "Maharashtra"],
  ["Indira Gandhi National Open University", "IGNOU", "New Delhi", "Delhi"],
] as const;

const COURSES: { name: string; level: string; months: number; specs: string[] }[] = [
  { name: "MBA", level: "PG", months: 24, specs: ["Marketing", "Finance", "Human Resources", "Business Analytics", "IT Management", "Operations"] },
  { name: "BBA", level: "UG", months: 36, specs: ["General", "Marketing", "Finance"] },
  { name: "BCA", level: "UG", months: 36, specs: ["General", "Data Science", "Cloud Computing"] },
  { name: "MCA", level: "PG", months: 24, specs: ["General", "Data Science", "AI & ML", "Cyber Security"] },
  { name: "B.Com", level: "UG", months: 36, specs: ["General", "Accounting & Taxation"] },
  { name: "M.Com", level: "PG", months: 24, specs: ["General", "Finance"] },
  { name: "BA", level: "UG", months: 36, specs: ["General", "English", "Political Science"] },
  { name: "MA", level: "PG", months: 24, specs: ["English", "Psychology", "Economics"] },
];

const SESSIONS = [
  { name: "July 2026", start: "2026-07-01", end: "2026-10-31", active: true },
  { name: "January 2027", start: "2027-01-01", end: "2027-04-30", active: true },
  { name: "July 2027", start: "2027-07-01", end: "2027-10-31", active: true },
];

const FIRST = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Ananya", "Diya", "Priya", "Saanvi", "Aadhya", "Kavya", "Isha", "Neha", "Pooja", "Riya", "Karan", "Rahul", "Simran", "Tanvi", "Manish", "Deepak", "Sneha", "Nikhil", "Meera", "Yash"];
const LAST = ["Sharma", "Verma", "Gupta", "Singh", "Kumar", "Agarwal", "Jain", "Yadav", "Chauhan", "Mehta", "Malhotra", "Bansal", "Saxena", "Mishra", "Rathore", "Choudhary", "Kapoor", "Joshi"];
const CITIES = [
  ["Delhi", "Delhi"], ["Noida", "Uttar Pradesh"], ["Ghaziabad", "Uttar Pradesh"], ["Gurugram", "Haryana"],
  ["Faridabad", "Haryana"], ["Jaipur", "Rajasthan"], ["Ajmer", "Rajasthan"], ["Lucknow", "Uttar Pradesh"],
  ["Meerut", "Uttar Pradesh"], ["Dehradun", "Uttarakhand"], ["Chandigarh", "Chandigarh"], ["Bhopal", "Madhya Pradesh"],
] as const;
const SOURCES: LeadSource[] = ["META_ADS", "META_ADS", "FACEBOOK", "INSTAGRAM", "WEBSITE", "WEBSITE", "WHATSAPP", "GOOGLE", "GOOGLE", "ORGANIC", "STUDENT_REFERRAL", "BUSINESS_PARTNER", "CALLING", "WALK_IN", "OTHER"];
const MODES: StudyMode[] = ["ONLINE", "ONLINE", "DISTANCE", "REGULAR"];
const PRIOS: Priority[] = ["HOT", "WARM", "WARM", "COLD"];
const GOALS = ["Promotion in current job", "Switch to analytics role", "Government job eligibility", "Start own business", "Higher studies abroad", "Salary hike", "Career change into IT"];

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // ── stages & reasons
  for (const s of LEAD_STAGES) {
    await db.leadStage.upsert({ where: { key: s.key }, update: { name: s.name, order: s.order, category: s.category, color: s.color }, create: { ...s, isDefault: "isDefault" in s ? s.isDefault : false } });
  }
  for (const s of ADMISSION_STAGES) {
    await db.admissionStage.upsert({ where: { key: s.key }, update: { name: s.name, order: s.order, category: s.category }, create: s });
  }
  for (const label of LOST_REASONS) await db.lostReason.upsert({ where: { label }, update: {}, create: { label } });

  // ── masters
  const unis = [];
  for (const [name, shortName, city, state] of UNIVERSITIES) {
    unis.push(await db.university.upsert({ where: { name }, update: {}, create: { name, shortName, city, state } }));
  }
  const courses = [];
  for (const c of COURSES) {
    const course = await db.course.upsert({ where: { name: c.name }, update: {}, create: { name: c.name, level: c.level, durationMonths: c.months } });
    const specs = [];
    for (const s of c.specs) {
      specs.push(await db.specialization.upsert({ where: { courseId_name: { courseId: course.id, name: s } }, update: {}, create: { name: s, courseId: course.id } }));
    }
    courses.push({ ...course, specs });
    for (const u of unis) {
      await db.universityCourse.upsert({
        where: { universityId_courseId: { universityId: u.id, courseId: course.id } },
        update: {},
        create: { universityId: u.id, courseId: course.id, modes: u.shortName === "IGNOU" ? ["DISTANCE"] : ["ONLINE", "DISTANCE"] },
      });
    }
  }
  const sessions = [];
  for (const s of SESSIONS) {
    sessions.push(await db.admissionSession.upsert({ where: { name: s.name }, update: {}, create: { name: s.name, startDate: new Date(s.start), endDate: new Date(s.end), isActive: s.active } }));
  }

  // ── centers & users
  const centers = [];
  for (const c of CENTERS) centers.push(await db.center.upsert({ where: { code: c.code }, update: {}, create: c }));

  const upsertUser = (data: { name: string; email: string; role: "SUPER_ADMIN" | "CENTER_ADMIN" | "COUNSELOR" | "PARTNER"; centerId?: string; organizationName?: string; canCreateLeads?: boolean; canUploadDocuments?: boolean }) =>
    db.user.upsert({ where: { email: data.email }, update: {}, create: { ...data, passwordHash } });

  await upsertUser({ name: "Owner (Super Admin)", email: "owner@nextgen.in", role: "SUPER_ADMIN", canUploadDocuments: true });

  const counselorsByCenter: Record<string, { id: string; name: string }[]> = {};
  const counselorNames = [["Anjali Rawat", "Vikas Tomar"], ["Sonal Arora", "Pankaj Dubey"], ["Kritika Shekhawat", "Mohit Saini"]];
  for (const [i, c] of centers.entries()) {
    const code = c.code.toLowerCase();
    await upsertUser({ name: `${c.city} Center Admin`, email: `admin.${code}@nextgen.in`, role: "CENTER_ADMIN", centerId: c.id, canUploadDocuments: true });
    counselorsByCenter[c.id] = [];
    for (const [j, n] of counselorNames[i]!.entries()) {
      const u = await upsertUser({ name: n, email: `counselor${j + 1}.${code}@nextgen.in`, role: "COUNSELOR", centerId: c.id, canUploadDocuments: j === 0 });
      counselorsByCenter[c.id]!.push(u);
    }
  }
  const partners = [
    await upsertUser({ name: "Rakesh Bhatia", email: "partner1@nextgen.in", role: "PARTNER", centerId: centers[0]!.id, organizationName: "Bhatia Career Point" }),
    await upsertUser({ name: "Sunita Meena", email: "partner2@nextgen.in", role: "PARTNER", centerId: centers[2]!.id, organizationName: "Shiksha Mitra Associates" }),
  ];
  const owner = await db.user.findUniqueOrThrow({ where: { email: "owner@nextgen.in" } });

  // ── demo leads (once)
  if ((await db.lead.count()) > 0) {
    console.log("Leads already exist — skipping demo leads.");
    return;
  }
  const stages = await db.leadStage.findMany({ orderBy: { order: "asc" } });
  const stageWeights = ["new", "new", "new", "contacted", "contacted", "interested", "counselling_done", "follow_up", "follow_up", "application_started", "documents_pending", "application_submitted", "admission_confirmed", "admission_confirmed", "not_interested", "lost", "invalid"];
  const year = new Date().getFullYear();
  let counter = 0;
  const now = Date.now();
  const createdPhones: string[] = [];

  for (let i = 0; i < 150; i++) {
    const center = pick(centers);
    const counselors = counselorsByCenter[center.id]!;
    const fromPartner = rnd() < 0.12 ? partners.find((p) => p.centerId === center.id) : undefined;
    const source: LeadSource = fromPartner ? "BUSINESS_PARTNER" : pick(SOURCES);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    // every ~15th lead re-uses an earlier phone → duplicate demo
    const isDupDemo = i > 10 && i % 15 === 0;
    const mobileNorm = isDupDemo ? createdPhones[Math.floor(rnd() * createdPhones.length)]! : `9${String(Math.floor(rnd() * 1e9)).padStart(9, "0")}`;
    createdPhones.push(mobileNorm);
    const [city, state] = pick(CITIES);
    const course = pick(courses);
    const stage = stages.find((s) => s.key === pick(stageWeights))!;
    const createdAt = new Date(now - Math.floor(rnd() * 90) * 86_400_000 - Math.floor(rnd() * 86_400_000));
    const assigned = rnd() < 0.85 ? pick(counselors) : null;
    const open = stage.category === "OPEN";
    const followUpAt = open && assigned && rnd() < 0.8 ? new Date(now + (Math.floor(rnd() * 10) - 3) * 86_400_000 + Math.floor(rnd() * 8) * 3_600_000) : null;
    const original = isDupDemo ? await db.lead.findFirst({ where: { mobileNorm }, orderBy: { createdAt: "asc" }, select: { id: true } }) : null;
    const isMeta = ["META_ADS", "FACEBOOK", "INSTAGRAM"].includes(source);
    const email = rnd() < 0.8 ? `${name.toLowerCase().replace(/\s+/g, ".")}${i}@example.com` : null;
    counter++;

    const lead = await db.lead.create({
      data: {
        leadCode: `NG-${year}-${String(counter).padStart(6, "0")}`,
        fullName: name,
        mobile: `+91 ${mobileNorm.slice(0, 5)} ${mobileNorm.slice(5)}`,
        mobileNorm,
        whatsapp: `+91 ${mobileNorm.slice(0, 5)} ${mobileNorm.slice(5)}`,
        whatsappNorm: mobileNorm,
        email,
        emailNorm: email,
        city,
        state,
        qualification: course.level === "PG" ? "Graduate" : "12th",
        passingYear: 2015 + Math.floor(rnd() * 11),
        courseId: course.id,
        specializationId: pick(course.specs).id,
        universityId: rnd() < 0.7 ? pick(unis).id : null,
        sessionId: pick(sessions).id,
        studyMode: pick(MODES),
        source,
        campaignName: isMeta ? pick(["MBA Oct Leadgen", "Online Degrees Diwali", "BCA Retargeting"]) : null,
        utmSource: isMeta ? "facebook" : source === "GOOGLE" ? "google" : null,
        utmMedium: isMeta || source === "GOOGLE" ? "cpc" : null,
        utmCampaign: isMeta ? "oct26_online_mba" : source === "GOOGLE" ? "search_brand" : null,
        centerId: center.id,
        counselorId: assigned?.id ?? null,
        partnerId: fromPartner?.id ?? null,
        createdById: fromPartner?.id ?? assigned?.id ?? owner.id,
        stageId: stage.id,
        priority: pick(PRIOS),
        lastContactedAt: stage.key === "new" ? null : new Date(createdAt.getTime() + 86_400_000),
        nextFollowUpAt: followUpAt,
        careerGoals: rnd() < 0.6 ? pick(GOALS) : null,
        counsellingNotes: stage.key !== "new" ? "Discussed course structure, eligibility and exam pattern. Student wants weekend classes." : null,
        lostReason: stage.category === "LOST" ? pick(LOST_REASONS) : null,
        isDuplicate: !!original,
        duplicateOfId: original?.id ?? null,
        consentSource: isMeta ? "Lead form consent" : "Verbal",
        createdAt,
      },
    });

    await db.activity.create({ data: { leadId: lead.id, userId: lead.createdById, type: "SYSTEM", notes: "Lead created", internal: false, createdAt } });
    if (stage.key !== "new" && assigned) {
      await db.activity.create({
        data: { leadId: lead.id, userId: assigned.id, type: "CALL", outcome: "Connected", notes: "Initial counselling call done.", createdAt: new Date(createdAt.getTime() + 86_400_000) },
      });
    }
    if (followUpAt && assigned) {
      await db.followUp.create({
        data: { leadId: lead.id, assignedToId: assigned.id, createdById: assigned.id, dueAt: followUpAt, type: pick(["CALL", "WHATSAPP", "CALL"] as const), notes: "Share brochure and confirm eligibility" },
      });
    }
  }
  await db.counter.upsert({ where: { key: `lead-${year}` }, update: { value: counter }, create: { key: `lead-${year}`, value: counter } });
  console.log(`Seeded ${counter} demo leads.`);
}

main()
  .then(async () => {
    console.log(`\nDemo logins (password: ${PASSWORD})`);
    console.log("  Super Admin   owner@nextgen.in");
    console.log("  Center Admin  admin.del@nextgen.in | admin.noi@nextgen.in | admin.jai@nextgen.in");
    console.log("  Counselor     counselor1.del@nextgen.in (… counselor2.jai@nextgen.in)");
    console.log("  Partner       partner1@nextgen.in | partner2@nextgen.in");
    await db.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });

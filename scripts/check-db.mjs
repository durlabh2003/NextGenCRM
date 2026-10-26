// Prints the state of the database for setup.mjs:  OLD (4-role demo schema) | READY | EMPTY | ERROR:<message>
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
try {
  const [row] = await db.$queryRawUnsafe(`
    SELECT
      EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Role') AS has_role,
      EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
              WHERE t.typname = 'Role' AND e.enumlabel IN ('SUPER_ADMIN', 'PARTNER')) AS old_roles`);
  console.log(row.old_roles ? "OLD" : row.has_role ? "READY" : "EMPTY");
} catch (e) {
  console.log(`ERROR:${(e instanceof Error ? e.message : String(e)).split("\n").find((l) => l.trim()) ?? "unknown"}`);
} finally {
  await db.$disconnect();
}

import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { getLeadFormOptions } from "@/server/leads";
import { PageHeader } from "@/components/ui/card";
import { ImportForm } from "@/components/leads/import-form";

export const metadata = { title: "Import leads" };
// The form sends 100 rows per request; this is headroom for slow databases (60s is allowed on every Vercel plan)
export const maxDuration = 60;

export default async function ImportPage() {
  const user = await requireUser();
  if (!can(user, "lead.import")) notFound();
  const options = await getLeadFormOptions(user);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Import leads" subtitle="Upload a CSV (max 2,000 rows, 5 MB). Every row is validated and checked for duplicates." />
      <ImportForm isSuperAdmin={user.role === "ADMIN"} centers={options.centers} counselors={options.counselors} />
    </div>
  );
}

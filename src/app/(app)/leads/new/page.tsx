import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { getLeadFormOptions } from "@/server/leads";
import { PageHeader } from "@/components/ui/card";
import { LeadForm } from "@/components/leads/lead-form";
import { createLeadAction } from "../actions";

export const metadata = { title: "New lead" };

export default async function NewLeadPage() {
  const user = await requireUser();
  if (!can(user, "lead.create")) notFound();
  const options = await getLeadFormOptions(user);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="New lead"
        subtitle="Duplicates are detected automatically by mobile, WhatsApp and email."
      />
      <LeadForm
        mode="create"
        action={createLeadAction}
        options={options}
        cancelHref="/leads"
        fixedCenterId={user.role === "ADMIN" ? null : user.centerId}
        perms={{
          chooseCenter: can(user, "lead.chooseCenter"),
          assign: can(user, "lead.assign"),
        }}
      />
    </div>
  );
}

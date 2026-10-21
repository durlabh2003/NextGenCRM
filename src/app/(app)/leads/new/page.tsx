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
  const isPartner = user.role === "PARTNER";

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={isPartner ? "Refer a student" : "New lead"}
        subtitle={isPartner ? "Share the student's details — our counselors will take it from here." : "Duplicates are detected automatically by mobile, WhatsApp and email."}
      />
      <LeadForm
        mode="create"
        action={createLeadAction}
        options={options}
        cancelHref="/leads"
        fixedCenterId={user.role === "SUPER_ADMIN" ? null : user.centerId}
        perms={{
          isPartner,
          chooseCenter: can(user, "lead.chooseCenter"),
          assign: can(user, "lead.assign"),
          setPartner: can(user, "lead.assign"),
        }}
      />
    </div>
  );
}

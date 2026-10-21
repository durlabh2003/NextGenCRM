import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can, leadScope } from "@/lib/rbac";
import { db } from "@/lib/db";
import { getLeadFormOptions } from "@/server/leads";
import { PageHeader } from "@/components/ui/card";
import { LeadForm } from "@/components/leads/lead-form";
import { updateLeadAction } from "../../actions";

export const metadata = { title: "Edit lead" };

export default async function EditLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!can(user, "lead.update")) notFound();
  const lead = await db.lead.findFirst({ where: { AND: [{ id }, leadScope(user)] } });
  if (!lead) notFound();
  const options = await getLeadFormOptions(user);

  // a counselor/center admin always sees their own center; super admin needs the lead's center even if inactive
  if (!options.centers.some((c) => c.id === lead.centerId)) {
    const c = await db.center.findUnique({ where: { id: lead.centerId }, select: { id: true, name: true, code: true } });
    if (c) options.centers.push(c);
  }
  if (lead.partnerId && !options.partners.some((p) => p.id === lead.partnerId)) {
    const p = await db.user.findUnique({ where: { id: lead.partnerId }, select: { id: true, name: true, organizationName: true } });
    if (p) options.partners.push(p);
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit ${lead.fullName}`} subtitle={lead.leadCode} />
      <LeadForm
        mode="edit"
        action={updateLeadAction.bind(null, lead.id)}
        options={options}
        lead={lead}
        cancelHref={`/leads/${lead.id}`}
        fixedCenterId={lead.centerId}
        perms={{
          isPartner: false,
          chooseCenter: can(user, "lead.transfer"),
          assign: can(user, "lead.assign"),
          setPartner: can(user, "lead.assign"),
        }}
      />
    </div>
  );
}

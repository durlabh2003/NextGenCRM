import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { getLeadForUser } from "@/server/leads";
import { ACTIVITY_LABEL, FOLLOW_UP_TYPES, LEAD_SOURCES, STUDY_MODES, label } from "@/lib/constants";
import { formatDate, formatDateTime, cn } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui/card";
import { AdmissionStageBadge, Badge, DuplicateBadge, PriorityBadge, StageBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { ActivityForm, CompleteFollowUpForm, FollowUpForm, StageForm } from "@/components/leads/lead-actions";
import { NewApplicationForm, UpdateApplicationForm } from "@/components/applications/application-forms";
import { applicationInclude, getApplicationOptions } from "@/server/applications";
import { cancelFollowUpAction } from "../actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `Lead ${id.slice(-6)}` };
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-5 gap-2 py-1.5 text-sm">
      <dt className="col-span-2 text-slate-500">{k}</dt>
      <dd className="col-span-3 break-words text-slate-900">{v || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; updated?: string; dup?: string }>;
}) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const lead = await getLeadForUser(user, id);
  if (!lead) notFound();

  const isPartner = user.role === "PARTNER";
  const canEdit = can(user, "lead.update");
  const internal = can(user, "lead.viewInternal");
  const isOpen = lead.stage.category === "OPEN";

  const [stages, lostReasons] = canEdit
    ? await Promise.all([
        db.leadStage.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, name: true, category: true } }),
        db.lostReason.findMany({ where: { isActive: true }, select: { label: true }, orderBy: { label: "asc" } }),
      ])
    : [[], []];

  const canApply = can(user, "application.manage");
  const [applications, appOptions] = await Promise.all([
    db.application.findMany({ where: { leadId: lead.id }, include: applicationInclude, orderBy: { createdAt: "desc" } }),
    canApply ? getApplicationOptions() : Promise.resolve(null),
  ]);

  const activities = internal ? lead.activities : lead.activities.filter((a) => !a.internal);
  const pendingFollowUps = lead.followUps.filter((f) => f.status === "PENDING");
  const pastFollowUps = lead.followUps.filter((f) => f.status !== "PENDING").slice(0, 10);
  const wa = (lead.whatsappNorm ?? lead.mobileNorm).replace(/\D/g, "");

  // Duplicate banner: only link to the original if this user may see it
  let dupLink: { id: string; leadCode: string } | null = null;
  if (lead.isDuplicate && lead.duplicateOf && internal) {
    const visible = await getLeadForUser(user, lead.duplicateOf.id);
    dupLink = visible ? { id: visible.id, leadCode: visible.leadCode } : null;
  }

  return (
    <div className="space-y-5">
      {sp.created && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {isPartner ? "Referral submitted. Thank you!" : `Lead ${lead.leadCode} created.`}
        </div>
      )}
      {sp.updated && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Changes saved.</div>}
      {lead.isDuplicate && !isPartner && (
        <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50 px-4 py-3 text-sm text-fuchsia-800">
          <strong>Possible duplicate.</strong>{" "}
          {dupLink ? (
            <>
              Same mobile / WhatsApp / email as{" "}
              <Link href={`/leads/${dupLink.id}`} className="font-medium underline">
                {dupLink.leadCode}
              </Link>
              .
            </>
          ) : (
            "A matching record exists elsewhere in the business. It has been flagged for Super Admin review."
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{lead.fullName}</h1>
            <StageBadge name={lead.stage.name} color={lead.stage.color} />
            {!isPartner && <PriorityBadge priority={lead.priority} />}
            {lead.isDuplicate && !isPartner && <DuplicateBadge />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            <span className="font-mono">{lead.leadCode}</span> · Created {formatDateTime(lead.createdAt)}
            {!isPartner && lead.createdBy && <> by {lead.createdBy.name}</>}
          </p>
        </div>
        {!isPartner && (
          <div className="flex flex-wrap gap-2">
            <a href={`tel:${lead.mobile.replace(/[^\d+]/g, "")}`} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Call
            </a>
            <a href={`https://wa.me/91${wa.slice(-10)}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
              WhatsApp
            </a>
            {lead.email && (
              <a href={`mailto:${lead.email}`} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Email
              </a>
            )}
            {canEdit && <LinkButton href={`/leads/${lead.id}/edit`}>Edit</LinkButton>}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: details + timeline */}
        <div className="space-y-5 lg:col-span-2">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Card>
              <CardHeader title="Student" />
              <dl className="px-4 py-2">
                {!isPartner && <Row k="Mobile" v={lead.mobile} />}
                {!isPartner && <Row k="WhatsApp" v={lead.whatsapp} />}
                {!isPartner && <Row k="Email" v={lead.email} />}
                <Row k="Location" v={[lead.city, lead.state].filter(Boolean).join(", ")} />
                <Row k="Qualification" v={[lead.qualification, lead.passingYear].filter(Boolean).join(" · ")} />
                <Row k="Career goals" v={lead.careerGoals} />
              </dl>
            </Card>
            <Card>
              <CardHeader title="Course preference" />
              <dl className="px-4 py-2">
                <Row k="Course" v={lead.course?.name} />
                <Row k="Specialization" v={lead.specialization?.name} />
                <Row k="University" v={lead.university?.name} />
                <Row k="Study mode" v={lead.studyMode ? label(STUDY_MODES, lead.studyMode) : null} />
                <Row k="Session" v={lead.session?.name} />
              </dl>
            </Card>
          </div>

          {internal && lead.counsellingNotes && (
            <Card>
              <CardHeader title="Counselling notes" />
              <p className="whitespace-pre-wrap px-4 py-3 text-sm text-slate-700">{lead.counsellingNotes}</p>
            </Card>
          )}

          <Card id="applications" className="scroll-mt-20">
            <CardHeader title="Applications" subtitle={applications.length ? `${applications.length} university application${applications.length === 1 ? "" : "s"}` : "None yet"} />
            <ul className="divide-y divide-slate-100">
              {applications.map((a) => (
                <li key={a.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {a.university.name} — {a.course.name}
                        {a.specialization && ` (${a.specialization.name})`}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[a.session?.name, a.studyMode ? label(STUDY_MODES, a.studyMode) : null, a.applicationNo && `App no. ${a.applicationNo}`, a.enrollmentNo && `Enrollment ${a.enrollmentNo}`]
                          .filter(Boolean)
                          .join(" · ") || "No details yet"}
                      </p>
                      {!isPartner && a.remarks && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{a.remarks}</p>}
                    </div>
                    <AdmissionStageBadge name={a.stage.name} category={a.stage.category} />
                  </div>
                  {canApply && appOptions && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-brand-700">Update</summary>
                      <div className="mt-2 rounded-lg bg-slate-50 p-3">
                        <UpdateApplicationForm
                          stages={appOptions.stages}
                          app={{
                            id: a.id,
                            stageId: a.stageId,
                            applicationNo: a.applicationNo,
                            enrollmentNo: a.enrollmentNo,
                            remarks: a.remarks,
                            submittedAt: a.submittedAt ? new Date(a.submittedAt.getTime() + 330 * 60_000).toISOString().slice(0, 10) : null,
                          }}
                        />
                      </div>
                    </details>
                  )}
                </li>
              ))}
              {applications.length === 0 && <li className="px-4 py-4 text-center text-sm text-slate-500">No applications yet.</li>}
            </ul>
            {canApply && appOptions && (
              <details className="border-t border-slate-100 px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Add application</summary>
                <div className="mt-3">
                  <NewApplicationForm
                    leadId={lead.id}
                    options={appOptions}
                    defaults={{ universityId: lead.universityId, courseId: lead.courseId, specializationId: lead.specializationId, sessionId: lead.sessionId, studyMode: lead.studyMode }}
                  />
                </div>
              </details>
            )}
          </Card>

          <Card>
            <CardHeader title="Activity timeline" subtitle={isPartner ? "Progress updates shared with you" : `${activities.length} entries`} />
            {canEdit && (
              <div className="border-b border-slate-100 p-4">
                <ActivityForm leadId={lead.id} partnerLinked={!!lead.partnerId} />
              </div>
            )}
            <ol className="divide-y divide-slate-100">
              {activities.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No activity yet.</li>}
              {activities.map((a) => (
                <li key={a.id} className="flex gap-3 px-4 py-3">
                  <div className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.type === "STATUS_CHANGE" ? "bg-violet-500" : a.type === "SYSTEM" ? "bg-slate-300" : "bg-brand-500")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-medium text-slate-900">{ACTIVITY_LABEL[a.type]}</span>
                      {a.outcome && <Badge className="bg-slate-50 text-slate-700 ring-slate-200">{a.outcome}</Badge>}
                      <span className="text-xs text-slate-500">
                        {formatDateTime(a.createdAt)}
                        {!isPartner && a.user && ` · ${a.user.name}`}
                      </span>
                    </div>
                    {a.notes && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600">{a.notes}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* Right: stage, follow-ups, assignment */}
        <div className="space-y-5">
          {canEdit && (
            <Card>
              <CardHeader title="Stage" />
              <div className="p-4">
                <StageForm leadId={lead.id} currentStageId={lead.stageId} stages={stages} lostReasons={lostReasons} />
                {lead.lostReason && <p className="mt-2 text-xs text-slate-500">Lost reason: {lead.lostReason}</p>}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Follow-ups" subtitle={lead.nextFollowUpAt ? `Next: ${formatDateTime(lead.nextFollowUpAt)}` : "None scheduled"} />
            {can(user, "followup.manage") && isOpen && (
              <div className="border-b border-slate-100 p-4">
                <FollowUpForm leadId={lead.id} />
              </div>
            )}
            {!isPartner && (
              <ul className="divide-y divide-slate-100">
                {pendingFollowUps.map((f) => {
                  const overdue = new Date(f.dueAt).getTime() < Date.now();
                  return (
                    <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
                      <div>
                        <p className={cn("text-sm font-medium", overdue ? "text-red-600" : "text-slate-900")}>
                          {formatDateTime(f.dueAt)} {overdue && <span className="text-xs">(overdue)</span>}
                        </p>
                        <p className="text-xs text-slate-500">
                          {label(FOLLOW_UP_TYPES, f.type)} · {f.assignedTo.name}
                          {f.notes && ` · ${f.notes}`}
                        </p>
                      </div>
                      {can(user, "followup.manage") && (
                        <div className="flex items-center gap-3">
                          <CompleteFollowUpForm followUpId={f.id} />
                          <form action={cancelFollowUpAction}>
                            <input type="hidden" name="followUpId" value={f.id} />
                            <button className="text-xs text-slate-400 hover:text-red-600">Cancel</button>
                          </form>
                        </div>
                      )}
                    </li>
                  );
                })}
                {pastFollowUps.map((f) => (
                  <li key={f.id} className="px-4 py-2.5">
                    <p className="text-xs text-slate-500">
                      <span className={f.status === "DONE" ? "text-emerald-700" : "text-slate-400 line-through"}>{formatDateTime(f.dueAt)}</span> ·{" "}
                      {label(FOLLOW_UP_TYPES, f.type)} · {f.status === "DONE" ? "Done" : "Cancelled"}
                    </p>
                    {f.outcome && <p className="text-xs text-slate-600">{f.outcome}</p>}
                  </li>
                ))}
                {lead.followUps.length === 0 && <li className="px-4 py-4 text-center text-xs text-slate-500">No follow-ups yet.</li>}
              </ul>
            )}
          </Card>

          {!isPartner && (
            <Card>
              <CardHeader title="Assignment & source" />
              <dl className="px-4 py-2">
                <Row k="Center" v={lead.center.name} />
                <Row k="Counselor" v={lead.counselor?.name ?? <span className="text-amber-700">Unassigned</span>} />
                <Row k="Partner" v={lead.partner ? (lead.partner.organizationName ?? lead.partner.name) : null} />
                <Row k="Source" v={label(LEAD_SOURCES, lead.source)} />
                <Row k="Campaign" v={lead.campaignName} />
                <Row k="UTM" v={[lead.utmSource, lead.utmMedium, lead.utmCampaign].filter(Boolean).join(" / ")} />
                <Row k="Consent" v={lead.consentSource} />
                <Row k="Last contacted" v={formatDateTime(lead.lastContactedAt)} />
                <Row k="Updated" v={formatDate(lead.updatedAt)} />
              </dl>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

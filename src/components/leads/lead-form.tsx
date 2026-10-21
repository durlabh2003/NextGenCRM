"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import type { Lead } from "@prisma/client";
import type { ActionState } from "@/lib/validators";
import type { LeadFormOptions } from "@/server/leads";
import { INDIAN_STATES, LEAD_SOURCES, PRIORITIES, QUALIFICATIONS, STUDY_MODES } from "@/lib/constants";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { toDateTimeLocalIST } from "@/lib/utils";

type Props = {
  mode: "create" | "edit";
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  options: LeadFormOptions;
  lead?: Lead;
  cancelHref: string;
  perms: {
    isPartner: boolean;
    chooseCenter: boolean;
    assign: boolean;
    setPartner: boolean;
  };
  fixedCenterId?: string | null;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-900">{title}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

export function LeadForm({ mode, action, options, lead, cancelHref, perms, fixedCenterId }: Props) {
  const [state, formAction, pending] = useActionState(action, { ok: false } as ActionState);
  const fe = state.fieldErrors ?? {};

  const [courseId, setCourseId] = useState(lead?.courseId ?? "");
  const [centerId, setCenterId] = useState(lead?.centerId ?? fixedCenterId ?? (options.centers.length === 1 ? options.centers[0]!.id : ""));
  const [stageId, setStageId] = useState(lead?.stageId ?? "");

  const specs = useMemo(() => options.courses.find((c) => c.id === courseId)?.specializations ?? [], [courseId, options.courses]);
  const counselors = useMemo(() => options.counselors.filter((c) => !centerId || c.centerId === centerId), [centerId, options.counselors]);
  const stage = options.stages.find((s) => s.id === stageId);
  const isLostStage = stage?.category === "LOST";

  return (
    <form
      // onSubmit (instead of action=) so React does not reset the fields when the server returns validation errors
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="space-y-5"
    >
      {state.error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</div>}

      <Section title="Student details">
        <TextField label="Full name" name="fullName" required defaultValue={lead?.fullName} errors={fe.fullName} autoComplete="off" />
        <TextField label="Mobile number" name="mobile" required inputMode="tel" placeholder="+91 98765 43210" defaultValue={lead?.mobile} errors={fe.mobile} />
        <TextField label="WhatsApp number" name="whatsapp" inputMode="tel" placeholder="Same as mobile if empty" defaultValue={lead?.whatsapp ?? ""} errors={fe.whatsapp} />
        <TextField label="Email" name="email" type="email" defaultValue={lead?.email ?? ""} errors={fe.email} />
        <TextField label="City" name="city" defaultValue={lead?.city ?? ""} errors={fe.city} />
        <SelectField label="State" name="state" options={INDIAN_STATES.map((s) => ({ value: s, label: s }))} defaultValue={lead?.state ?? ""} errors={fe.state} />
        <SelectField label="Highest qualification" name="qualification" options={QUALIFICATIONS.map((q) => ({ value: q, label: q }))} defaultValue={lead?.qualification ?? ""} errors={fe.qualification} />
        <TextField label="Passing year" name="passingYear" type="number" min={1970} max={new Date().getFullYear() + 2} defaultValue={lead?.passingYear ?? ""} errors={fe.passingYear} />
      </Section>

      <Section title="Course preference">
        <SelectField
          label="Preferred course"
          name="courseId"
          options={options.courses.map((c) => ({ value: c.id, label: c.name }))}
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          errors={fe.courseId}
        />
        <SelectField
          key={courseId}
          label="Specialization"
          name="specializationId"
          options={specs.map((s) => ({ value: s.id, label: s.name }))}
          defaultValue={lead?.courseId === courseId ? (lead?.specializationId ?? "") : ""}
          disabled={!courseId}
          placeholder={courseId ? "Select…" : "Pick a course first"}
          errors={fe.specializationId}
        />
        <SelectField label="Preferred university" name="universityId" options={options.universities.map((u) => ({ value: u.id, label: u.name }))} defaultValue={lead?.universityId ?? ""} errors={fe.universityId} />
        <SelectField label="Study mode" name="studyMode" options={STUDY_MODES} defaultValue={lead?.studyMode ?? ""} errors={fe.studyMode} />
        {!perms.isPartner && (
          <SelectField label="Admission session" name="sessionId" options={options.sessions.map((s) => ({ value: s.id, label: s.name }))} defaultValue={lead?.sessionId ?? ""} errors={fe.sessionId} />
        )}
        <TextAreaField className="sm:col-span-2 lg:col-span-3" label="Career goals" name="careerGoals" defaultValue={lead?.careerGoals ?? ""} errors={fe.careerGoals} />
      </Section>

      {!perms.isPartner && (
        <Section title="Source & campaign">
          <SelectField label="Lead source" name="source" options={LEAD_SOURCES} placeholder={false} defaultValue={lead?.source ?? "OTHER"} errors={fe.source} />
          <TextField label="Campaign name" name="campaignName" defaultValue={lead?.campaignName ?? ""} errors={fe.campaignName} />
          <TextField label="Consent source" name="consentSource" placeholder="e.g. Lead form consent, Verbal" defaultValue={lead?.consentSource ?? ""} errors={fe.consentSource} />
          <TextField label="UTM source" name="utmSource" defaultValue={lead?.utmSource ?? ""} errors={fe.utmSource} />
          <TextField label="UTM medium" name="utmMedium" defaultValue={lead?.utmMedium ?? ""} errors={fe.utmMedium} />
          <TextField label="UTM campaign" name="utmCampaign" defaultValue={lead?.utmCampaign ?? ""} errors={fe.utmCampaign} />
        </Section>
      )}

      {!perms.isPartner && (
        <Section title="Assignment & status">
          {perms.chooseCenter ? (
            <SelectField
              label="Center"
              name="centerId"
              required
              options={options.centers.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))}
              value={centerId}
              onChange={(e) => setCenterId(e.target.value)}
              errors={fe.centerId}
            />
          ) : (
            <TextField label="Center" name="_center" disabled defaultValue={options.centers.find((c) => c.id === centerId)?.name ?? "—"} />
          )}
          {perms.assign ? (
            <SelectField
              key={centerId}
              label="Counselor"
              name="counselorId"
              options={counselors.map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Unassigned"
              defaultValue={lead?.centerId === centerId ? (lead?.counselorId ?? "") : ""}
              errors={fe.counselorId}
            />
          ) : (
            <TextField label="Counselor" name="_counselor" disabled defaultValue={mode === "create" ? "You" : (options.counselors.find((c) => c.id === lead?.counselorId)?.name ?? "—")} />
          )}
          {perms.setPartner && (
            <SelectField
              label="Referral partner"
              name="partnerId"
              options={options.partners.map((p) => ({ value: p.id, label: p.organizationName ? `${p.name} — ${p.organizationName}` : p.name }))}
              placeholder="None"
              defaultValue={lead?.partnerId ?? ""}
              errors={fe.partnerId}
            />
          )}
          <SelectField
            label="Stage"
            name="stageId"
            options={options.stages.map((s) => ({ value: s.id, label: s.name }))}
            placeholder={mode === "create" ? "New (default)" : false}
            value={stageId}
            onChange={(e) => setStageId(e.target.value)}
            errors={fe.stageId}
          />
          <SelectField label="Priority" name="priority" options={PRIORITIES} placeholder={false} defaultValue={lead?.priority ?? "WARM"} errors={fe.priority} />
          {mode === "create" && (
            <TextField label="First follow-up (IST)" name="nextFollowUpAt" type="datetime-local" defaultValue={toDateTimeLocalIST(null)} errors={fe.nextFollowUpAt} />
          )}
          {isLostStage && (
            <SelectField
              label="Lost reason"
              name="lostReason"
              required
              options={options.lostReasons.map((r) => ({ value: r.label, label: r.label }))}
              defaultValue={lead?.lostReason ?? ""}
              errors={fe.lostReason}
            />
          )}
          <TextAreaField className="sm:col-span-2 lg:col-span-3" label="Counselling notes" name="counsellingNotes" rows={4} defaultValue={lead?.counsellingNotes ?? ""} errors={fe.counsellingNotes} />
        </Section>
      )}

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <LinkButton href={cancelHref} variant="secondary">
          Cancel
        </LinkButton>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : mode === "create" ? (perms.isPartner ? "Submit referral" : "Create lead") : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { createApplicationAction, updateApplicationAction } from "@/app/(app)/applications/actions";
import { ActionForm } from "@/components/ui/action-form";
import { STUDY_MODES } from "@/lib/constants";

type Opt = { id: string; name: string };
export type ApplicationFormOptions = {
  universities: Opt[];
  courses: (Opt & { specializations: Opt[] })[];
  sessions: Opt[];
  stages: { id: string; name: string }[];
};

function Select({ name, label, options, required, defaultValue, placeholder = "Select…", onChange }: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  onChange?: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      <select name={name} required={required} defaultValue={defaultValue ?? ""} onChange={(e) => onChange?.(e.target.value)} className="field">
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const toOpts = (list: Opt[]) => list.map((o) => ({ value: o.id, label: o.name }));

export function NewApplicationForm({
  leadId,
  options,
  defaults,
}: {
  leadId: string;
  options: ApplicationFormOptions;
  defaults: { universityId?: string | null; courseId?: string | null; specializationId?: string | null; sessionId?: string | null; studyMode?: string | null };
}) {
  const [courseId, setCourseId] = useState(defaults.courseId ?? "");
  const specs = options.courses.find((c) => c.id === courseId)?.specializations ?? [];
  return (
    <ActionForm action={createApplicationAction} submitLabel="Add application" resetOnSuccess>
      <input type="hidden" name="leadId" value={leadId} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select name="universityId" label="University" required options={toOpts(options.universities)} defaultValue={defaults.universityId ?? ""} />
        <Select name="courseId" label="Course" required options={toOpts(options.courses)} defaultValue={courseId} onChange={setCourseId} />
        <Select key={courseId} name="specializationId" label="Specialization" options={toOpts(specs)} defaultValue={specs.some((s) => s.id === defaults.specializationId) ? (defaults.specializationId ?? "") : ""} />
        <Select name="sessionId" label="Session" options={toOpts(options.sessions)} defaultValue={defaults.sessionId ?? ""} />
        <Select name="studyMode" label="Study mode" options={STUDY_MODES} defaultValue={defaults.studyMode ?? ""} />
        <Select name="stageId" label="Stage" options={toOpts(options.stages)} placeholder="First stage" />
      </div>
      <label className="block">
        <span className="label">Application no.</span>
        <input name="applicationNo" className="field" maxLength={60} />
      </label>
      <label className="block">
        <span className="label">Remarks</span>
        <textarea name="remarks" rows={2} className="field" maxLength={2000} />
      </label>
    </ActionForm>
  );
}

export function UpdateApplicationForm({
  app,
  stages,
}: {
  app: { id: string; stageId: string; applicationNo: string | null; enrollmentNo: string | null; submittedAt: string | null; remarks: string | null };
  stages: { id: string; name: string }[];
}) {
  return (
    <ActionForm action={updateApplicationAction} submitLabel="Update">
      <input type="hidden" name="id" value={app.id} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select name="stageId" label="Stage" required options={toOpts(stages)} defaultValue={app.stageId} />
        <label className="block">
          <span className="label">Submitted on</span>
          <input type="date" name="submittedAt" defaultValue={app.submittedAt ?? ""} className="field" />
        </label>
        <label className="block">
          <span className="label">Application no.</span>
          <input name="applicationNo" defaultValue={app.applicationNo ?? ""} className="field" maxLength={60} />
        </label>
        <label className="block">
          <span className="label">Enrollment no.</span>
          <input name="enrollmentNo" defaultValue={app.enrollmentNo ?? ""} className="field" maxLength={60} />
        </label>
      </div>
      <label className="block">
        <span className="label">Remarks</span>
        <textarea name="remarks" rows={2} defaultValue={app.remarks ?? ""} className="field" maxLength={2000} />
      </label>
    </ActionForm>
  );
}

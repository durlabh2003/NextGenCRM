"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { changeStageAction, completeFollowUpAction, logActivityAction, scheduleFollowUpAction } from "@/app/(app)/leads/actions";
import { FOLLOW_UP_TYPES, LOGGABLE_ACTIVITIES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/validators";

const init: ActionState = { ok: false };

function Status({ state }: { state: ActionState }) {
  if (state.error) return <p className="text-xs text-red-600">{state.error}</p>;
  if (state.ok && state.message) return <p className="text-xs text-emerald-700">{state.message}</p>;
  return null;
}

/** Resets the form after a successful submit. */
function useResetOnSuccess(state: ActionState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function StageForm({
  leadId,
  currentStageId,
  stages,
  lostReasons,
}: {
  leadId: string;
  currentStageId: string;
  stages: { id: string; name: string; category: string }[];
  lostReasons: { label: string }[];
}) {
  const [state, action, pending] = useActionState(changeStageAction, init);
  const [stageId, setStageId] = useState(currentStageId);
  const isLost = stages.find((s) => s.id === stageId)?.category === "LOST";
  useEffect(() => setStageId(currentStageId), [currentStageId]);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <select name="stageId" value={stageId} onChange={(e) => setStageId(e.target.value)} className="field">
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {isLost && (
        <select name="lostReason" required className="field" defaultValue="">
          <option value="">Lost reason…</option>
          {lostReasons.map((r) => (
            <option key={r.label} value={r.label}>
              {r.label}
            </option>
          ))}
        </select>
      )}
      {stageId !== currentStageId && <input name="note" placeholder="Note (optional)" className="field" />}
      <div className="flex items-center justify-between gap-2">
        <Status state={state} />
        <Button type="submit" size="sm" disabled={pending || stageId === currentStageId} className="ml-auto">
          {pending ? "Saving…" : "Update stage"}
        </Button>
      </div>
    </form>
  );
}

export function ActivityForm({ leadId, partnerLinked }: { leadId: string; partnerLinked: boolean }) {
  const [state, action, pending] = useActionState(logActivityAction, init);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <div className="grid grid-cols-2 gap-2">
        <select name="type" className="field" defaultValue="CALL">
          {LOGGABLE_ACTIVITIES.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        <select name="outcome" className="field" defaultValue="">
          <option value="">Outcome…</option>
          <option>Connected</option>
          <option>Not answered</option>
          <option>Busy / call back</option>
          <option>Switched off</option>
          <option>Wrong number</option>
          <option>Message sent</option>
          <option>Interested</option>
          <option>Not interested</option>
        </select>
      </div>
      <textarea name="notes" rows={3} placeholder="What was discussed? Next action?" className="field" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {partnerLinked ? (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" name="shareWithPartner" className="h-3.5 w-3.5 rounded border-slate-300" />
            Visible to referral partner
          </label>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Status state={state} />
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Log activity"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function FollowUpForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState(scheduleFollowUpAction, init);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <div className="grid grid-cols-2 gap-2">
        <input type="datetime-local" name="dueAt" required className="field" />
        <select name="type" className="field" defaultValue="CALL">
          {FOLLOW_UP_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <input name="notes" placeholder="Purpose (optional)" className="field" />
      <div className="flex items-center justify-between gap-2">
        <Status state={state} />
        <Button type="submit" size="sm" variant="secondary" disabled={pending} className="ml-auto">
          {pending ? "Saving…" : "Schedule"}
        </Button>
      </div>
    </form>
  );
}

export function CompleteFollowUpForm({ followUpId }: { followUpId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(completeFollowUpAction, init);
  if (state.ok) return <span className="text-xs font-medium text-emerald-700">Done ✓</span>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-brand-700 hover:underline">
        Mark done
      </button>
    );
  return (
    <form action={action} className="mt-2 w-full space-y-2 rounded-lg bg-slate-50 p-2">
      <input type="hidden" name="followUpId" value={followUpId} />
      <textarea name="outcome" required rows={2} placeholder="Outcome of this follow-up" className="field" />
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Next follow-up (optional)</span>
          <input type="datetime-local" name="nextDueAt" className="field" />
        </label>
        <label className="block">
          <span className="label">Type</span>
          <select name="nextType" className="field" defaultValue="CALL">
            {FOLLOW_UP_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center justify-end gap-2">
        <Status state={state} />
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-500">
          Cancel
        </button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Complete"}
        </Button>
      </div>
    </form>
  );
}

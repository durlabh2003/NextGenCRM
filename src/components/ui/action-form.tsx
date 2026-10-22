"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import type { ActionState } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const init: ActionState = { ok: false };

/** Generic server-action form: shows the result message next to the submit button. */
export function ActionForm({
  action,
  children,
  submitLabel = "Save",
  submitVariant = "primary",
  resetOnSuccess = false,
  className,
  footerClassName,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  submitLabel?: string;
  submitVariant?: "primary" | "secondary" | "danger";
  resetOnSuccess?: boolean;
  className?: string;
  footerClassName?: string;
}) {
  const [state, formAction, pending] = useActionState(action, init);
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  // Submitting via onSubmit (not the `action` prop) skips React's automatic form reset,
  // so typed values survive a validation error.
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  };

  return (
    <form ref={ref} onSubmit={onSubmit} className={cn("space-y-3", className)}>
      {children}
      <div className={cn("flex items-center justify-end gap-3", footerClassName)}>
        {state.error && <p className="mr-auto text-xs text-red-600">{state.error}</p>}
        {state.ok && state.message && <p className="mr-auto text-xs text-emerald-700">{state.message}</p>}
        <Button type="submit" size="sm" variant={submitVariant} disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** A labelled checkbox that posts "on" when ticked. */
export function CheckField({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 rounded border-slate-300" />
      {label}
    </label>
  );
}

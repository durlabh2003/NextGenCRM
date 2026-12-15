"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { changePasswordAction } from "./actions";
import { initialActionState } from "@/lib/validators";
import { Button } from "@/components/ui/button";

const FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password", hint: "At least 8 characters, with a letter and a number." },
  { name: "confirmPassword", label: "Confirm new password", autoComplete: "new-password" },
] as const;

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  return (
    <form
      ref={ref}
      onSubmit={(e) => {
        // keep typed values when there's an error (React resets forms submitted via the action prop)
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-4 p-4"
    >
      {FIELDS.map((f) => (
        <div key={f.name}>
          <label className="label" htmlFor={f.name}>
            {f.label}
          </label>
          <input id={f.name} name={f.name} type="password" autoComplete={f.autoComplete} required maxLength={72} className="field max-w-sm" />
          {state.fieldErrors?.[f.name] ? (
            <p className="mt-1 text-xs text-red-600">{state.fieldErrors[f.name]![0]}</p>
          ) : "hint" in f ? (
            <p className="mt-1 text-xs text-slate-500">{f.hint}</p>
          ) : null}
        </div>
      ))}
      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state.ok && state.message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}

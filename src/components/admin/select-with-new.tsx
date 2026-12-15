"use client";

import { useState } from "react";

export const NEW_OPTION = "__new__";

/** A dropdown with a "+ New …" choice that reveals a text box, so a missing entry can be created in the same form. */
export function SelectWithNew({
  name,
  newName,
  newLabel,
  options,
  defaultValue,
  required,
}: {
  name: string;
  newName: string;
  newLabel: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultValue ?? (options.length ? options[0]!.value : NEW_OPTION));
  const isNew = value === NEW_OPTION;
  return (
    <div className="flex gap-2">
      <select name={name} required={required} value={value} onChange={(e) => setValue(e.target.value)} className="field">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        <option value={NEW_OPTION}>+ {newLabel}…</option>
      </select>
      {isNew && <input name={newName} required placeholder={newLabel} maxLength={120} className="field" autoFocus />}
    </div>
  );
}

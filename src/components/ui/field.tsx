import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

export function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="mt-1 text-xs text-red-600">{errors[0]}</p>;
}

export function TextField({
  label,
  name,
  errors,
  className,
  required,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; errors?: string[] }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={name}>
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      <input id={name} name={name} required={required} className={cn("field", errors?.length && "border-red-400")} {...props} />
      <FieldError errors={errors} />
    </div>
  );
}

export function SelectField({
  label,
  name,
  options,
  placeholder = "Select…",
  errors,
  className,
  required,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  name: string;
  options: Option[];
  placeholder?: string | false;
  errors?: string[];
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={name}>
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      <select id={name} name={name} required={required} className={cn("field", errors?.length && "border-red-400")} {...props}>
        {placeholder !== false && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldError errors={errors} />
    </div>
  );
}

export function TextAreaField({
  label,
  name,
  errors,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; name: string; errors?: string[] }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea id={name} name={name} rows={3} className={cn("field", errors?.length && "border-red-400")} {...props} />
      <FieldError errors={errors} />
    </div>
  );
}

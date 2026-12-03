import type { ReactNode, SelectHTMLAttributes } from 'react';
import { cx } from './index';

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="mt-1 text-xs text-danger">{message}</p> : null;
}

export function SelectField<T extends string | number>({ label, value, onChange, options, error, hint, ...rest }:
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> & {
    label: string; value: T | ''; onChange: (value: T) => void; options: { value: T; label: string }[]; error?: string; hint?: string;
  }) {
  const id = rest.id ?? rest.name ?? label;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select
        {...rest}
        id={id}
        className="input"
        value={value}
        aria-invalid={Boolean(error)}
        onChange={(e) => {
          const raw = e.target.value;
          const match = options.find((o) => String(o.value) === raw);
          if (match) onChange(match.value);
        }}
      >
        {value === '' && !options.some((o) => o.value === '') && <option value="" disabled>Select…</option>}
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
      {hint && !error && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** Large, accessible yes/no toggle row. */
export function CheckRow({ label, description, checked, onChange }: {
  label: string; description?: ReactNode; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <label className={cx(
      'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
      checked ? 'border-primary/50 bg-primary/5' : 'border-border hover:bg-surface-2',
    )}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-fg">{label}</span>
        {description && <span className="block text-xs text-fg-muted">{description}</span>}
      </span>
    </label>
  );
}

/** Row of mutually exclusive options (radio group styled as buttons). */
export function ChoiceGroup<T extends string | number>({ label, value, onChange, options, hint }: {
  label: string; value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; hint?: string;
}) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {options.map((o) => (
          <label key={String(o.value)} className={cx(
            'cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium transition-colors',
            o.value === value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-fg hover:bg-surface-2',
          )}>
            <input type="radio" className="sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
    </fieldset>
  );
}

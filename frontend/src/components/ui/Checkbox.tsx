import { useId } from "react";

interface CheckboxProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Checkbox({ label, hint, checked, onChange, disabled }: CheckboxProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-background p-3.5 transition-colors hover:bg-surface has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 rounded border-border"
        style={{ accentColor: "var(--color-accent)" }}
      />
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {hint ? (
          <span id={hintId} className="mt-0.5 block text-sm text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

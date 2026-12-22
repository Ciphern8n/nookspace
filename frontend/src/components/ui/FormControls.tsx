import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertCircle, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

const controlBase =
  "w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground transition-colors placeholder:text-muted-foreground/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:bg-surface disabled:opacity-70 sm:text-sm";

function FieldMessage({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p
        id={id}
        role="alert"
        className="flex items-start gap-1.5 text-sm font-medium text-foreground"
      >
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </p>
    );
  }
  if (hint) {
    return (
      <p id={id} className="text-sm text-muted-foreground">
        {hint}
      </p>
    );
  }
  return null;
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  containerClassName?: string;
  trailingAdornment?: ReactNode;
}

export function Input({
  label,
  error,
  hint,
  containerClassName,
  trailingAdornment,
  id,
  className,
  required,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className={cn("space-y-1.5", containerClassName)}>
      <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-muted-foreground" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div className="relative">
        <input
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={cn(
            controlBase,
            "h-11",
            error && "border-foreground ring-1 ring-foreground/20",
            trailingAdornment && "pr-12",
            className,
          )}
          {...props}
        />
        {trailingAdornment ? (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailingAdornment}</div>
        ) : null}
      </div>
      {hasMessage ? <FieldMessage id={messageId} error={error} hint={hint} /> : null}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  hint?: string;
  containerClassName?: string;
}

export function Select({
  label,
  error,
  hint,
  containerClassName,
  id,
  className,
  required,
  children,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const messageId = `${selectId}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className={cn("space-y-1.5", containerClassName)}>
      <label htmlFor={selectId} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-muted-foreground" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div className="relative">
        <select
          id={selectId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={cn(
            controlBase,
            "h-11 appearance-none pr-10",
            error && "border-foreground ring-1 ring-foreground/20",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
      {hasMessage ? <FieldMessage id={messageId} error={error} hint={hint} /> : null}
    </div>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  containerClassName?: string;
}

export function Textarea({
  label,
  error,
  hint,
  containerClassName,
  id,
  className,
  required,
  rows = 4,
  ...props
}: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const messageId = `${textareaId}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className={cn("space-y-1.5", containerClassName)}>
      <label htmlFor={textareaId} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-muted-foreground" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <textarea
        id={textareaId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasMessage ? messageId : undefined}
        className={cn(
          controlBase,
          "min-h-28 py-3",
          error && "border-foreground ring-1 ring-foreground/20",
          className,
        )}
        {...props}
      />
      {hasMessage ? <FieldMessage id={messageId} error={error} hint={hint} /> : null}
    </div>
  );
}

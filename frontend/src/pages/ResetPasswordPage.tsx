import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";

import { api, getApiError } from "@/api/client";
import { AuthShell } from "@/components/layout/AuthShell";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { useAuthStore } from "@/stores/authStore";

interface FieldErrors {
  password?: string;
  confirm?: string;
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("reset_token") ?? "";
  const clearSession = useAuthStore((state) => state.clearSession);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <AuthShell>
        <div className="mx-auto w-full max-w-md">
          <p className="eyebrow">Password reset</p>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            This reset link is incomplete
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Open the link from the reset email again, or ask a manager to send a fresh one.
          </p>
          <ButtonLink to="/login" variant="dark" className="mt-7">
            Back to sign in
          </ButtonLink>
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell>
        <div className="mx-auto w-full max-w-md">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Password updated
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Your existing sessions were signed out. Sign in with your new password to continue.
          </p>
          <ButtonLink to="/login" variant="dark" className="mt-7">
            Sign in
          </ButtonLink>
        </div>
      </AuthShell>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FieldErrors = {};
    if (password.length < 8) nextErrors.password = "Use at least 8 characters.";
    else if (password.length > 128)
      nextErrors.password = "Password must be 128 characters or fewer.";
    if (!confirm) nextErrors.confirm = "Confirm your new password.";
    else if (confirm !== password) nextErrors.confirm = "Passwords do not match.";
    setErrors(nextErrors);
    setFormError(null);
    if (nextErrors.password || nextErrors.confirm) return;

    setSubmitting(true);
    try {
      await api.post("/api/auth/reset-password", { token, new_password: password });
      clearSession();
      setDone(true);
    } catch (error) {
      setFormError(
        getApiError(error, "We couldn't reset your password. Please try again.").message,
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="mx-auto w-full max-w-md">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <KeyRound className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Choose a new password
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This single-use link was sent by a NookSpace manager. Saving a new password signs out
          every existing session on your account.
        </p>

        {formError ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-2xl border border-primary/20 bg-surface px-4 py-3 text-sm font-medium text-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
          <Input
            id="reset-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
            hint="At least 8 characters."
            required
          />
          <Input
            id="reset-password-confirm"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={errors.confirm}
            required
          />
          <Button type="submit" variant="dark" size="lg" className="w-full" disabled={submitting}>
            {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {submitting ? "Saving…" : "Save new password"}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          Remembered your password?{" "}
          <ButtonLink to="/login" variant="link" size="sm">
            Sign in instead
          </ButtonLink>
        </p>
      </div>
    </AuthShell>
  );
}

import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, GraduationCap, Loader2 } from "lucide-react";

import { api, getApiError } from "@/api/client";
import { AuthShell } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { useToast } from "@/components/ui/Toast";
import { getFirstName } from "@/lib/format";
import { destinationFromState, type AuthRedirectState } from "@/lib/navigation";
import { validateEmail, validateFullName, validatePassword } from "@/lib/validation";
import { useAuthStore } from "@/stores/authStore";
import type { TokenResponse } from "@/types/api";

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
}

export function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const setSession = useAuthStore((state) => state.setSession);
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectState = (location.state as AuthRedirectState | null) ?? null;

  if (token && user) {
    const destination = destinationFromState(location.state, user);
    return (
      <Navigate
        to={destination}
        replace
        state={
          redirectState?.booking && destination.startsWith("/rooms/")
            ? { booking: redirectState.booking }
            : undefined
        }
      />
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FieldErrors = {
      fullName: validateFullName(fullName),
      email: validateEmail(email),
      password: validatePassword(password, "register"),
    };
    setErrors(nextErrors);
    setFormError(null);
    if (nextErrors.fullName || nextErrors.email || nextErrors.password) return;

    setSubmitting(true);
    try {
      const response = await api.post<TokenResponse>("/api/auth/register", {
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      const data = response.data;
      setSession(data.access_token, data.user);
      pushToast({
        variant: "success",
        title: `Welcome to NookSpace, ${getFirstName(data.user.full_name)}`,
        description: "Your account is ready. Time to find a space.",
      });
      const destination = destinationFromState(location.state, data.user);
      navigate(destination, {
        replace: true,
        state:
          redirectState?.booking && destination.startsWith("/rooms/")
            ? { booking: redirectState.booking }
            : undefined,
      });
    } catch (error) {
      const info = getApiError(error, "We couldn't create your account. Please try again.");
      const fieldErrors: FieldErrors = {};
      for (const field of info.fields) {
        if (field.field === "full_name") fieldErrors.fullName = field.message;
        if (field.field === "email") fieldErrors.email = field.message;
        if (field.field === "password") fieldErrors.password = field.message;
      }
      setErrors(fieldErrors);
      if (!fieldErrors.fullName && !fieldErrors.email && !fieldErrors.password) {
        setFormError(info.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="mx-auto w-full max-w-md">
        <p className="eyebrow">Join NookSpace</p>
        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Create your account
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Book rooms in seconds, keep every reservation in one place and never pay full price during
          off-peak hours.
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
            id="register-name"
            label="Full name"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            error={errors.fullName}
            placeholder="e.g. Yacine Haddad"
            required
          />
          <Input
            id="register-email"
            label="Email address"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
            placeholder="you@example.com"
            required
          />
          <Input
            id="register-password"
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
            hint="At least 8 characters."
            required
            trailingAdornment={
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            }
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Creating account…
              </>
            ) : (
              "Create account"
            )}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            to="/login"
            state={location.state}
            className="font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4 hover:decoration-foreground"
          >
            Sign in
          </Link>
        </p>

        <div className="mt-8 flex items-start gap-3 rounded-2xl border border-border bg-surface p-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background text-foreground">
            <GraduationCap className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">Studying or at university?</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Add your university email later in your profile to unlock 30% off eligible bookings.
            </p>
          </div>
        </div>
      </div>
    </AuthShell>
  );
}

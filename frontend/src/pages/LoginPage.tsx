import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, CalendarClock, Eye, EyeOff, Loader2 } from "lucide-react";

import { api, getApiError } from "@/api/client";
import { AuthShell } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { useToast } from "@/components/ui/Toast";
import { getFirstName } from "@/lib/format";
import { destinationFromState, type AuthRedirectState } from "@/lib/navigation";
import { validateEmail, validatePassword } from "@/lib/validation";
import { useAuthStore } from "@/stores/authStore";
import type { TokenResponse } from "@/types/api";

interface FieldErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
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
  const hasPendingBooking = Boolean(redirectState?.booking && redirectState.from);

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

  function fillDemo(kind: "customer" | "manager") {
    if (kind === "customer") {
      setEmail("student@nookspace.dz");
      setPassword("Student123!");
    } else {
      setEmail("manager@nookspace.dz");
      setPassword("Manager123!");
    }
    setErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FieldErrors = {
      email: validateEmail(email),
      password: validatePassword(password, "login"),
    };
    setErrors(nextErrors);
    setFormError(null);
    if (nextErrors.email || nextErrors.password) return;

    setSubmitting(true);
    try {
      const response = await api.post<TokenResponse>("/api/auth/login", {
        email: email.trim(),
        password,
      });
      const data = response.data;
      setSession(data.access_token, data.user);
      pushToast({
        variant: "success",
        title: `Welcome back, ${getFirstName(data.user.full_name)}`,
        description: "You're signed in and ready to book.",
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
      const info = getApiError(error, "We couldn't sign you in. Please try again.");
      const fieldErrors: FieldErrors = {};
      for (const field of info.fields) {
        if (field.field === "email") fieldErrors.email = field.message;
        if (field.field === "password") fieldErrors.password = field.message;
      }
      setErrors(fieldErrors);
      if (!fieldErrors.email && !fieldErrors.password) {
        setFormError(info.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="mx-auto w-full max-w-md">
        <p className="eyebrow">Welcome back</p>
        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Sign in to NookSpace
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Use your account to book rooms, track reservations and unlock your discounts.
        </p>

        {hasPendingBooking ? (
          <p className="mt-5 flex items-start gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm leading-6 text-foreground">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Sign in to finish booking your slot — we&apos;ll take you straight back.
          </p>
        ) : null}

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
            id="login-email"
            label="Email address"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
            required
          />
          <Input
            id="login-password"
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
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
                Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          New to NookSpace?{" "}
          <Link
            to="/register"
            state={location.state}
            className="font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4 hover:decoration-foreground"
          >
            Create an account
          </Link>
        </p>

        {import.meta.env.DEV ? (
          <div className="mt-8 rounded-2xl border border-border bg-surface p-5">
            <p className="text-sm font-semibold text-foreground">Try a demo account</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Seeded accounts you can use to explore the app right away.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => fillDemo("customer")}
              >
                Customer demo
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => fillDemo("manager")}
              >
                Manager demo
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </AuthShell>
  );
}

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, GraduationCap, Loader2 } from "lucide-react";

import { api, getApiError } from "@/api/client";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { useToast } from "@/components/ui/Toast";
import { formatDate, getInitials, roleLabel } from "@/lib/format";
import { validateEmail, validateFullName, validateOptionalEmail } from "@/lib/validation";
import { useAuthStore } from "@/stores/authStore";
import type { User } from "@/types/api";

interface ProfileErrors {
  fullName?: string;
  email?: string;
  universityEmail?: string;
}

export function ProfilePage() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [universityEmail, setUniversityEmail] = useState(user?.university_email ?? "");
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;
  const verified = user.university_email_verified;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: ProfileErrors = {
      fullName: validateFullName(fullName),
      email: validateEmail(email),
      universityEmail: validateOptionalEmail(universityEmail),
    };
    setErrors(nextErrors);
    setFormError(null);
    if (nextErrors.fullName || nextErrors.email || nextErrors.universityEmail) return;

    setSubmitting(true);
    try {
      const response = await api.patch<User>("/api/users/me", {
        full_name: fullName.trim(),
        email: email.trim(),
        university_email: universityEmail.trim() || null,
      });
      const updated = response.data;
      setUser(updated);
      setFullName(updated.full_name);
      setEmail(updated.email);
      setUniversityEmail(updated.university_email ?? "");
      pushToast({
        variant: "success",
        title: "Profile updated",
        description: "Your account details are up to date.",
      });
    } catch (error) {
      const info = getApiError(error, "We couldn't update your profile. Please try again.");
      const fieldErrors: ProfileErrors = {};
      for (const field of info.fields) {
        if (field.field === "full_name") fieldErrors.fullName = field.message;
        if (field.field === "email") fieldErrors.email = field.message;
        if (field.field === "university_email") fieldErrors.universityEmail = field.message;
      }
      setErrors(fieldErrors);
      if (!fieldErrors.fullName && !fieldErrors.email && !fieldErrors.universityEmail) {
        setFormError(info.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-10 md:py-12">
          <p className="eyebrow">Account</p>
          <h1 className="display-lg mt-4">Your NookSpace profile</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            Manage your details and see which discounts are active on your account.
          </p>
        </div>
      </section>

      <section className="shell grid gap-8 py-10 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <aside className="rounded-3xl bg-primary p-6 text-primary-foreground shadow-card">
          <div className="flex items-center gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-accent font-display text-xl font-bold text-accent-foreground">
              {getInitials(user.full_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-xl font-bold">{user.full_name}</p>
              <p className="truncate text-sm text-primary-foreground/70">{user.email}</p>
            </div>
          </div>

          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-primary-foreground/65">Role</dt>
              <dd>
                <Badge tone="outline">{roleLabel(user.role)}</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-primary-foreground/65">Member since</dt>
              <dd className="font-medium">{formatDate(user.created_at.slice(0, 10))}</dd>
            </div>
          </dl>

          <div className="mt-6 rounded-2xl border border-primary-foreground/10 bg-primary-foreground/5 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <GraduationCap className="size-4" aria-hidden="true" />
              Student discount
            </p>
            <p className="mt-1.5 text-sm leading-6 text-primary-foreground/75">
              {verified
                ? "Verified — 30% off eligible bookings is active on your account."
                : user.university_email
                  ? "University email saved, verification pending. The 30% discount activates once it is verified."
                  : "Add your university email to become eligible for 30% off eligible bookings."}
            </p>
            <div className="mt-3">
              {verified ? (
                <Badge tone="accent">
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Verified
                </Badge>
              ) : (
                <Badge tone="outline">Not verified</Badge>
              )}
            </div>
          </div>
        </aside>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-3xl border border-border bg-background p-6 shadow-card sm:p-8"
        >
          <h2 className="font-display text-2xl font-bold text-foreground">Account details</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            Update your name, sign-in email and university email.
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

          <div className="mt-6 space-y-5">
            <Input
              id="profile-name"
              label="Full name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              error={errors.fullName}
              required
            />
            <Input
              id="profile-email"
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

            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">University email</p>
                {verified ? (
                  <Badge tone="accent">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Verified
                  </Badge>
                ) : (
                  <Badge tone="muted">Not verified</Badge>
                )}
              </div>
              <Input
                id="profile-university-email"
                containerClassName="mt-3"
                label="University email address"
                type="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@university.dz"
                value={universityEmail}
                onChange={(event) => setUniversityEmail(event.target.value)}
                error={errors.universityEmail}
                hint="Eligible for 30% off any booking while verified. Saving a different address resets verification."
              />
            </div>
          </div>

          <div className="mt-6">
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {submitting ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

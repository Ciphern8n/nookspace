import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Info,
  Loader2,
  MailCheck,
  Send,
} from "lucide-react";

import { api, getApiError } from "@/api/client";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAuthStore } from "@/stores/authStore";
import type { UniversityVerificationRequestResponse, User } from "@/types/api";

interface Feedback {
  tone: "info" | "error";
  message: string;
}

interface UniversityEmailVerificationProps {
  user: User;
  draftUniversityEmail: string;
}

function verificationErrorMessage(code: string, fallback: string): string {
  if (code === "VERIFICATION_TOKEN_EXPIRED") {
    return "This verification link has expired. Send a new link below.";
  }
  if (code === "VERIFICATION_TOKEN_USED") {
    return "This verification link has already been used. Send a new link if you still need to verify.";
  }
  if (code === "INVALID_VERIFICATION_TOKEN") {
    return "This verification link is invalid or doesn't belong to this account.";
  }
  if (code === "UNIVERSITY_EMAIL_IN_USE") {
    return "This university email is already linked to another account.";
  }
  return fallback;
}

export function UniversityEmailVerification({
  user,
  draftUniversityEmail,
}: UniversityEmailVerificationProps) {
  const setUser = useAuthStore((state) => state.setUser);
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const verificationToken = searchParams.get("university_token");

  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(Boolean(verificationToken));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmedJustNow, setConfirmedJustNow] = useState(false);
  const attemptedToken = useRef<string | null>(null);

  const savedEmail = user.university_email?.trim().toLowerCase() ?? "";
  const draftEmail = draftUniversityEmail.trim().toLowerCase();
  const hasUnsavedEmailChange = draftEmail !== savedEmail;
  const cooldownRemaining = cooldownUntil
    ? Math.max(0, Math.ceil((cooldownUntil - nowMs) / 1000))
    : 0;
  const verified = user.university_email_verified;

  useEffect(() => {
    if (!cooldownUntil) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= cooldownUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!verificationToken || attemptedToken.current === verificationToken) return;
    attemptedToken.current = verificationToken;
    setConfirming(true);
    setFeedback(null);

    api
      .post<User>("/api/auth/verify-university-email", { token: verificationToken })
      .then((response) => {
        setUser(response.data);
        setConfirmedJustNow(true);
        pushToast({
          variant: "success",
          title: "University email verified",
          description: "Your 30% student discount is now active on eligible bookings.",
        });
      })
      .catch((error) => {
        const info = getApiError(error, "We couldn't verify this university email link.");
        setFeedback({
          tone: "error",
          message: verificationErrorMessage(info.code, info.message),
        });
      })
      .finally(() => {
        setConfirming(false);
        navigate("/profile", { replace: true });
      });
  }, [navigate, pushToast, setUser, verificationToken]);

  async function handleResend() {
    if (!user.university_email || hasUnsavedEmailChange) return;
    setSending(true);
    setFeedback(null);
    try {
      const response = await api.post<UniversityVerificationRequestResponse>(
        "/api/auth/request-university-verification",
      );
      const data = response.data;
      const sentAt = Date.now();
      setNowMs(sentAt);
      setSentTo(user.university_email);
      setCooldownUntil(sentAt + data.resend_after_seconds * 1000);
      setFeedback({
        tone: "info",
        message: `Verification link sent to ${user.university_email}. It expires in ${data.expires_in_minutes} minutes.`,
      });
      pushToast({
        variant: "success",
        title: "Verification email sent",
        description: `Check ${user.university_email} for your single-use link.`,
      });
    } catch (error) {
      const info = getApiError(error, "We couldn't send the verification email. Please try again.");
      if (info.retryAfterSeconds) {
        const current = Date.now();
        setNowMs(current);
        setCooldownUntil(current + info.retryAfterSeconds * 1000);
      }
      setFeedback({
        tone: "error",
        message:
          info.code === "EMAIL_DELIVERY_UNAVAILABLE"
            ? "Email delivery is unavailable right now, so your email was not verified. Please try again shortly."
            : info.message,
      });
    } finally {
      setSending(false);
    }
  }

  const resendDisabled =
    sending ||
    confirming ||
    cooldownRemaining > 0 ||
    !user.university_email ||
    hasUnsavedEmailChange;

  const resendLabel = sending
    ? "Sending…"
    : cooldownRemaining > 0
      ? `Resend in ${cooldownRemaining}s`
      : sentTo
        ? "Resend verification email"
        : "Send verification link";

  return (
    <div className="mt-6 rounded-2xl border border-primary-foreground/10 bg-primary-foreground/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <GraduationCap className="size-4" aria-hidden="true" />
          Student discount
        </p>
        {verified ? (
          <Badge tone="accent">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Verified
          </Badge>
        ) : (
          <Badge tone="outline">{savedEmail ? "Awaiting verification" : "Not added"}</Badge>
        )}
      </div>

      <p className="mt-1.5 text-sm leading-6 text-primary-foreground/75">
        {verified
          ? "Verified — 30% off eligible bookings is active on your account."
          : savedEmail
            ? sentTo
              ? `Verification sent to ${sentTo}. Open the link in that inbox while signed in to confirm.`
              : "Your university email is saved but not confirmed yet. Send a single-use verification link to activate 30% off eligible bookings."
            : "Add your university email below, save your profile, then send a verification link to unlock 30% off eligible bookings."}
      </p>

      {hasUnsavedEmailChange ? (
        <p className="mt-2 flex items-start gap-1.5 text-sm leading-5 text-primary-foreground/75">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Save your profile changes before requesting a verification link.</span>
        </p>
      ) : null}

      {confirming ? (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 text-sm font-medium text-primary-foreground"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Confirming your university email…
        </p>
      ) : null}

      {feedback ? (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className="mt-3 flex items-start gap-1.5 text-sm leading-5 text-primary-foreground"
        >
          {feedback.tone === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          ) : (
            <MailCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </p>
      ) : null}

      {confirmedJustNow && verified ? (
        <p
          role="status"
          className="mt-2 flex items-start gap-1.5 text-sm leading-5 text-primary-foreground"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          <span>Email confirmed. Your 30% student discount is active.</span>
        </p>
      ) : null}

      {!verified && savedEmail ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            onClick={handleResend}
            disabled={resendDisabled}
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : cooldownRemaining > 0 ? (
              <Clock3 className="size-4" aria-hidden="true" />
            ) : sentTo ? (
              <Send className="size-4" aria-hidden="true" />
            ) : (
              <MailCheck className="size-4" aria-hidden="true" />
            )}
            {resendLabel}
          </Button>
          {sentTo && cooldownRemaining > 0 ? (
            <span className="text-sm text-primary-foreground/65">Check your inbox and spam folder.</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

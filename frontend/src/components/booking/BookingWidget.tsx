import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import useSWR from "swr";
import { AlertCircle, Loader2, LogIn, Percent, ShieldCheck } from "lucide-react";

import { api, getApiError, withNetworkRetry } from "@/api/client";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { createReservationRequest, refreshBookingCaches } from "@/hooks/useReservations";
import {
  formatDate,
  formatDuration,
  formatPercent,
  formatPrice,
  formatTimeRange,
  nextWorkingDateISO,
  todayISO,
} from "@/lib/format";
import { validateBookingValues, type BookingErrors, type BookingValues } from "@/lib/validation";
import { useAuthStore } from "@/stores/authStore";
import type { PriceBreakdown, ReservationPayload, Room } from "@/types/api";

interface BookingWidgetProps {
  room: Room;
  initialValues?: Partial<BookingValues>;
}

const INPUT_IDS: Record<keyof BookingValues, string> = {
  date: "booking-date",
  startTime: "booking-start",
  endTime: "booking-end",
};

function buildInitialValues(initialValues?: Partial<BookingValues>): BookingValues {
  return {
    date: initialValues?.date ?? nextWorkingDateISO(1),
    startTime: initialValues?.startTime ?? "09:00",
    endTime: initialValues?.endTime ?? "11:00",
  };
}

export function BookingWidget({ room, initialValues }: BookingWidgetProps) {
  const [values, setValues] = useState<BookingValues>(() => buildInitialValues(initialValues));
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; code: string } | null>(null);

  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const clientErrors: BookingErrors = validateBookingValues(values);
  const formValid = Object.keys(clientErrors).length === 0 && room.is_active;
  const payload: ReservationPayload = {
    room_id: room.id,
    reservation_date: values.date,
    start_time: values.startTime,
    end_time: values.endTime,
  };
  const quoteKey = formValid
    ? `quote|${room.id}|${values.date}|${values.startTime}|${values.endTime}|${token ? "member" : "guest"}`
    : null;

  const {
    data: quote,
    error: quoteError,
    isValidating: quoteChecking,
    mutate: mutateQuote,
  } = useSWR<PriceBreakdown>(
    quoteKey,
    () =>
      withNetworkRetry(() =>
        api
          .post<PriceBreakdown>("/api/reservations/quote", payload)
          .then((response) => response.data),
      ),
    { shouldRetryOnError: false, revalidateOnFocus: false, keepPreviousData: false },
  );

  const quoteErrorInfo = quoteError
    ? getApiError(quoteError, "We couldn't calculate the price for this slot.")
    : null;

  function updateValue(field: keyof BookingValues, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setSubmitError(null);
  }

  function focusFirstInvalid(errors: BookingErrors) {
    const firstField = (Object.keys(errors) as Array<keyof BookingValues>).find(
      (key) => errors[key],
    );
    if (!firstField) return;
    const targetId = INPUT_IDS[firstField];
    window.setTimeout(() => document.getElementById(targetId)?.focus(), 0);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setSubmitError(null);

    if (Object.keys(clientErrors).length > 0) {
      focusFirstInvalid(clientErrors);
      return;
    }
    if (!room.is_active) return;

    if (!token || !user) {
      navigate("/login", {
        state: { from: `/rooms/${room.id}`, booking: values },
      });
      return;
    }

    if (!quote || quoteErrorInfo) return;

    setSubmitting(true);
    try {
      await createReservationRequest(payload);
      await refreshBookingCaches();
      pushToast({
        variant: "success",
        title: "Reservation confirmed",
        description: `${room.name} · ${formatDate(values.date)} · ${formatTimeRange(
          values.startTime,
          values.endTime,
        )}`,
      });
      navigate("/dashboard");
    } catch (error) {
      const info = getApiError(error, "We couldn't complete your reservation. Please try again.");
      setSubmitError({ message: info.message, code: info.code });
      if (
        info.code === "ROOM_ALREADY_BOOKED" ||
        info.code === "ROOM_CLOSED" ||
        info.code === "ROOM_UNAVAILABLE" ||
        info.code === "RESERVATION_IN_PAST"
      ) {
        void mutateQuote();
        await refreshBookingCaches();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const quoteLoading = Boolean(quoteKey) && !quote && !quoteErrorInfo;
  let buttonLabel: string;
  if (submitting) {
    buttonLabel = "Confirming…";
  } else if (quoteLoading) {
    buttonLabel = "Checking availability…";
  } else if (token) {
    buttonLabel = "Confirm reservation";
  } else {
    buttonLabel = "Sign in to reserve";
  }
  const submitDisabled =
    submitting || !room.is_active || !formValid || Boolean(quoteErrorInfo) || quoteLoading;

  return (
    <div className="rounded-3xl border border-border bg-background p-5 shadow-lift sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-foreground">Reserve this space</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            Choose a date and time window. The price updates live as you pick your slot.
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Percent className="size-5" aria-hidden="true" />
        </span>
      </div>

      {!room.is_active ? (
        <p className="mt-4 flex items-start gap-2 rounded-2xl border border-primary/20 bg-surface px-4 py-3 text-sm font-medium text-foreground">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This room is currently inactive and can&apos;t be booked.
        </p>
      ) : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-5 space-y-4"
        aria-busy={submitting || undefined}
      >
        <Input
          id="booking-date"
          label="Date"
          type="date"
          min={todayISO()}
          value={values.date}
          onChange={(event) => updateValue("date", event.target.value)}
          error={submitted ? clientErrors.date : undefined}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            id="booking-start"
            label="Start time"
            type="time"
            step={1800}
            value={values.startTime}
            onChange={(event) => updateValue("startTime", event.target.value)}
            error={submitted ? clientErrors.startTime : undefined}
            required
          />
          <Input
            id="booking-end"
            label="End time"
            type="time"
            step={1800}
            value={values.endTime}
            onChange={(event) => updateValue("endTime", event.target.value)}
            error={submitted ? clientErrors.endTime : undefined}
            required
          />
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4" aria-live="polite">
          {quoteLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-8 w-32" />
            </div>
          ) : quoteErrorInfo ? (
            <p role="alert" className="flex items-start gap-2 text-sm font-medium text-foreground">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{quoteErrorInfo.message}</span>
            </p>
          ) : quote ? (
            <>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    Base · {formatDuration(quote.duration_hours)}
                  </span>
                  <span className="font-medium text-foreground">
                    {formatPrice(quote.base_price)}
                  </span>
                </div>
                {quote.discount_amount > 0 ? (
                  <div className="flex items-center justify-between gap-3 text-foreground">
                    <span>Discount ({formatPercent(quote.discount_percentage)})</span>
                    <span className="font-semibold">−{formatPrice(quote.discount_amount)}</span>
                  </div>
                ) : null}
              </div>

              {quote.discount_amount > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {quote.discount_reasons.map((reason) => (
                    <Badge key={reason} tone="accent">
                      {reason === "OFF_PEAK" ? "Off-peak 08:00–11:00" : "University email"}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  Off-peak slots (08:00–11:00) save 30%, and verified university emails save 30% at
                  any time. Discounts never stack.
                </p>
              )}

              <div className="mt-4 border-t border-border pt-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold text-foreground">Total</span>
                  <span className="shrink-0 whitespace-nowrap font-display text-2xl font-bold text-foreground">
                    {formatPrice(quote.final_price)}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Confirmed server-side when you book
                </p>
              </div>

              {quoteChecking ? (
                <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Updating price…
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Pick a valid date and time window to see your price.
            </p>
          )}
        </div>

        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-primary/20 bg-surface px-4 py-3 text-sm font-medium text-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p>{submitError.message}</p>
              {submitError.code === "ACTIVE_RESERVATION_LIMIT" ? (
                <Link
                  to="/dashboard"
                  className="mt-1 inline-block font-semibold underline decoration-accent decoration-2 underline-offset-4"
                >
                  Review my reservations
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}

        {!token || !user ? (
          <p className="flex items-start gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm leading-6 text-foreground">
            <LogIn className="mt-1 size-4 shrink-0" aria-hidden="true" />
            You&apos;re browsing as a guest. Sign in before the last step and we&apos;ll bring you
            right back to this slot.
          </p>
        ) : null}

        <Button type="submit" size="lg" className="w-full" disabled={submitDisabled}>
          {submitting || quoteLoading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {buttonLabel}
        </Button>

        <p className="flex items-start gap-2 text-sm leading-6 text-muted-foreground">
          <ShieldCheck className="mt-1 size-4 shrink-0" aria-hidden="true" />
          Free cancellation before the session starts. You can hold up to 2 active reservations at
          once.
        </p>
      </form>
    </div>
  );
}

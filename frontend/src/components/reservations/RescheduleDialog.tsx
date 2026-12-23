import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CalendarClock, Loader2 } from "lucide-react";

import { getApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { refreshManagerCaches, rescheduleAdminReservationRequest } from "@/hooks/useAdmin";
import { refreshBookingCaches, rescheduleReservationRequest } from "@/hooks/useReservations";
import { formatDate, formatPrice, formatTime, formatTimeRange, todayISO } from "@/lib/format";
import { validateBookingValues, type BookingErrors, type BookingValues } from "@/lib/validation";

export interface ReschedulableReservation {
  id: number;
  reservation_date: string;
  start_time: string;
  end_time: string;
  room: { name: string };
}

interface RescheduleDialogProps {
  mode: "customer" | "manager";
  reservation: ReschedulableReservation | null;
  onClose: () => void;
  onRescheduled?: () => void | Promise<void>;
}

export function RescheduleDialog({
  mode,
  reservation,
  onClose,
  onRescheduled,
}: RescheduleDialogProps) {
  const { pushToast } = useToast();
  const [values, setValues] = useState<BookingValues>({ date: "", startTime: "", endTime: "" });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!reservation) return;
    setValues({
      date: reservation.reservation_date,
      startTime: formatTime(reservation.start_time),
      endTime: formatTime(reservation.end_time),
    });
    setSubmitted(false);
    setFormError(null);
  }, [reservation]);

  if (!reservation) return null;
  const target = reservation;

  const errors: BookingErrors = validateBookingValues(values);

  function updateValue(field: keyof BookingValues, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    setBusy(true);
    try {
      const payload = {
        reservation_date: values.date,
        start_time: values.startTime,
        end_time: values.endTime,
      };
      const updated =
        mode === "customer"
          ? await rescheduleReservationRequest(target.id, payload)
          : await rescheduleAdminReservationRequest(target.id, payload);
      if (mode === "customer") {
        await refreshBookingCaches();
      } else {
        await refreshManagerCaches();
      }
      await onRescheduled?.();
      pushToast({
        variant: "success",
        title: "Reservation rescheduled",
        description: `${target.room.name} · ${formatDate(values.date)} · ${formatTimeRange(
          values.startTime,
          values.endTime,
        )} · ${formatPrice(updated.final_price)}`,
      });
      onClose();
    } catch (error) {
      setFormError(
        getApiError(error, "We couldn't reschedule this reservation. Please try again.").message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Reschedule reservation"
      description={`${reservation.room.name} · currently ${formatDate(
        reservation.reservation_date,
      )} at ${formatTimeRange(reservation.start_time, reservation.end_time)}`}
      onClose={onClose}
      dismissible={!busy}
    >
      <div className="mb-5 flex items-start gap-3 rounded-2xl bg-surface p-4 text-sm leading-6 text-muted-foreground">
        <CalendarClock className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
        <p>
          Pick a new date and time in the same room. Availability is re-checked on the server and
          the price is recalculated with any discounts you&apos;re eligible for.
        </p>
      </div>

      {formError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-2xl border border-primary/20 bg-surface px-4 py-3 text-sm font-medium text-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4" aria-busy={busy || undefined}>
        <Input
          id="reschedule-date"
          label="New date"
          type="date"
          min={todayISO()}
          value={values.date}
          onChange={(event) => updateValue("date", event.target.value)}
          error={submitted ? errors.date : undefined}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="reschedule-start"
            label="Start time"
            type="time"
            step={1800}
            value={values.startTime}
            onChange={(event) => updateValue("startTime", event.target.value)}
            error={submitted ? errors.startTime : undefined}
            required
          />
          <Input
            id="reschedule-end"
            label="End time"
            type="time"
            step={1800}
            value={values.endTime}
            onChange={(event) => updateValue("endTime", event.target.value)}
            error={submitted ? errors.endTime : undefined}
            required
          />
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Keep current time
          </Button>
          <Button type="submit" variant="dark" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? "Saving…" : "Save new time"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

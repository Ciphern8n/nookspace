import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Clock3, MapPin, XCircle } from "lucide-react";

import { getApiError } from "@/api/client";
import { RescheduleDialog } from "@/components/reservations/RescheduleDialog";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { cancelReservationRequest, refreshBookingCaches } from "@/hooks/useReservations";
import {
  combineDateTime,
  formatDate,
  formatDateParts,
  formatPercent,
  formatPrice,
  formatTime,
  formatTimeRange,
} from "@/lib/format";
import type { Reservation, ReservationStatus } from "@/types/api";

const STATUS_META: Record<ReservationStatus, { label: string; tone: BadgeTone }> = {
  CONFIRMED: { label: "Confirmed", tone: "accent" },
  CANCELLED: { label: "Cancelled", tone: "muted" },
  COMPLETED: { label: "Completed", tone: "outline" },
};

function canCancel(reservation: Reservation): boolean {
  if (reservation.status !== "CONFIRMED") return false;
  const start = combineDateTime(reservation.reservation_date, reservation.start_time);
  return start.getTime() > Date.now();
}

function isInProgress(reservation: Reservation): boolean {
  if (reservation.status !== "CONFIRMED") return false;
  const start = combineDateTime(reservation.reservation_date, reservation.start_time);
  const end = combineDateTime(reservation.reservation_date, reservation.end_time);
  const now = Date.now();
  return start.getTime() <= now && end.getTime() > now;
}

function ReservationCard({
  reservation,
  onCancel,
  onReschedule,
}: {
  reservation: Reservation;
  onCancel: (reservation: Reservation) => void;
  onReschedule: (reservation: Reservation) => void;
}) {
  const dateParts = formatDateParts(reservation.reservation_date);
  const statusMeta = STATUS_META[reservation.status];
  const inProgress = isInProgress(reservation);
  const hasDiscount = reservation.discount_amount > 0;
  const cancellable = canCancel(reservation);

  return (
    <article className="rounded-3xl border border-border bg-background p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex w-14 shrink-0 flex-col items-center rounded-2xl bg-primary py-3 text-primary-foreground">
          <span className="text-sm font-semibold uppercase tracking-wider text-primary-foreground/70">
            {dateParts.month}
          </span>
          <span className="font-display text-2xl font-bold leading-tight">{dateParts.day}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            {inProgress ? <Badge tone="outline">In progress</Badge> : null}
            {hasDiscount ? (
              <Badge tone="accent">−{formatPercent(reservation.discount_percentage)}</Badge>
            ) : null}
          </div>

          <h3 className="mt-3 font-display text-xl font-bold text-foreground">
            <Link
              to={`/rooms/${reservation.room.id}`}
              className="underline-offset-4 hover:underline"
            >
              {reservation.room.name}
            </Link>
          </h3>

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden="true" />
              {reservation.room.location}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="size-4" aria-hidden="true" />
              {formatDate(reservation.reservation_date)} ·{" "}
              {formatTimeRange(reservation.start_time, reservation.end_time)}
            </span>
          </div>

          {reservation.status === "CANCELLED" && reservation.cancelled_at ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Cancelled on {formatDate(reservation.cancelled_at.slice(0, 10))}. The slot is free for
              someone else.
            </p>
          ) : null}

          {inProgress ? (
            <p className="mt-3 text-sm text-muted-foreground">
              This session has started. Cancellation closed at {formatTime(reservation.start_time)}.
            </p>
          ) : null}

          {reservation.status === "CONFIRMED" && !cancellable && !inProgress ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Cancellation closed when the session started.
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:items-end">
          <div className="sm:text-right">
            <p className="font-display text-2xl font-bold text-foreground">
              {formatPrice(reservation.final_price)}
            </p>
            {hasDiscount ? (
              <p className="text-sm text-muted-foreground">
                <span className="line-through">{formatPrice(reservation.base_price)}</span> · saved{" "}
                {formatPrice(reservation.discount_amount)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Final price at booking</p>
            )}
          </div>
          {cancellable ? (
            <div className="flex flex-wrap gap-2 self-start sm:justify-end">
              <Button variant="outline" size="sm" onClick={() => onReschedule(reservation)}>
                <CalendarClock className="size-4" aria-hidden="true" />
                Reschedule
              </Button>
              <Button variant="outline" size="sm" onClick={() => onCancel(reservation)}>
                <XCircle className="size-4" aria-hidden="true" />
                Cancel reservation
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ReservationList({ reservations }: { reservations: Reservation[] }) {
  const [selected, setSelected] = useState<Reservation | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Reservation | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const { pushToast } = useToast();

  async function handleConfirmCancel() {
    if (!selected) return;
    setBusy(true);
    setDialogError(null);
    try {
      await cancelReservationRequest(selected.id);
      await refreshBookingCaches();
      pushToast({
        variant: "success",
        title: "Reservation cancelled",
        description: `${selected.room.name} on ${formatDate(selected.reservation_date)} is free again.`,
      });
      setSelected(null);
    } catch (error) {
      const info = getApiError(error, "We couldn't cancel this reservation. Please try again.");
      setDialogError(info.message);
      if (
        info.status === 404 ||
        info.code === "ALREADY_CANCELLED" ||
        info.code === "ALREADY_COMPLETED"
      ) {
        await refreshBookingCaches();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="space-y-4">
        {reservations.map((reservation) => (
          <li key={reservation.id}>
            <ReservationCard
              reservation={reservation}
              onCancel={(target) => {
                setDialogError(null);
                setSelected(target);
              }}
              onReschedule={(target) => setRescheduleTarget(target)}
            />
          </li>
        ))}
      </ul>

      <RescheduleDialog
        mode="customer"
        reservation={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(selected)}
        title="Cancel this reservation?"
        description={
          selected
            ? `${selected.room.name} · ${formatDate(selected.reservation_date)} · ${formatTimeRange(
                selected.start_time,
                selected.end_time,
              )}. Cancelling frees the slot immediately and can't be undone.`
            : ""
        }
        confirmLabel="Cancel reservation"
        cancelLabel="Keep reservation"
        busy={busy}
        error={dialogError}
        onConfirm={() => void handleConfirmCancel()}
        onClose={() => {
          if (busy) return;
          setSelected(null);
          setDialogError(null);
        }}
      />
    </>
  );
}

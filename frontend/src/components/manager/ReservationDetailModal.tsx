import { useState, type ReactNode } from "react";
import { Ban, CalendarClock, MapPin, UserRound } from "lucide-react";

import { getApiError } from "@/api/client";
import { RescheduleDialog } from "@/components/reservations/RescheduleDialog";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import {
  cancelAdminReservationRequest,
  refreshManagerCaches,
  useAdminReservation,
} from "@/hooks/useAdmin";
import { formatDate, formatDateTime, formatPrice, formatTimeRange } from "@/lib/format";
import type { AdminReservation } from "@/types/api";
import { ReservationStatusBadge } from "./ReservationStatusBadge";

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold text-foreground sm:text-right">{children}</dd>
    </div>
  );
}

function ineligibleReason(reservation: AdminReservation): string | null {
  if (reservation.status === "CANCELLED") return "This reservation has already been cancelled.";
  if (reservation.status === "COMPLETED") return "Completed reservations cannot be cancelled.";
  if (!reservation.can_cancel) {
    return "This session has already started and can no longer be cancelled.";
  }
  return null;
}

interface ReservationDetailModalProps {
  reservationId: number | null;
  onClose: () => void;
}

export function ReservationDetailModal({ reservationId, onClose }: ReservationDetailModalProps) {
  const detail = useAdminReservation(reservationId);
  const { pushToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);

  const reservation = detail.data;

  function closeAll() {
    setConfirmOpen(false);
    setCancelError(null);
    setRescheduleOpen(false);
    onClose();
  }

  async function handleCancel() {
    if (!reservation || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelAdminReservationRequest(reservation.id);
      await refreshManagerCaches();
      await detail.mutate();
      setConfirmOpen(false);
      pushToast({
        variant: "success",
        title: "Reservation cancelled",
        description: `${reservation.customer.full_name}'s booking for ${reservation.room.name} was cancelled.`,
      });
    } catch (error) {
      setCancelError(getApiError(error, "The reservation could not be cancelled.").message);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <>
      <Modal
        open={reservationId !== null}
        title="Reservation details"
        description={
          reservation
            ? `Booking #${reservation.id} · ${reservation.customer.full_name}`
            : "Loading booking information."
        }
        onClose={closeAll}
        size="lg"
        dismissible={!cancelling}
      >
        {detail.isLoading ? (
          <div className="space-y-3" role="status" aria-label="Loading reservation details">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-5/6" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : detail.error ? (
          <ErrorState
            title="We couldn't load this reservation"
            message={getApiError(detail.error).message}
            onRetry={() => void detail.mutate()}
          />
        ) : reservation ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface p-4">
              <div>
                <p className="flex items-center gap-2 font-semibold text-foreground">
                  <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
                  {formatDate(reservation.reservation_date)} ·{" "}
                  {formatTimeRange(reservation.start_time, reservation.end_time)}
                </p>
                <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                  <MapPin className="size-4" aria-hidden="true" />
                  {reservation.room.name} · {reservation.room.location} · capacity{" "}
                  {reservation.room.capacity}
                </p>
              </div>
              <ReservationStatusBadge status={reservation.status} />
            </div>

            <dl>
              <DetailRow label="Customer">
                <span className="inline-flex items-center gap-2">
                  <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
                  {reservation.customer.full_name}
                </span>
                <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
                  {reservation.customer.email}
                </span>
              </DetailRow>
              <DetailRow label="Created">{formatDateTime(reservation.created_at)}</DetailRow>
              {reservation.cancelled_at ? (
                <DetailRow label="Cancelled">{formatDateTime(reservation.cancelled_at)}</DetailRow>
              ) : null}
              <DetailRow label="Base price">
                <span className="tabular-nums">{formatPrice(reservation.base_price)}</span>
              </DetailRow>
              <DetailRow label="Discount">
                <span className="tabular-nums">
                  {reservation.discount_percentage > 0
                    ? `${reservation.discount_percentage}% (−${formatPrice(reservation.discount_amount)})`
                    : "None"}
                </span>
              </DetailRow>
              <DetailRow label="Total charged">
                <span className="font-display text-lg tabular-nums">
                  {formatPrice(reservation.final_price)}
                </span>
              </DetailRow>
            </dl>

            {ineligibleReason(reservation) ? (
              <p className="flex items-start gap-2 rounded-2xl border border-border bg-surface p-3 text-sm text-muted-foreground">
                <Ban className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {ineligibleReason(reservation)}
              </p>
            ) : (
              <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  {reservation.can_reschedule
                    ? "Move this session to a new date or time, or cancel it to release the room."
                    : "Cancelling releases the room for other customers. This cannot be undone."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {reservation.can_reschedule ? (
                    <Button variant="outline" size="sm" onClick={() => setRescheduleOpen(true)}>
                      <CalendarClock className="size-4" aria-hidden="true" />
                      Reschedule
                    </Button>
                  ) : null}
                  <Button
                    variant="dark"
                    size="sm"
                    onClick={() => {
                      setCancelError(null);
                      setConfirmOpen(true);
                    }}
                  >
                    Cancel reservation
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <RescheduleDialog
        mode="manager"
        reservation={
          rescheduleOpen && reservation
            ? {
                id: reservation.id,
                reservation_date: reservation.reservation_date,
                start_time: reservation.start_time,
                end_time: reservation.end_time,
                room: { name: reservation.room.name },
              }
            : null
        }
        onClose={() => setRescheduleOpen(false)}
        onRescheduled={async () => {
          await detail.mutate();
        }}
      />

      <ConfirmDialog
        open={confirmOpen && reservation !== null}
        title="Cancel this reservation?"
        description={
          reservation
            ? `${reservation.customer.full_name}'s session in ${reservation.room.name} on ${formatDate(reservation.reservation_date)} (${formatTimeRange(reservation.start_time, reservation.end_time)}) will be cancelled and the room reopened.`
            : ""
        }
        confirmLabel="Cancel reservation"
        cancelLabel="Keep reservation"
        busy={cancelling}
        error={cancelError}
        onConfirm={() => void handleCancel()}
        onClose={() => {
          if (cancelling) return;
          setConfirmOpen(false);
          setCancelError(null);
        }}
      />
    </>
  );
}

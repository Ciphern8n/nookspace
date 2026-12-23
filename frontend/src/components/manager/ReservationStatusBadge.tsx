import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { ReservationStatus } from "@/types/api";

const STATUS_TONE: Record<ReservationStatus, BadgeTone> = {
  CONFIRMED: "accent",
  COMPLETED: "outline",
  CANCELLED: "muted",
};

const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{RESERVATION_STATUS_LABEL[status]}</Badge>;
}

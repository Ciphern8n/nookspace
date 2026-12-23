import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { getApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  createClosureRequest,
  refreshManagerCaches,
  updateClosureRequest,
} from "@/hooks/useAdmin";
import { formatDate, todayISO } from "@/lib/format";
import type { Room, RoomClosure } from "@/types/api";

type FieldErrors = Partial<Record<"room_id" | "date" | "reason", string>>;

interface ClosureFormModalProps {
  closure: RoomClosure | null;
  rooms: Room[];
  onClose: () => void;
}

export function ClosureFormModal({ closure, rooms, onClose }: ClosureFormModalProps) {
  const [roomId, setRoomId] = useState<string>(
    closure ? String(closure.room_id) : rooms.find((room) => room.is_active)?.id.toString() ?? "",
  );
  const [date, setDate] = useState(closure?.date ?? "");
  const [reason, setReason] = useState(closure?.reason ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { pushToast } = useToast();

  const dateChanged = !closure || date !== closure.date;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const nextErrors: FieldErrors = {};
    if (!closure && !roomId) nextErrors.room_id = "Choose a room.";
    if (!date) nextErrors.date = "Choose a closure date.";
    else if (dateChanged && date < todayISO()) {
      nextErrors.date = "Choose today or a later date.";
    }
    const cleanReason = reason.trim().replace(/\s+/g, " ");
    if (cleanReason.length > 255) nextErrors.reason = "Keep the reason to 255 characters or fewer.";
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      if (closure) {
        await updateClosureRequest(closure.id, {
          date,
          reason: cleanReason ? cleanReason : null,
        });
      } else {
        await createClosureRequest({
          room_id: Number(roomId),
          date,
          reason: cleanReason ? cleanReason : null,
        });
      }
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: closure ? "Closure updated" : "Closure scheduled",
        description: `${closure ? closure.room.name : rooms.find((room) => String(room.id) === roomId)?.name ?? "Room"} is closed on ${formatDate(date)}.`,
      });
      onClose();
    } catch (error) {
      const apiError = getApiError(error, "The closure could not be saved.");
      const fieldErrors: FieldErrors = {};
      for (const field of apiError.fields) {
        if (field.field === "room_id" || field.field === "date" || field.field === "reason") {
          fieldErrors[field.field] = field.message;
        }
      }
      setErrors(fieldErrors);
      setFormError(apiError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={closure ? "Edit closure" : "Schedule closure"}
      description={
        closure
          ? "Update the date or reason. A closure cannot be moved onto a date that still has confirmed reservations."
          : "Close a room for one day. Dates with confirmed reservations are rejected until those bookings are cancelled."
      }
      onClose={onClose}
      dismissible={!saving}
    >
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
        {formError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-primary/20 bg-surface p-3 text-sm font-medium text-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {formError}
          </p>
        ) : null}

        <Select
          label="Room"
          required
          value={roomId}
          onChange={(event) => {
            setRoomId(event.target.value);
            setErrors((previous) => ({ ...previous, room_id: undefined }));
          }}
          error={errors.room_id}
          disabled={closure !== null}
          hint={
            closure
              ? "To close a different room, remove this closure and schedule a new one."
              : undefined
          }
        >
          <option value="">Choose a room</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
              {room.is_active ? "" : " (inactive)"}
            </option>
          ))}
        </Select>

        <Input
          label="Date"
          required
          type="date"
          min={closure && !dateChanged ? undefined : todayISO()}
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setErrors((previous) => ({ ...previous, date: undefined }));
          }}
          error={errors.date}
        />

        <Textarea
          label="Reason"
          rows={3}
          maxLength={255}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setErrors((previous) => ({ ...previous, reason: undefined }));
          }}
          error={errors.reason}
          hint="Optional. Shown to customers when a booking is rejected for this date."
          placeholder="e.g. Deep cleaning, repairs, private event"
        />

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="dark" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {saving ? "Saving…" : closure ? "Save changes" : "Schedule closure"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

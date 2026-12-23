import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { getApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { createRoomRequest, refreshManagerCaches, updateRoomRequest } from "@/hooks/useAdmin";
import type { Room, RoomPayload } from "@/types/api";

interface RoomFormValues {
  name: string;
  description: string;
  capacity: string;
  location: string;
  price: string;
  equipment: string;
  isActive: boolean;
  closedOnWeekends: boolean;
  closedOnHolidays: boolean;
}

type FieldErrors = Partial<Record<keyof RoomFormValues, string>>;

const FIELD_MAP: Record<string, keyof RoomFormValues> = {
  name: "name",
  description: "description",
  capacity: "capacity",
  location: "location",
  base_hourly_price: "price",
  equipment: "equipment",
};

function initialValues(room: Room | null): RoomFormValues {
  return {
    name: room?.name ?? "",
    description: room?.description ?? "",
    capacity: room ? String(room.capacity) : "4",
    location: room?.location ?? "",
    price: room ? String(room.base_hourly_price) : "",
    equipment: room?.equipment.join(", ") ?? "",
    isActive: room?.is_active ?? true,
    closedOnWeekends: room?.closed_on_weekends ?? false,
    closedOnHolidays: room?.closed_on_holidays ?? true,
  };
}

function parseEquipment(value: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of value.split(",")) {
    const name = part.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(name);
  }
  return items;
}

function validate(values: RoomFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  if (name.length < 2) errors.name = "Enter a room name of at least 2 characters.";
  else if (name.length > 120) errors.name = "Name must be 120 characters or fewer.";

  const location = values.location.trim();
  if (location.length < 2) errors.location = "Enter a location of at least 2 characters.";
  else if (location.length > 160) errors.location = "Location must be 160 characters or fewer.";

  if (values.description.length > 2000) {
    errors.description = "Description must be 2000 characters or fewer.";
  }

  const capacity = Number(values.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
    errors.capacity = "Capacity must be a whole number between 1 and 200.";
  }

  const price = Number(values.price);
  if (values.price.trim() === "" || !Number.isFinite(price) || price < 0) {
    errors.price = "Enter a price of 0 DA or more.";
  } else if (Math.round(price * 100) !== price * 100) {
    errors.price = "Use at most two decimal places.";
  } else if (price > 99_999_999.99) {
    errors.price = "Price is too large.";
  }

  const equipment = parseEquipment(values.equipment);
  if (equipment.length > 30) errors.equipment = "List 30 pieces of equipment or fewer.";
  if (equipment.some((item) => item.length > 80)) {
    errors.equipment = "Each equipment name must be 80 characters or fewer.";
  }
  return errors;
}

interface RoomFormModalProps {
  room: Room | null;
  onClose: () => void;
}

export function RoomFormModal({ room, onClose }: RoomFormModalProps) {
  const [values, setValues] = useState<RoomFormValues>(() => initialValues(room));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { pushToast } = useToast();

  function setField<K extends keyof RoomFormValues>(key: K, value: RoomFormValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const nextErrors = validate(values);
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    const payload: RoomPayload = {
      name: values.name.trim().replace(/\s+/g, " "),
      description: values.description.trim(),
      capacity: Number(values.capacity),
      location: values.location.trim().replace(/\s+/g, " "),
      base_hourly_price: Number(values.price),
      is_active: values.isActive,
      closed_on_weekends: values.closedOnWeekends,
      closed_on_holidays: values.closedOnHolidays,
      equipment: parseEquipment(values.equipment),
    };

    setSaving(true);
    try {
      if (room) {
        await updateRoomRequest(room.id, payload);
      } else {
        await createRoomRequest(payload);
      }
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: room ? "Room updated" : "Room created",
        description: `${payload.name} is saved and ${payload.is_active ? "bookable" : "inactive"}.`,
      });
      onClose();
    } catch (error) {
      const apiError = getApiError(error, "The room could not be saved.");
      const fieldErrors: FieldErrors = {};
      for (const field of apiError.fields) {
        const key = FIELD_MAP[field.field];
        if (key) fieldErrors[key] = field.message;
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
      title={room ? "Edit room" : "New room"}
      description={
        room
          ? "Update pricing, capacity, equipment, or booking calendar rules."
          : "Add a bookable space to the NookSpace catalogue."
      }
      onClose={onClose}
      size="lg"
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Name"
            required
            value={values.name}
            onChange={(event) => setField("name", event.target.value)}
            error={errors.name}
            maxLength={120}
            placeholder="e.g. Atlas Studio"
          />
          <Input
            label="Location"
            required
            value={values.location}
            onChange={(event) => setField("location", event.target.value)}
            error={errors.location}
            maxLength={160}
            placeholder="e.g. Algiers Centre"
          />
          <Input
            label="Capacity"
            required
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            value={values.capacity}
            onChange={(event) => setField("capacity", event.target.value)}
            error={errors.capacity}
          />
          <Input
            label="Hourly price (DA)"
            required
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={values.price}
            onChange={(event) => setField("price", event.target.value)}
            error={errors.price}
            placeholder="1500"
          />
        </div>

        <Textarea
          label="Description"
          rows={3}
          value={values.description}
          onChange={(event) => setField("description", event.target.value)}
          error={errors.description}
          hint="Shown on the public room page. Optional."
          maxLength={2000}
        />

        <Input
          label="Equipment"
          value={values.equipment}
          onChange={(event) => setField("equipment", event.target.value)}
          error={errors.equipment}
          hint="Comma-separated, e.g. Wi-Fi, Whiteboard, Projector."
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Availability</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <Checkbox
              label="Active and bookable"
              hint="Inactive rooms stay hidden from customers."
              checked={values.isActive}
              onChange={(checked) => setField("isActive", checked)}
              disabled={saving}
            />
            <Checkbox
              label="Closed on weekends"
              hint="Friday and Saturday in Algeria."
              checked={values.closedOnWeekends}
              onChange={(checked) => setField("closedOnWeekends", checked)}
              disabled={saving}
            />
            <Checkbox
              label="Closed on public holidays"
              hint="Uses active Algerian holidays."
              checked={values.closedOnHolidays}
              onChange={(checked) => setField("closedOnHolidays", checked)}
              disabled={saving}
            />
          </div>
        </fieldset>

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="dark" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {saving ? "Saving…" : room ? "Save changes" : "Create room"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

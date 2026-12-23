import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { getApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  createHolidayRequest,
  refreshManagerCaches,
  updateHolidayRequest,
} from "@/hooks/useAdmin";
import type { Holiday } from "@/types/api";

type FieldErrors = Partial<Record<"date" | "name", string>>;

interface HolidayFormModalProps {
  holiday: Holiday | null;
  onClose: () => void;
}

export function HolidayFormModal({ holiday, onClose }: HolidayFormModalProps) {
  const [date, setDate] = useState(holiday?.date ?? "");
  const [name, setName] = useState(holiday?.name ?? "");
  const [isActive, setIsActive] = useState(holiday?.is_active ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { pushToast } = useToast();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const nextErrors: FieldErrors = {};
    const cleanName = name.trim().replace(/\s+/g, " ");
    if (!date) nextErrors.date = "Choose a holiday date.";
    if (cleanName.length < 2) nextErrors.name = "Enter a holiday name of at least 2 characters.";
    else if (cleanName.length > 160) nextErrors.name = "Name must be 160 characters or fewer.";
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      if (holiday) {
        await updateHolidayRequest(holiday.id, { name: cleanName, is_active: isActive });
      } else {
        await createHolidayRequest({ date, name: cleanName, country: "DZ" });
      }
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: holiday ? "Holiday updated" : "Holiday added",
        description: `${cleanName} is now part of the Algerian holiday calendar.`,
      });
      onClose();
    } catch (error) {
      const apiError = getApiError(error, "The holiday could not be saved.");
      const fieldErrors: FieldErrors = {};
      for (const field of apiError.fields) {
        if (field.field === "date" || field.field === "name") {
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
      title={holiday ? "Edit holiday" : "New holiday"}
      description={
        holiday
          ? "Rename the holiday or archive it to stop closing rooms on that date."
          : "Add an Algerian public holiday. Rooms marked as closed on holidays will reject bookings for this date."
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

        <Input
          label="Date"
          required
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setErrors((previous) => ({ ...previous, date: undefined }));
          }}
          error={errors.date}
          disabled={holiday !== null}
          hint={
            holiday
              ? "The date of an existing holiday cannot be changed. Create a new holiday or archive this one."
              : undefined
          }
        />
        <Input
          label="Name"
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setErrors((previous) => ({ ...previous, name: undefined }));
          }}
          error={errors.name}
          maxLength={160}
          placeholder="e.g. Eid al-Fitr"
        />

        {holiday ? (
          <Checkbox
            label="Active holiday"
            hint="Archived holidays stay in the list but no longer close rooms for booking."
            checked={isActive}
            onChange={setIsActive}
            disabled={saving}
          />
        ) : (
          <p className="rounded-2xl bg-surface p-3 text-sm text-muted-foreground">
            Country is fixed to Algeria (DZ). New holidays are active immediately.
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="dark" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {saving ? "Saving…" : holiday ? "Save changes" : "Create holiday"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

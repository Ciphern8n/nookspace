import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { GraduationCap, Loader2, RotateCcw, SearchX, SlidersHorizontal } from "lucide-react";

import { getApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { RoomCard } from "@/components/ui/RoomCard";
import { RoomCardSkeleton } from "@/components/ui/RoomCardSkeleton";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useAvailability, useRooms } from "@/hooks/useRooms";
import { formatDate, formatTimeRange, nextWorkingDateISO, pluralize, todayISO } from "@/lib/format";
import { validateBookingValues } from "@/lib/validation";
import { useAuthStore } from "@/stores/authStore";
import type { AvailabilityParams } from "@/types/api";

interface FilterDraft {
  date: string;
  startTime: string;
  endTime: string;
  capacity: string;
  location: string;
  search: string;
  equipment: string[];
}

const CAPACITY_OPTIONS = [1, 2, 3, 4, 6, 8, 10];

function defaultDraft(): FilterDraft {
  return {
    date: nextWorkingDateISO(1),
    startTime: "09:00",
    endTime: "11:00",
    capacity: "",
    location: "",
    search: "",
    equipment: [],
  };
}

function toParams(draft: FilterDraft): AvailabilityParams {
  const capacity = Number(draft.capacity);
  return {
    date: draft.date,
    start_time: draft.startTime,
    end_time: draft.endTime,
    min_capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : undefined,
    equipment: draft.equipment.length > 0 ? draft.equipment.join(",") : undefined,
    location: draft.location || undefined,
    search: draft.search.trim() || undefined,
  };
}

const FIELD_IDS: Record<string, string> = {
  date: "filter-date",
  startTime: "filter-start",
  endTime: "filter-end",
};

export function RoomsPage() {
  const [draft, setDraft] = useState<FilterDraft>(defaultDraft);
  const [appliedDraft, setAppliedDraft] = useState<FilterDraft>(defaultDraft);
  const [showValidation, setShowValidation] = useState(false);

  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const params = useMemo(() => toParams(appliedDraft), [appliedDraft]);
  const { data, error, isLoading, isValidating, mutate } = useAvailability(params);
  const catalogue = useRooms();
  const clientErrors = validateBookingValues(draft);

  const equipmentOptions = useMemo(() => {
    const rooms = catalogue.data ?? [];
    return Array.from(new Set(rooms.flatMap((room) => room.equipment))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [catalogue.data]);

  const locations = useMemo(() => {
    const rooms = catalogue.data ?? [];
    return Array.from(new Set(rooms.map((room) => room.location))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [catalogue.data]);

  function updateField<K extends keyof FilterDraft>(key: K, value: FilterDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  function toggleEquipment(name: string, checked: boolean) {
    setDraft((previous) => ({
      ...previous,
      equipment: checked
        ? [...previous.equipment, name]
        : previous.equipment.filter((item) => item !== name),
    }));
  }

  function resetFilters() {
    const fresh = defaultDraft();
    setDraft(fresh);
    setAppliedDraft(fresh);
    setShowValidation(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.keys(clientErrors).length > 0) {
      setShowValidation(true);
      const firstInvalid = ["date", "startTime", "endTime"].find(
        (key) => clientErrors[key as keyof typeof clientErrors],
      );
      const targetId = firstInvalid ? FIELD_IDS[firstInvalid] : undefined;
      if (targetId) window.setTimeout(() => document.getElementById(targetId)?.focus(), 0);
      return;
    }
    setShowValidation(false);
    setAppliedDraft({ ...draft, equipment: [...draft.equipment] });
  }

  const summaryDate = formatDate(appliedDraft.date);
  const summaryTime = formatTimeRange(appliedDraft.startTime, appliedDraft.endTime);
  const filtered =
    appliedDraft.capacity !== "" ||
    appliedDraft.location !== "" ||
    appliedDraft.search.trim() !== "" ||
    appliedDraft.equipment.length > 0;

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-9 md:py-11">
          <p className="eyebrow">Spaces</p>
          <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="display-lg">Find a space that fits your focus.</h1>
              <p className="mt-4 text-base leading-7 text-muted-foreground">
                Tell us when you need a room and how you&apos;ll use it. We check live bookings,
                closures and holidays so every result is ready to reserve.
              </p>
            </div>
            <p className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex">
              <span className="flex size-9 items-center justify-center rounded-xl bg-background text-foreground">
                <SlidersHorizontal className="size-4" aria-hidden="true" />
              </span>
              Live availability · server-checked
            </p>
          </div>
        </div>
      </section>

      <section className="shell py-10 md:py-12">
        <div className="grid gap-8 md:grid-cols-[17rem_minmax(0,1fr)] md:items-start lg:grid-cols-[19rem_minmax(0,1fr)]">
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="Search available rooms"
            className="rounded-3xl border border-border bg-background p-5 shadow-card md:sticky md:top-24"
          >
            <h2 className="font-display text-lg font-bold">Search filters</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Refine by time, guests and equipment.
            </p>

            <div className="mt-5 space-y-4">
              <Input
                id="filter-date"
                label="Date"
                type="date"
                min={todayISO()}
                value={draft.date}
                onChange={(event) => updateField("date", event.target.value)}
                error={showValidation ? clientErrors.date : undefined}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  id="filter-start"
                  label="Start"
                  type="time"
                  step={1800}
                  value={draft.startTime}
                  onChange={(event) => updateField("startTime", event.target.value)}
                  error={showValidation ? clientErrors.startTime : undefined}
                  required
                />
                <Input
                  id="filter-end"
                  label="End"
                  type="time"
                  step={1800}
                  value={draft.endTime}
                  onChange={(event) => updateField("endTime", event.target.value)}
                  error={showValidation ? clientErrors.endTime : undefined}
                  required
                />
              </div>
              <Select
                id="filter-capacity"
                label="Guests"
                value={draft.capacity}
                onChange={(event) => updateField("capacity", event.target.value)}
              >
                <option value="">Any capacity</option>
                {CAPACITY_OPTIONS.map((count) => (
                  <option key={count} value={String(count)}>
                    {count}+ {count === 1 ? "guest" : "guests"}
                  </option>
                ))}
              </Select>
              <Select
                id="filter-location"
                label="Location"
                value={draft.location}
                onChange={(event) => updateField("location", event.target.value)}
              >
                <option value="">All locations</option>
                {locations.map((location) => (
                  <option key={location} value={location}>
                    {location}
                  </option>
                ))}
              </Select>
              <Input
                id="filter-search"
                label="Room name or area"
                type="search"
                placeholder="e.g. Atlas or Hydra"
                value={draft.search}
                onChange={(event) => updateField("search", event.target.value)}
              />

              <fieldset>
                <legend className="text-sm font-medium text-foreground">Equipment</legend>
                <div className="mt-2.5 space-y-2.5">
                  {catalogue.isLoading ? (
                    <div className="space-y-2.5">
                      <Skeleton className="h-6 w-32" />
                      <Skeleton className="h-6 w-40" />
                      <Skeleton className="h-6 w-36" />
                    </div>
                  ) : equipmentOptions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Equipment filters appear once spaces are listed.
                    </p>
                  ) : (
                    equipmentOptions.map((item) => (
                      <label
                        key={item}
                        className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground"
                      >
                        <input
                          type="checkbox"
                          className="size-4 rounded border-border accent-accent"
                          checked={draft.equipment.includes(item)}
                          onChange={(event) => toggleEquipment(item, event.target.checked)}
                        />
                        {item}
                      </label>
                    ))
                  )}
                </div>
              </fieldset>

              <div className="flex gap-2 pt-1">
                <Button type="submit" className="flex-1">
                  Show rooms
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Reset filters"
                  title="Reset filters"
                  onClick={resetFilters}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </form>

          <div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Showing spaces for</p>
                <h2 className="mt-1 font-display text-2xl font-bold">
                  {summaryDate} · {summaryTime}
                </h2>
                <p className="mt-1.5 text-sm text-muted-foreground" aria-live="polite">
                  {isLoading
                    ? "Checking live availability…"
                    : isValidating
                      ? "Updating availability…"
                      : data
                        ? `${pluralize(data.length, "space")} available${
                            filtered ? ` with your current filters` : ""
                          }.`
                        : ""}
                </p>
              </div>
              {isValidating && !isLoading ? (
                <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Checking…
                </span>
              ) : null}
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3 text-sm leading-6 text-foreground">
              <GraduationCap className="mt-1 size-4 shrink-0" aria-hidden="true" />
              {user?.university_email_verified ? (
                <span>
                  Your verified university email discount is applied automatically to every result.
                </span>
              ) : token ? (
                <span>
                  Want 30% off eligible bookings?{" "}
                  <Link
                    to="/profile"
                    className="font-semibold underline decoration-accent decoration-2 underline-offset-4"
                  >
                    Verify your university email
                  </Link>{" "}
                  in your profile.
                </span>
              ) : (
                <span>
                  The 08:00–11:00 off-peak discount is already included.{" "}
                  <Link
                    to="/login"
                    state={{ from: "/rooms" }}
                    className="font-semibold underline decoration-accent decoration-2 underline-offset-4"
                  >
                    Sign in
                  </Link>{" "}
                  with a verified university email to unlock the student discount too.
                </span>
              )}
            </div>

            {isLoading ? (
              <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((item) => (
                  <RoomCardSkeleton key={item} />
                ))}
              </div>
            ) : error ? (
              <ErrorState
                className="mt-6"
                title="We couldn't check availability"
                message={getApiError(error).message}
                onRetry={() => void mutate()}
              />
            ) : data && data.length > 0 ? (
              <ul className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {data.map(({ room, price }) => (
                  <li key={room.id} className="h-full">
                    <RoomCard
                      room={room}
                      price={price}
                      slotLabel={`${formatDate(appliedDraft.date, { short: true })} · ${formatTimeRange(
                        appliedDraft.startTime,
                        appliedDraft.endTime,
                      )}`}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                className="mt-6"
                icon={<SearchX className="size-5" aria-hidden="true" />}
                title="No spaces match this search"
                description="Try a different time window, lower the guest count, or remove an equipment filter. Remember that some rooms close on Fridays, Saturdays and public holidays."
                action={
                  <Button variant="outline" onClick={resetFilters}>
                    <RotateCcw className="size-4" aria-hidden="true" />
                    Reset filters
                  </Button>
                }
              />
            )}
          </div>
        </div>
      </section>
    </>
  );
}

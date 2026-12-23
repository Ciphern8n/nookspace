import { useMemo, useState } from "react";
import { CalendarOff, CalendarPlus, Pencil, RefreshCw, RotateCcw, Archive } from "lucide-react";

import { getApiError } from "@/api/client";
import { HolidayFormModal } from "@/components/manager/HolidayFormModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { refreshManagerCaches, updateHolidayRequest, useAdminHolidays } from "@/hooks/useAdmin";
import { formatDate, pluralize } from "@/lib/format";
import type { Holiday } from "@/types/api";

type ArchiveFilter = "all" | "active" | "archived";

export function AdminHolidaysPage() {
  const holidaysQuery = useAdminHolidays();
  const { pushToast } = useToast();
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>("all");
  const [formTarget, setFormTarget] = useState<Holiday | "new" | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const holidays = holidaysQuery.data ?? [];
  const years = useMemo(
    () => Array.from(new Set(holidays.map((holiday) => holiday.date.slice(0, 4)))).sort(),
    [holidays],
  );
  const activeCount = holidays.filter((holiday) => holiday.is_active).length;

  const visibleHolidays = holidays.filter((holiday) => {
    if (yearFilter !== "all" && !holiday.date.startsWith(yearFilter)) return false;
    if (archiveFilter === "active" && !holiday.is_active) return false;
    if (archiveFilter === "archived" && holiday.is_active) return false;
    return true;
  });
  const hasFilters = yearFilter !== "all" || archiveFilter !== "all";

  function clearFilters() {
    setYearFilter("all");
    setArchiveFilter("all");
  }

  async function handleToggleActive(holiday: Holiday) {
    if (togglingId !== null) return;
    setTogglingId(holiday.id);
    const nextActive = !holiday.is_active;
    try {
      await updateHolidayRequest(holiday.id, { is_active: nextActive });
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: nextActive ? "Holiday restored" : "Holiday archived",
        description: nextActive
          ? `${holiday.name} closes holiday-observing rooms again.`
          : `${holiday.name} stays on record but no longer blocks bookings.`,
      });
    } catch (error) {
      pushToast({
        variant: "error",
        title: "Could not update the holiday",
        description: getApiError(error).message,
      });
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <section className="shell space-y-6 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {holidaysQuery.data
            ? `${pluralize(holidays.length, "holiday")} · ${activeCount} active · ${holidays.length - activeCount} archived`
            : "Maintain the Algerian public holiday calendar."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void holidaysQuery.mutate()}
            disabled={holidaysQuery.isValidating}
          >
            <RefreshCw
              className={holidaysQuery.isValidating ? "size-4 animate-spin" : "size-4"}
              aria-hidden="true"
            />
            {holidaysQuery.isValidating ? "Refreshing…" : "Refresh"}
          </Button>
          <Button variant="dark" size="sm" onClick={() => setFormTarget("new")}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            New holiday
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-3xl border border-border bg-background p-5 shadow-card sm:flex-row sm:items-end">
        <Select
          label="Year"
          value={yearFilter}
          onChange={(event) => setYearFilter(event.target.value)}
          containerClassName="w-full sm:w-44"
        >
          <option value="all">All years</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </Select>
        <Select
          label="Status"
          value={archiveFilter}
          onChange={(event) => setArchiveFilter(event.target.value as ArchiveFilter)}
          containerClassName="w-full sm:w-52"
        >
          <option value="all">All holidays</option>
          <option value="active">Active only</option>
          <option value="archived">Archived only</option>
        </Select>
        {hasFilters ? (
          <Button variant="outline" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {holidaysQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading holidays"
          className="overflow-hidden rounded-3xl border border-border bg-background shadow-card"
        >
          <div className="space-y-4 p-6">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-6">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-5 w-56" />
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="ml-auto h-9 w-44 rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      ) : holidaysQuery.error ? (
        <ErrorState
          title="We couldn't load holidays"
          message={getApiError(holidaysQuery.error).message}
          onRetry={() => void holidaysQuery.mutate()}
        />
      ) : holidays.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="size-5" aria-hidden="true" />}
          title="No holidays on record"
          description="Add Algerian public holidays so rooms that observe holidays close automatically."
          action={
            <Button variant="dark" onClick={() => setFormTarget("new")}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Add a holiday
            </Button>
          }
        />
      ) : visibleHolidays.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="size-5" aria-hidden="true" />}
          title="No holidays match these filters"
          description="Try another year or include archived holidays."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-background shadow-card">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <caption className="sr-only">Algerian public holidays</caption>
            <thead className="border-b border-border bg-surface text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Date
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Holiday
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Source
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Status
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleHolidays.map((holiday) => (
                <tr key={holiday.id} className="align-top">
                  <td className="px-5 py-4 font-medium text-foreground">
                    {formatDate(holiday.date)}
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-medium text-foreground">{holiday.name}</p>
                    <p className="mt-0.5 text-muted-foreground">Algeria ({holiday.country})</p>
                  </td>
                  <td className="px-5 py-4">
                    <Badge tone={holiday.source === "MANAGER" ? "neutral" : "muted"}>
                      {holiday.source === "MANAGER" ? "Manager entry" : "Bundled calendar"}
                    </Badge>
                  </td>
                  <td className="px-5 py-4">
                    <Badge tone={holiday.is_active ? "accent" : "outline"}>
                      {holiday.is_active ? "Active" : "Archived"}
                    </Badge>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setFormTarget(holiday)}
                        aria-label={`Edit ${holiday.name}`}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleToggleActive(holiday)}
                        disabled={togglingId === holiday.id}
                        aria-label={
                          holiday.is_active
                            ? `Archive ${holiday.name}`
                            : `Restore ${holiday.name}`
                        }
                      >
                        {holiday.is_active ? (
                          <Archive className="size-4" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="size-4" aria-hidden="true" />
                        )}
                        {togglingId === holiday.id
                          ? "Saving…"
                          : holiday.is_active
                            ? "Archive"
                            : "Restore"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formTarget !== null ? (
        <HolidayFormModal
          key={formTarget === "new" ? "new" : formTarget.id}
          holiday={formTarget === "new" ? null : formTarget}
          onClose={() => setFormTarget(null)}
        />
      ) : null}
    </section>
  );
}

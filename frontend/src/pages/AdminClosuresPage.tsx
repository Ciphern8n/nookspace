import { useState } from "react";
import { AlertTriangle, DoorClosed, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";

import { getApiError } from "@/api/client";
import { ClosureFormModal } from "@/components/manager/ClosureFormModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Select } from "@/components/ui/FormControls";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import {
  deleteClosureRequest,
  refreshManagerCaches,
  useAdminClosures,
  useManagerRooms,
} from "@/hooks/useAdmin";
import { formatDate, pluralize, todayISO } from "@/lib/format";
import type { RoomClosure } from "@/types/api";

type ScopeFilter = "upcoming" | "past" | "all";

export function AdminClosuresPage() {
  const closuresQuery = useAdminClosures();
  const roomsQuery = useManagerRooms();
  const { pushToast } = useToast();
  const [scope, setScope] = useState<ScopeFilter>("upcoming");
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [formTarget, setFormTarget] = useState<RoomClosure | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoomClosure | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const closures = closuresQuery.data ?? [];
  const rooms = roomsQuery.data ?? [];
  const today = todayISO();
  const upcomingCount = closures.filter((closure) => closure.date >= today).length;
  const visibleClosures = closures.filter((closure) => {
    if (scope === "upcoming" && closure.date < today) return false;
    if (scope === "past" && closure.date >= today) return false;
    if (roomFilter !== "all" && String(closure.room_id) !== roomFilter) return false;
    return true;
  });
  const hasFilters = scope !== "upcoming" || roomFilter !== "all";

  function clearFilters() {
    setScope("upcoming");
    setRoomFilter("all");
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteClosureRequest(deleteTarget.id);
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: "Closure removed",
        description: `${deleteTarget.room.name} is bookable again on ${formatDate(deleteTarget.date)}.`,
      });
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(getApiError(error, "The closure could not be removed.").message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="shell space-y-6 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {closuresQuery.data
            ? `${pluralize(closures.length, "closure")} · ${upcomingCount} upcoming · ${closures.length - upcomingCount} past`
            : "Schedule and review single-day room closures."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void closuresQuery.mutate()}
            disabled={closuresQuery.isValidating}
          >
            <RefreshCw
              className={closuresQuery.isValidating ? "size-4 animate-spin" : "size-4"}
              aria-hidden="true"
            />
            {closuresQuery.isValidating ? "Refreshing…" : "Refresh"}
          </Button>
          <Button
            variant="dark"
            size="sm"
            onClick={() => setFormTarget("new")}
            disabled={rooms.length === 0}
          >
            <Plus className="size-4" aria-hidden="true" />
            Schedule closure
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-3xl border border-border bg-background p-5 shadow-card sm:flex-row sm:items-end">
        <Select
          label="Timeframe"
          value={scope}
          onChange={(event) => setScope(event.target.value as ScopeFilter)}
          containerClassName="w-full sm:w-48"
        >
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
          <option value="all">All dates</option>
        </Select>
        <Select
          label="Room"
          value={roomFilter}
          onChange={(event) => setRoomFilter(event.target.value)}
          containerClassName="w-full sm:w-64"
        >
          <option value="all">All rooms</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
              {room.is_active ? "" : " (inactive)"}
            </option>
          ))}
        </Select>
        {hasFilters ? (
          <Button variant="outline" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {closuresQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading closures"
          className="overflow-hidden rounded-3xl border border-border bg-background shadow-card"
        >
          <div className="space-y-4 p-6">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-6">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-48" />
                <Skeleton className="ml-auto h-9 w-40 rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      ) : closuresQuery.error ? (
        <ErrorState
          title="We couldn't load closures"
          message={getApiError(closuresQuery.error).message}
          onRetry={() => void closuresQuery.mutate()}
        />
      ) : closures.length === 0 ? (
        <EmptyState
          icon={<DoorClosed className="size-5" aria-hidden="true" />}
          title="No room closures scheduled"
          description={
            rooms.length === 0
              ? "Create a room first, then schedule any maintenance or event days it should be closed."
              : "Schedule a single-day closure for maintenance, repairs, or private events. Dates with confirmed reservations are protected."
          }
          action={
            rooms.length > 0 ? (
              <Button variant="dark" onClick={() => setFormTarget("new")}>
                <Plus className="size-4" aria-hidden="true" />
                Schedule closure
              </Button>
            ) : undefined
          }
        />
      ) : visibleClosures.length === 0 ? (
        <EmptyState
          icon={<DoorClosed className="size-5" aria-hidden="true" />}
          title="No closures match these filters"
          description="Try a different room or timeframe."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-background shadow-card">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <caption className="sr-only">Scheduled room closures</caption>
            <thead className="border-b border-border bg-surface text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Room
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Date
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Reason
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Bookings
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleClosures.map((closure) => (
                <tr key={closure.id} className="align-top">
                  <td className="px-5 py-4">
                    <p className="font-medium text-foreground">{closure.room.name}</p>
                    <p className="mt-0.5 text-muted-foreground">{closure.room.location}</p>
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-medium text-foreground">{formatDate(closure.date)}</p>
                    {closure.date < today ? (
                      <p className="mt-0.5 text-muted-foreground">Past</p>
                    ) : null}
                  </td>
                  <td className="px-5 py-4 text-foreground">
                    {closure.reason ?? (
                      <span className="text-muted-foreground">No reason given</span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {closure.confirmed_reservations > 0 ? (
                      <Badge tone="outline">
                        <AlertTriangle className="size-3.5" aria-hidden="true" />
                        {closure.confirmed_reservations} confirmed
                      </Badge>
                    ) : (
                      <Badge tone="muted">No bookings</Badge>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setFormTarget(closure)}
                        aria-label={`Edit closure for ${closure.room.name} on ${closure.date}`}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(closure);
                        }}
                        aria-label={`Remove closure for ${closure.room.name} on ${closure.date}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Remove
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
        <ClosureFormModal
          key={formTarget === "new" ? "new" : formTarget.id}
          closure={formTarget === "new" ? null : formTarget}
          rooms={rooms}
          onClose={() => setFormTarget(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `Remove closure on ${deleteTarget.date}?` : "Remove closure?"}
        description={
          deleteTarget
            ? `${deleteTarget.room.name} will be bookable again on ${formatDate(deleteTarget.date)}. Existing reservations are not changed.${
                deleteTarget.confirmed_reservations > 0
                  ? ` This closure overlaps ${deleteTarget.confirmed_reservations} confirmed reservation(s); review them before removing it.`
                  : ""
              }`
            : ""
        }
        confirmLabel="Remove closure"
        cancelLabel="Keep closure"
        busyLabel="Removing…"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
      />
    </section>
  );
}

import { useState } from "react";
import {
  Building2,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  SearchX,
  Trash2,
} from "lucide-react";

import { getApiError } from "@/api/client";
import { RoomFormModal } from "@/components/manager/RoomFormModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import {
  deleteRoomRequest,
  refreshManagerCaches,
  updateRoomRequest,
  useManagerRooms,
} from "@/hooks/useAdmin";
import { formatPrice, pluralize } from "@/lib/format";
import type { Room } from "@/types/api";

type StatusFilter = "all" | "active" | "inactive";

export function AdminRoomsPage() {
  const roomsQuery = useManagerRooms();
  const { pushToast } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [formTarget, setFormTarget] = useState<Room | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const rooms = roomsQuery.data ?? [];
  const activeCount = rooms.filter((room) => room.is_active).length;
  const term = search.trim().toLowerCase();
  const visibleRooms = rooms.filter((room) => {
    if (statusFilter === "active" && !room.is_active) return false;
    if (statusFilter === "inactive" && room.is_active) return false;
    if (!term) return true;
    return (
      room.name.toLowerCase().includes(term) || room.location.toLowerCase().includes(term)
    );
  });
  const hasFilters = Boolean(term || statusFilter !== "all");

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
  }

  async function handleToggleActive(room: Room) {
    if (togglingId !== null) return;
    setTogglingId(room.id);
    const nextActive = !room.is_active;
    try {
      await updateRoomRequest(room.id, { is_active: nextActive });
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: nextActive ? "Room activated" : "Room deactivated",
        description: nextActive
          ? `${room.name} is visible and bookable again.`
          : `${room.name} is hidden from customers; existing reservations stay intact.`,
      });
    } catch (error) {
      pushToast({
        variant: "error",
        title: "Could not update the room",
        description: getApiError(error).message,
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const outcome = await deleteRoomRequest(deleteTarget.id);
      await refreshManagerCaches();
      pushToast({
        variant: "success",
        title: outcome === "deleted" ? "Room permanently deleted" : "Room deactivated",
        description:
          outcome === "deleted"
            ? `${deleteTarget.name} had no reservation history and was removed.`
            : `${deleteTarget.name} has reservation history, so it was deactivated to keep past bookings intact.`,
      });
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(getApiError(error, "The room could not be deleted.").message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="shell space-y-6 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {roomsQuery.data
            ? `${pluralize(rooms.length, "room")} · ${activeCount} active · ${rooms.length - activeCount} inactive`
            : "Manage the NookSpace room catalogue."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void roomsQuery.mutate()}
            disabled={roomsQuery.isValidating}
          >
            <RefreshCw
              className={roomsQuery.isValidating ? "size-4 animate-spin" : "size-4"}
              aria-hidden="true"
            />
            {roomsQuery.isValidating ? "Refreshing…" : "Refresh"}
          </Button>
          <Button variant="dark" size="sm" onClick={() => setFormTarget("new")}>
            <Plus className="size-4" aria-hidden="true" />
            New room
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-3xl border border-border bg-background p-5 shadow-card sm:flex-row sm:items-end">
        <Input
          label="Search rooms"
          type="search"
          placeholder="Name or location"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          containerClassName="w-full sm:max-w-sm"
        />
        <Select
          label="Status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          containerClassName="w-full sm:w-48"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
      </div>

      {roomsQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading rooms"
          className="overflow-hidden rounded-3xl border border-border bg-background shadow-card"
        >
          <div className="space-y-4 p-6">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-6">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-7 w-20 rounded-full" />
                <Skeleton className="ml-auto h-9 w-40 rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      ) : roomsQuery.error ? (
        <ErrorState
          title="We couldn't load rooms"
          message={getApiError(roomsQuery.error).message}
          onRetry={() => void roomsQuery.mutate()}
        />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={<Building2 className="size-5" aria-hidden="true" />}
          title="No rooms yet"
          description="Create the first bookable space so customers can start reserving sessions."
          action={
            <Button variant="dark" onClick={() => setFormTarget("new")}>
              <Plus className="size-4" aria-hidden="true" />
              Create a room
            </Button>
          }
        />
      ) : visibleRooms.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-5" aria-hidden="true" />}
          title="No rooms match these filters"
          description="Try a different room name, location, or status."
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-background shadow-card">
          <table className="w-full min-w-[64rem] text-left text-sm">
            <caption className="sr-only">All NookSpace rooms and their status</caption>
            <thead className="border-b border-border bg-surface text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Room
                </th>
                <th scope="col" className="whitespace-nowrap px-5 py-3.5 font-medium">
                  Location
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Capacity
                </th>
                <th scope="col" className="whitespace-nowrap px-5 py-3.5 text-right font-medium">
                  Hourly price
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Equipment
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
              {visibleRooms.map((room) => (
                <tr key={room.id} className="align-top">
                  <td className="min-w-56 px-5 py-4">
                    <p className="font-semibold text-foreground">{room.name}</p>
                    {room.description ? (
                      <p
                        className="mt-0.5 line-clamp-1 text-muted-foreground"
                        title={room.description}
                      >
                        {room.description}
                      </p>
                    ) : null}
                    <p className="mt-1 whitespace-nowrap text-muted-foreground">
                      {room.closed_on_weekends ? "Closed weekends" : "Open weekends"} ·{" "}
                      {room.closed_on_holidays ? "Closed holidays" : "Open holidays"}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-foreground">{room.location}</td>
                  <td className="px-5 py-4 tabular-nums text-foreground">{room.capacity}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-right font-semibold tabular-nums text-foreground">
                    {formatPrice(room.base_hourly_price)}
                  </td>
                  <td className="px-5 py-4">
                    {room.equipment.length > 0 ? (
                      <p
                        className="max-w-36 truncate text-foreground"
                        title={room.equipment.join(", ")}
                      >
                        {room.equipment.join(", ")}
                      </p>
                    ) : (
                      <span className="text-muted-foreground">None listed</span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <Badge tone={room.is_active ? "accent" : "outline"}>
                      {room.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setFormTarget(room)}
                        aria-label={`Edit ${room.name}`}
                        title={`Edit ${room.name}`}
                        className="px-2.5"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleToggleActive(room)}
                        disabled={togglingId === room.id}
                        aria-label={
                          room.is_active ? `Deactivate ${room.name}` : `Activate ${room.name}`
                        }
                      >
                        <Power className="size-4" aria-hidden="true" />
                        {togglingId === room.id
                          ? "Saving…"
                          : room.is_active
                            ? "Deactivate"
                            : "Activate"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(room);
                        }}
                        aria-label={`Delete ${room.name}`}
                        title={`Delete ${room.name}`}
                        className="px-2.5 text-foreground hover:bg-surface"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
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
        <RoomFormModal
          key={formTarget === "new" ? "new" : formTarget.id}
          room={formTarget === "new" ? null : formTarget}
          onClose={() => setFormTarget(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : "Delete room?"}
        description={
          deleteTarget
            ? `Rooms with reservation history are deactivated instead of deleted, so every past booking stays intact. Rooms that were never booked are removed permanently. “${deleteTarget.name}” will no longer be bookable either way.`
            : ""
        }
        confirmLabel="Delete room"
        cancelLabel="Keep room"
        busyLabel="Deleting…"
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

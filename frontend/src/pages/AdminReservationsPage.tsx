import { useState, type FormEvent } from "react";
import { CalendarSearch, Eye, RefreshCw } from "lucide-react";

import { getApiError } from "@/api/client";
import { Pagination } from "@/components/manager/Pagination";
import { ReservationDetailModal } from "@/components/manager/ReservationDetailModal";
import { ReservationStatusBadge } from "@/components/manager/ReservationStatusBadge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useAdminReservations, useManagerRooms } from "@/hooks/useAdmin";
import { formatDate, formatPrice, formatTimeRange, pluralize } from "@/lib/format";
import type { ReservationStatus } from "@/types/api";

const PAGE_SIZE = 10;

export function AdminReservationsPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ReservationStatus | "">("");
  const [roomId, setRoomId] = useState<number | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const roomsQuery = useManagerRooms();
  const reservationsQuery = useAdminReservations({
    status,
    room_id: roomId,
    search,
    date_from: dateFrom,
    date_to: dateTo,
    page,
    page_size: PAGE_SIZE,
  });

  const pageData = reservationsQuery.data;
  const hasFilters = Boolean(search || status || roomId !== "" || dateFrom || dateTo);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setStatus("");
    setRoomId("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  return (
    <section className="shell space-y-6 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {pageData
            ? `${pluralize(pageData.total, "reservation")} match the current filters.`
            : "Search and filter every reservation across NookSpace."}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void reservationsQuery.mutate()}
          disabled={reservationsQuery.isValidating}
          className="self-start sm:self-auto"
        >
          <RefreshCw
            className={reservationsQuery.isValidating ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
          {reservationsQuery.isValidating ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      <form
        onSubmit={applySearch}
        aria-label="Filter reservations"
        className="rounded-3xl border border-border bg-background p-5 shadow-card"
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
          <Input
            containerClassName="xl:col-span-2"
            label="Search"
            type="search"
            placeholder="Customer name, email, or room"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={120}
            hint="Matches customer name, customer email, or room name."
          />
          <Select
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ReservationStatus | "");
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
          <Select
            label="Room"
            value={roomId === "" ? "" : String(roomId)}
            onChange={(event) => {
              setRoomId(event.target.value === "" ? "" : Number(event.target.value));
              setPage(1);
            }}
          >
            <option value="">All rooms</option>
            {(roomsQuery.data ?? []).map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
                {room.is_active ? "" : " (inactive)"}
              </option>
            ))}
          </Select>
          <Input
            label="From date"
            type="date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
          />
          <Input
            label="To date"
            type="date"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button type="submit" variant="dark" size="sm">
            Apply search
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clearFilters}
            disabled={!hasFilters && searchInput === ""}
          >
            Clear filters
          </Button>
          {dateFrom && dateTo && dateFrom > dateTo ? (
            <p role="alert" className="text-sm font-medium text-foreground">
              The start date is after the end date, so no reservations will match.
            </p>
          ) : null}
        </div>
      </form>

      {reservationsQuery.isLoading ? (
        <div
          role="status"
          aria-label="Loading reservations"
          className="overflow-hidden rounded-3xl border border-border bg-background shadow-card"
        >
          <div className="space-y-4 p-6">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="flex items-center gap-6">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="ml-auto h-5 w-20" />
              </div>
            ))}
          </div>
        </div>
      ) : reservationsQuery.error ? (
        <ErrorState
          title="We couldn't load reservations"
          message={getApiError(reservationsQuery.error).message}
          onRetry={() => void reservationsQuery.mutate()}
        />
      ) : pageData && pageData.items.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={<CalendarSearch className="size-5" aria-hidden="true" />}
            title="No reservations match these filters"
            description="Try a different customer, room, status, or widen the date range. Only the newest 10 matches are shown per page."
            action={
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<CalendarSearch className="size-5" aria-hidden="true" />}
            title="No reservations yet"
            description="Once customers book rooms, their reservations will be listed here for review and cancellation."
            action={
              <ButtonLink to="/admin/rooms" variant="outline">
                Manage rooms
              </ButtonLink>
            }
          />
        )
      ) : pageData ? (
        <>
          <div className="overflow-x-auto rounded-3xl border border-border bg-background shadow-card">
            <table className="w-full min-w-[58rem] text-left text-sm">
              <caption className="sr-only">
                Reservations matching the current filters, newest reservation date first
              </caption>
              <thead className="border-b border-border bg-surface text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Room
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Total
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageData.items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="px-5 py-4">
                      <p className="font-medium text-foreground">{item.customer.full_name}</p>
                      <p className="mt-0.5 text-muted-foreground">{item.customer.email}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-foreground">{item.room.name}</p>
                      <p className="mt-0.5 text-muted-foreground">{item.room.location}</p>
                    </td>
                    <td className="px-5 py-4 text-foreground">
                      <p>{formatDate(item.reservation_date)}</p>
                      <p className="mt-0.5 tabular-nums text-muted-foreground">
                        {formatTimeRange(item.start_time, item.end_time)}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <ReservationStatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums text-foreground">
                      {formatPrice(item.final_price)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedId(item.id)}
                        aria-label={`View details for reservation ${item.id} by ${item.customer.full_name}`}
                      >
                        <Eye className="size-4" aria-hidden="true" />
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pageData.page}
            pageSize={pageData.page_size}
            total={pageData.total}
            onPageChange={setPage}
          />
        </>
      ) : null}

      <ReservationDetailModal reservationId={selectedId} onClose={() => setSelectedId(null)} />
    </section>
  );
}

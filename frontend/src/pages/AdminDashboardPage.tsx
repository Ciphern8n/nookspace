import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Building2,
  CalendarOff,
  CalendarPlus,
  CalendarX2,
  DoorClosed,
  Gauge,
  RefreshCw,
} from "lucide-react";

import { getApiError } from "@/api/client";
import {
  BookingsTrendChart,
  RoomUtilizationChart,
  StatusDistribution,
  UpcomingLoadChart,
} from "@/components/manager/Charts";
import { ReservationStatusBadge } from "@/components/manager/ReservationStatusBadge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useAdminDashboard, useAdminUsers } from "@/hooks/useAdmin";
import {
  formatDate,
  formatDateTime,
  formatPercent,
  formatPrice,
  formatTimeRange,
  getInitials,
  pluralize,
  roleLabel,
} from "@/lib/format";
import type { AdminActivityKind } from "@/types/api";
import { Badge } from "@/components/ui/Badge";

const ACTIVITY_ICON: Record<AdminActivityKind, ReactNode> = {
  RESERVATION_CREATED: <CalendarPlus className="size-4" aria-hidden="true" />,
  RESERVATION_CANCELLED: <CalendarX2 className="size-4" aria-hidden="true" />,
  CLOSURE_CREATED: <DoorClosed className="size-4" aria-hidden="true" />,
  HOLIDAY_CREATED: <CalendarOff className="size-4" aria-hidden="true" />,
};

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-border bg-background p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-foreground">
            {value}
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-foreground">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{hint}</p>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-8" aria-label="Loading dashboard" role="status">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="rounded-3xl border border-border bg-background p-5 shadow-card">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-3 h-8 w-20" />
            <Skeleton className="mt-4 h-4 w-4/5" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-3xl" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    </div>
  );
}

export function AdminDashboardPage() {
  const dashboard = useAdminDashboard();
  const usersQuery = useAdminUsers(1, 6);
  const stats = dashboard.data;
  const userPage = usersQuery.data;
  const refreshing = dashboard.isValidating || usersQuery.isValidating;

  function refreshAll() {
    void dashboard.mutate();
    void usersQuery.mutate();
  }

  return (
    <section className="shell space-y-8 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Live operational snapshot · refreshed on demand
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink to="/admin/reservations" variant="outline" size="sm">
            Manage reservations
          </ButtonLink>
          <Button variant="outline" size="sm" onClick={refreshAll} disabled={refreshing}>
            <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh data"}
          </Button>
        </div>
      </div>

      {dashboard.isLoading ? (
        <DashboardSkeleton />
      ) : dashboard.error ? (
        <ErrorState
          title="We couldn't load the dashboard"
          message={getApiError(dashboard.error).message}
          onRetry={() => void dashboard.mutate()}
        />
      ) : stats ? (
        <>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Occupancy rate"
              value={formatPercent(stats.occupancy_rate)}
              hint="Booked vs. open hours (08:00–20:00) across active rooms, next 14 days."
              icon={<Gauge className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Upcoming reservations"
              value={String(stats.upcoming_count)}
              hint={`${stats.today_reservations} scheduled today · ${pluralize(stats.active_reservations, "confirmed booking")} in total`}
              icon={<Activity className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Cancellation rate"
              value={formatPercent(stats.cancellation_rate)}
              hint={`${stats.cancelled_reservations} cancelled of ${pluralize(stats.total_reservations, "reservation")}`}
              icon={<CalendarX2 className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Rooms"
              value={`${stats.active_rooms}/${stats.total_rooms}`}
              hint={`${stats.active_rooms} bookable · ${stats.inactive_rooms} inactive · ${stats.total_customers} customers`}
              icon={<Building2 className="size-5" aria-hidden="true" />}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <BookingsTrendChart points={stats.daily_reservations} />
            <UpcomingLoadChart days={stats.upcoming_load} />
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <StatusDistribution stats={stats} />
            </div>
            <div className="lg:col-span-3">
              <RoomUtilizationChart items={stats.room_utilization} />
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <section>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-foreground">
                    Upcoming reservations
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    The next confirmed sessions, soonest first.
                  </p>
                </div>
                <Link
                  to="/admin/reservations"
                  className="shrink-0 text-sm font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4 hover:decoration-foreground"
                >
                  View all
                </Link>
              </div>
              <div className="mt-4">
                {stats.upcoming_reservations.length === 0 ? (
                  <EmptyState
                    icon={<CalendarPlus className="size-5" aria-hidden="true" />}
                    title="No upcoming sessions"
                    description="Confirmed reservations will appear here as customers book rooms."
                    action={
                      <ButtonLink to="/admin/rooms" variant="outline" size="sm">
                        Manage rooms
                      </ButtonLink>
                    }
                  />
                ) : (
                  <div className="overflow-hidden rounded-3xl border border-border bg-background shadow-card">
                    <ul className="divide-y divide-border">
                      {stats.upcoming_reservations.map((reservation) => (
                        <li
                          key={reservation.id}
                          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              {reservation.room.name}
                              <span className="ml-2 font-normal text-muted-foreground">
                                {reservation.customer.full_name}
                              </span>
                            </p>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                              {formatDate(reservation.reservation_date)} ·{" "}
                              {formatTimeRange(reservation.start_time, reservation.end_time)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <ReservationStatusBadge status={reservation.status} />
                            <span className="text-sm font-semibold tabular-nums text-foreground">
                              {formatPrice(reservation.final_price)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>

            <section>
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground">
                  Recent activity
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Bookings, cancellations, closures, and holidays as they happen.
                </p>
              </div>
              <div className="mt-4">
                {stats.recent_activity.length === 0 ? (
                  <EmptyState
                    icon={<Activity className="size-5" aria-hidden="true" />}
                    title="Nothing has happened yet"
                    description="New reservations, cancellations, closures, and holidays will be listed here."
                  />
                ) : (
                  <ol className="rounded-3xl border border-border bg-background shadow-card">
                    {stats.recent_activity.map((item, index) => (
                      <li
                        key={item.id}
                        className={
                          index === 0
                            ? "flex gap-3 p-4"
                            : "flex gap-3 border-t border-border p-4"
                        }
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-surface text-foreground">
                          {ACTIVITY_ICON[item.kind]}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{item.title}</p>
                          <p className="mt-0.5 break-words text-sm text-muted-foreground">
                            {item.detail}
                          </p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {formatDateTime(item.timestamp)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>
          </div>

          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground">
                  Recent accounts
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {userPage
                    ? `${pluralize(userPage.total, "account")} in total.`
                    : "The newest customer and manager accounts."}
                </p>
              </div>
            </div>
            <div className="mt-4">
              {usersQuery.isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="rounded-3xl border border-border bg-background p-5 shadow-card">
                      <div className="flex items-center gap-3">
                        <Skeleton className="size-11 shrink-0 rounded-2xl" />
                        <div className="w-full space-y-2">
                          <Skeleton className="h-5 w-3/4" />
                          <Skeleton className="h-4 w-full" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : usersQuery.error ? (
                <ErrorState
                  title="We couldn't load accounts"
                  message={getApiError(usersQuery.error).message}
                  onRetry={() => void usersQuery.mutate()}
                />
              ) : userPage ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {userPage.items.map((account) => (
                    <article
                      key={account.id}
                      className="rounded-3xl border border-border bg-background p-5 shadow-card"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary font-display text-sm font-bold text-primary-foreground">
                          {getInitials(account.full_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {account.full_name}
                          </p>
                          <p className="truncate text-sm text-muted-foreground">
                            {account.email}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <Badge tone={account.role === "MANAGER" ? "neutral" : "muted"}>
                          {roleLabel(account.role)}
                        </Badge>
                        {account.university_email_verified ? (
                          <Badge tone="accent">Uni verified</Badge>
                        ) : null}
                        {!account.is_active ? <Badge tone="outline">Disabled</Badge> : null}
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {pluralize(account.reservation_count, "reservation")} · joined{" "}
                        {formatDate(account.created_at.slice(0, 10))}
                      </p>
                    </article>
                  ))}
                  {userPage.items.length === 0 ? (
                    <p className="rounded-3xl border border-dashed border-border px-6 py-8 text-center text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">
                      No accounts match yet.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>
        </>
      ) : null}
    </section>
  );
}

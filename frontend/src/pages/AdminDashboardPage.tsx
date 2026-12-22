import type { ReactNode } from "react";
import { Activity, Building2, CalendarCheck2, RefreshCw, Users } from "lucide-react";

import { getApiError } from "@/api/client";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useAdminDashboard, useAdminReservations, useAdminUsers } from "@/hooks/useAdmin";
import {
  formatDate,
  formatPrice,
  formatTimeRange,
  getInitials,
  pluralize,
  roleLabel,
} from "@/lib/format";
import type { ReservationStatus } from "@/types/api";

const STATUS_TONE: Record<ReservationStatus, BadgeTone> = {
  CONFIRMED: "accent",
  COMPLETED: "outline",
  CANCELLED: "muted",
};

const STATUS_LABEL: Record<ReservationStatus, string> = {
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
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
          <p className="mt-2 font-display text-3xl font-bold text-foreground">{value}</p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-foreground">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{hint}</p>
    </div>
  );
}

export function AdminDashboardPage() {
  const dashboard = useAdminDashboard();
  const reservationsQuery = useAdminReservations(1, 8);
  const usersQuery = useAdminUsers(1, 6);

  const refreshing =
    dashboard.isValidating || reservationsQuery.isValidating || usersQuery.isValidating;

  function refreshAll() {
    void dashboard.mutate();
    void reservationsQuery.mutate();
    void usersQuery.mutate();
  }

  const stats = dashboard.data;
  const reservationPage = reservationsQuery.data;
  const userPage = usersQuery.data;

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-10 md:py-12">
          <p className="eyebrow">Manager workspace</p>
          <div className="mt-4 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="display-lg">Operations overview</h1>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                A live snapshot of rooms, reservations and accounts across NookSpace.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={refreshAll}
              disabled={refreshing}
              className="self-start md:self-auto"
            >
              <RefreshCw
                className={refreshing ? "size-4 animate-spin" : "size-4"}
                aria-hidden="true"
              />
              {refreshing ? "Refreshing…" : "Refresh data"}
            </Button>
          </div>
        </div>
      </section>

      <section className="shell space-y-10 py-10">
        {dashboard.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-3xl border border-border bg-background p-5 shadow-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-full space-y-3">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                  <Skeleton className="size-11 shrink-0 rounded-2xl" />
                </div>
                <Skeleton className="mt-4 h-4 w-4/5" />
              </div>
            ))}
          </div>
        ) : dashboard.error ? (
          <ErrorState
            title="We couldn't load the dashboard"
            message={getApiError(dashboard.error).message}
            onRetry={() => void dashboard.mutate()}
          />
        ) : stats ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Active reservations"
              value={String(stats.active_reservations)}
              hint={`${pluralize(stats.total_reservations, "reservation")} all-time`}
              icon={<Activity className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Completed sessions"
              value={String(stats.completed_reservations)}
              hint={`${stats.cancelled_reservations} cancelled by customers or managers`}
              icon={<CalendarCheck2 className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Rooms"
              value={`${stats.active_rooms}/${stats.total_rooms}`}
              hint={`${stats.active_rooms} bookable · ${stats.inactive_rooms} inactive`}
              icon={<Building2 className="size-5" aria-hidden="true" />}
            />
            <StatCard
              label="Customers"
              value={String(stats.total_customers)}
              hint="Registered customer accounts"
              icon={<Users className="size-5" aria-hidden="true" />}
            />
          </div>
        ) : null}

        <div>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-foreground">
                Recent reservations
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {reservationPage
                  ? `Showing ${reservationPage.items.length} of ${reservationPage.total} reservations, newest first.`
                  : "The newest reservations across every room."}
              </p>
            </div>
          </div>

          <div className="mt-5">
            {reservationsQuery.isLoading ? (
              <div className="overflow-hidden rounded-3xl border border-border bg-background shadow-card">
                <div className="space-y-4 p-6">
                  {[0, 1, 2, 3, 4].map((item) => (
                    <div key={item} className="flex items-center gap-6">
                      <Skeleton className="h-5 w-40" />
                      <Skeleton className="h-5 w-32" />
                      <Skeleton className="h-5 w-36" />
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
            ) : reservationPage ? (
              <div className="overflow-x-auto rounded-3xl border border-border bg-background shadow-card">
                <table className="w-full min-w-[48rem] text-left text-sm">
                  <caption className="sr-only">Most recent reservations</caption>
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {reservationPage.items.map((item) => (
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
                          <p className="mt-0.5 text-muted-foreground">
                            {formatTimeRange(item.start_time, item.end_time)}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                        </td>
                        <td className="px-5 py-4 text-right font-semibold text-foreground">
                          {formatPrice(item.final_price)}
                        </td>
                      </tr>
                    ))}
                    {reservationPage.items.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                          No reservations have been made yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>

        <div>
          <div>
            <h2 className="font-display text-2xl font-bold text-foreground">Recent accounts</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {userPage
                ? `${pluralize(userPage.total, "account")} in total.`
                : "The newest customer and manager accounts."}
            </p>
          </div>

          <div className="mt-5">
            {usersQuery.isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((item) => (
                  <div
                    key={item}
                    className="rounded-3xl border border-border bg-background p-5 shadow-card"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-11 shrink-0 rounded-2xl" />
                      <div className="w-full space-y-2">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-4 w-full" />
                      </div>
                    </div>
                    <Skeleton className="mt-4 h-7 w-28 rounded-full" />
                    <Skeleton className="mt-3 h-4 w-2/3" />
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
                        <p className="truncate text-sm text-muted-foreground">{account.email}</p>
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
        </div>
      </section>
    </>
  );
}

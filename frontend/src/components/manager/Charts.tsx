import type { AdminDashboardStats, ReservationDayPoint, UpcomingDayLoad, RoomUtilizationItem } from "@/types/api";
import {
  formatDate,
  formatDuration,
  formatPercent,
  parseISODate,
} from "@/lib/format";
import { cn } from "@/lib/utils";

const weekdayFormatter = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const dayFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric" });

function weekdayLabel(value: string): string {
  return weekdayFormatter.format(parseISODate(value));
}

export function BookingsTrendChart({ points }: { points: ReservationDayPoint[] }) {
  const totalCreated = points.reduce((sum, point) => sum + point.created, 0);
  const max = Math.max(1, ...points.map((point) => point.created));

  return (
    <figure className="rounded-3xl border border-border bg-background p-5 shadow-card">
      <figcaption className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-lg font-bold text-foreground">Bookings created</p>
          <p className="mt-1 text-sm text-muted-foreground">Last 14 days</p>
        </div>
        <p className="font-display text-2xl font-bold tabular-nums text-foreground">
          {totalCreated}
        </p>
      </figcaption>

      <div
        role="img"
        aria-label={`Bar chart of bookings created per day over the last 14 days. ${totalCreated} bookings in total.`}
        className="mt-6 flex h-36 items-end gap-1.5"
      >
        {points.map((point) => (
          <div
            key={point.date}
            className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
          >
            <div
              className={cn(
                "w-full rounded-t-md transition-colors",
                point.created > 0
                  ? "bg-accent group-hover:bg-primary"
                  : "bg-surface-strong",
              )}
              style={{
                height:
                  point.created > 0 ? `${Math.max(8, (point.created / max) * 100)}%` : "3px",
              }}
              title={`${formatDate(point.date)}: ${point.created} created`}
            />
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="mt-2 flex gap-1.5">
        {points.map((point, index) => (
          <span
            key={point.date}
            className={cn(
              "flex-1 text-center text-xs tabular-nums text-muted-foreground",
              index % 2 === 1 && "hidden sm:block",
            )}
          >
            {dayFormatter.format(parseISODate(point.date))}
          </span>
        ))}
      </div>

      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.date}>
            {formatDate(point.date)}: {point.created} created, {point.confirmed} confirmed,{" "}
            {point.completed} completed, {point.cancelled} cancelled
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function UpcomingLoadChart({ days }: { days: UpcomingDayLoad[] }) {
  const max = Math.max(1, ...days.map((day) => day.booked_hours));
  const totalHours = days.reduce((sum, day) => sum + day.booked_hours, 0);

  return (
    <figure className="rounded-3xl border border-border bg-background p-5 shadow-card">
      <figcaption className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-lg font-bold text-foreground">Upcoming load</p>
          <p className="mt-1 text-sm text-muted-foreground">Booked hours · next 7 days</p>
        </div>
        <p className="font-display text-2xl font-bold tabular-nums text-foreground">
          {formatDuration(totalHours)}
        </p>
      </figcaption>

      <div
        role="img"
        aria-label={`Bar chart of booked hours for the next 7 days. ${formatDuration(totalHours)} booked in total.`}
        className="mt-6 flex h-36 items-end gap-2"
      >
        {days.map((day) => (
          <div
            key={day.date}
            className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
          >
            <span
              className={cn(
                "text-xs font-semibold tabular-nums",
                day.booked_hours > 0 ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {day.booked_hours > 0 ? `${day.booked_hours}h` : "—"}
            </span>
            <div
              className={cn(
                "w-full rounded-t-md transition-colors",
                day.booked_hours > 0
                  ? "bg-primary group-hover:bg-accent"
                  : "bg-surface-strong",
              )}
              style={{
                height:
                  day.booked_hours > 0
                    ? `${Math.max(8, (day.booked_hours / max) * 100)}%`
                    : "3px",
              }}
              title={`${formatDate(day.date)}: ${formatDuration(day.booked_hours)} in ${day.reservations} reservations`}
            />
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="mt-2 flex gap-2">
        {days.map((day) => (
          <span
            key={day.date}
            className="flex-1 text-center text-xs font-medium text-muted-foreground"
          >
            {weekdayLabel(day.date)}
          </span>
        ))}
      </div>

      <ul className="sr-only">
        {days.map((day) => (
          <li key={day.date}>
            {formatDate(day.date)}: {formatDuration(day.booked_hours)} booked across{" "}
            {day.reservations} reservations
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function RoomUtilizationChart({ items }: { items: RoomUtilizationItem[] }) {
  return (
    <section className="rounded-3xl border border-border bg-background p-5 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-bold text-foreground">Room utilization</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Confirmed hours vs. open hours (08:00–20:00) · next 14 days
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          No active rooms to measure yet.
        </p>
      ) : (
        <ul className="mt-6 space-y-5">
          {items.map((item) => {
            const width = Math.min(100, Math.max(0, item.utilization_rate));
            return (
              <li key={item.room_id}>
                <div className="flex items-baseline justify-between gap-4">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {item.room_name}
                    <span className="ml-2 hidden text-sm font-normal text-muted-foreground sm:inline">
                      {item.location}
                    </span>
                  </p>
                  <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {formatPercent(item.utilization_rate)}
                  </p>
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-strong"
                >
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${width}%` }}
                  />
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {formatDuration(item.booked_hours)} booked of{" "}
                  {formatDuration(item.bookable_hours)} open ·{" "}
                  {item.reservations === 1
                    ? "1 reservation"
                    : `${item.reservations} reservations`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function StatusDistribution({ stats }: { stats: AdminDashboardStats }) {
  const segments = [
    {
      label: "Confirmed",
      count: stats.active_reservations,
      barClass: "bg-accent",
      dotClass: "bg-accent",
    },
    {
      label: "Completed",
      count: stats.completed_reservations,
      barClass: "bg-primary",
      dotClass: "bg-primary",
    },
    {
      label: "Cancelled",
      count: stats.cancelled_reservations,
      barClass: "bg-surface-strong",
      dotClass: "border border-border bg-surface-strong",
    },
  ];
  const total = stats.total_reservations;

  return (
    <section className="rounded-3xl border border-border bg-background p-5 shadow-card">
      <h3 className="font-display text-lg font-bold text-foreground">Reservation mix</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        All {total} reservations by current status
      </p>

      {total === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          No reservations recorded yet.
        </p>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="mt-6 flex h-3 overflow-hidden rounded-full bg-surface-strong"
          >
            {segments.map((segment) =>
              segment.count > 0 ? (
                <div
                  key={segment.label}
                  className={cn("h-full", segment.barClass)}
                  style={{ width: `${(segment.count / total) * 100}%` }}
                />
              ) : null,
            )}
          </div>
          <ul className="mt-5 grid gap-3 sm:grid-cols-3">
            {segments.map((segment) => (
              <li key={segment.label} className="rounded-2xl bg-surface px-3 py-2.5">
                <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 rounded-full", segment.dotClass)}
                  />
                  {segment.label}
                </p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-foreground">
                  {segment.count}
                  <span className="ml-1.5 text-sm font-medium text-muted-foreground">
                    {formatPercent(total ? (segment.count / total) * 100 : 0)}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

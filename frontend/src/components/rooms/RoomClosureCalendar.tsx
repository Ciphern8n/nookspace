import { CalendarDays, CalendarOff } from "lucide-react";

import { Skeleton } from "@/components/ui/States";
import { useRoomClosures, useUpcomingHolidays } from "@/hooks/useRooms";
import { formatDate } from "@/lib/format";
import type { Room } from "@/types/api";

interface RoomClosureCalendarProps {
  room: Room;
}

const MAX_VISIBLE_ENTRIES = 4;

export function RoomClosureCalendar({ room }: RoomClosureCalendarProps) {
  const closures = useRoomClosures(room.id);
  const holidays = useUpcomingHolidays(room.closed_on_holidays);

  const visibleClosures = closures.data?.slice(0, MAX_VISIBLE_ENTRIES) ?? [];
  const visibleHolidays = holidays.data?.slice(0, MAX_VISIBLE_ENTRIES) ?? [];

  return (
    <section aria-labelledby="closures-heading">
      <h2 id="closures-heading" className="font-display text-2xl font-bold text-foreground">
        Upcoming closures
      </h2>
      <div className="mt-4 flex flex-col gap-5 rounded-3xl border border-border bg-surface p-5 sm:p-6">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CalendarOff className="size-4" aria-hidden="true" />
            Scheduled closure days
          </h3>
          {closures.isLoading ? (
            <div className="mt-3 flex flex-col gap-2" aria-label="Loading closure days">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : closures.error ? (
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              The closure calendar is unavailable right now.
            </p>
          ) : visibleClosures.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-2.5 text-sm">
              {visibleClosures.map((closure) => (
                <li
                  key={closure.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                >
                  <time dateTime={closure.date} className="font-medium text-foreground">
                    {formatDate(closure.date)}
                  </time>
                  <span className="text-muted-foreground">
                    {closure.reason ?? "Closed all day"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              No upcoming closure days scheduled for this space.
            </p>
          )}
        </div>

        {room.closed_on_holidays && (
          <div className="border-t border-border pt-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              Upcoming public holidays
            </h3>
            {holidays.isLoading ? (
              <div className="mt-3 flex flex-col gap-2" aria-label="Loading public holidays">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-2/3" />
              </div>
            ) : holidays.error ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The public holiday calendar is unavailable right now.
              </p>
            ) : visibleHolidays.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-2.5 text-sm">
                {visibleHolidays.map((holiday) => (
                  <li
                    key={`${holiday.date}-${holiday.name}`}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                  >
                    <time dateTime={holiday.date} className="font-medium text-foreground">
                      {formatDate(holiday.date)}
                    </time>
                    <span className="text-muted-foreground">{holiday.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                No public holidays fall within the next 12 months.
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              Bookings are blocked on these dates for this space.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

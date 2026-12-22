import { useState } from "react";
import { CalendarPlus, History, Plus } from "lucide-react";

import { getApiError } from "@/api/client";
import { ReservationList } from "@/components/reservations/ReservationList";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useMyReservations } from "@/hooks/useReservations";
import { combineDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Reservation } from "@/types/api";

type TabId = "upcoming" | "history" | "all";

function sortByStart(items: Reservation[], direction: "asc" | "desc"): Reservation[] {
  const multiplier = direction === "asc" ? 1 : -1;
  return [...items].sort(
    (a, b) =>
      multiplier *
      (combineDateTime(a.reservation_date, a.start_time).getTime() -
        combineDateTime(b.reservation_date, b.start_time).getTime()),
  );
}

export function ReservationsPage() {
  const [tab, setTab] = useState<TabId>("upcoming");
  const { data, error, isLoading, mutate } = useMyReservations();

  const reservations = data ?? [];
  const upcoming = sortByStart(
    reservations.filter((item) => item.status === "CONFIRMED"),
    "asc",
  );
  const history = sortByStart(
    reservations.filter((item) => item.status !== "CONFIRMED"),
    "desc",
  );

  const tabs: Array<{ id: TabId; label: string; count: number }> = [
    { id: "upcoming", label: "Upcoming", count: upcoming.length },
    { id: "history", label: "History", count: history.length },
    { id: "all", label: "All", count: reservations.length },
  ];

  const visible =
    tab === "upcoming" ? upcoming : tab === "history" ? history : [...upcoming, ...history];

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-10 md:py-12">
          <p className="eyebrow">My reservations</p>
          <div className="mt-4 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="display-lg">Every session in one place.</h1>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Check upcoming bookings, cancel before a session starts, and look back at where
                you&apos;ve focused.
              </p>
            </div>
            <ButtonLink to="/rooms" size="lg" className="self-start md:self-auto">
              <Plus className="size-4" aria-hidden="true" />
              Book a space
            </ButtonLink>
          </div>
        </div>
      </section>

      <section className="shell py-10">
        <div
          role="group"
          aria-label="Filter reservations"
          className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-background p-1.5 shadow-card sm:w-fit"
        >
          {tabs.map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setTab(item.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-surface hover:text-foreground",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-sm",
                    selected
                      ? "bg-primary-foreground/15 text-primary-foreground"
                      : "bg-surface-strong text-foreground",
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          {isLoading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="rounded-3xl border border-border bg-background p-6 shadow-card"
                >
                  <div className="flex gap-5">
                    <Skeleton className="size-14 shrink-0 rounded-2xl" />
                    <div className="flex-1 space-y-3">
                      <Skeleton className="h-6 w-28 rounded-full" />
                      <Skeleton className="h-6 w-1/2" />
                      <Skeleton className="h-4 w-2/3" />
                    </div>
                    <div className="hidden w-28 space-y-2 sm:block">
                      <Skeleton className="h-7 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <ErrorState
              title="We couldn't load your reservations"
              message={getApiError(error).message}
              onRetry={() => void mutate()}
            />
          ) : visible.length === 0 ? (
            tab === "history" ? (
              <EmptyState
                icon={<History className="size-5" aria-hidden="true" />}
                title="Nothing in your history yet"
                description="Completed and cancelled reservations will show up here once you've booked a space."
                action={
                  <ButtonLink to="/rooms" variant="outline">
                    Browse spaces
                  </ButtonLink>
                }
              />
            ) : (
              <EmptyState
                icon={<CalendarPlus className="size-5" aria-hidden="true" />}
                title={tab === "upcoming" ? "No upcoming sessions" : "No reservations yet"}
                description="Find a quiet space and reserve a slot that fits your day."
                action={
                  <ButtonLink to="/rooms" variant="outline">
                    Browse spaces
                  </ButtonLink>
                }
              />
            )
          ) : (
            <ReservationList reservations={visible} />
          )}
        </div>
      </section>
    </>
  );
}

import { Link } from "react-router-dom";
import { CalendarPlus, GraduationCap, Layers3, Plus } from "lucide-react";

import { getApiError } from "@/api/client";
import { ReservationList } from "@/components/reservations/ReservationList";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useMyReservations } from "@/hooks/useReservations";
import { combineDateTime, getFirstName, getGreeting } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";
import type { Reservation } from "@/types/api";

function upcomingFirst(items: Reservation[]): Reservation[] {
  return [...items].sort(
    (a, b) =>
      combineDateTime(a.reservation_date, a.start_time).getTime() -
      combineDateTime(b.reservation_date, b.start_time).getTime(),
  );
}

function historyFirst(items: Reservation[]): Reservation[] {
  return [...items].sort(
    (a, b) =>
      combineDateTime(b.reservation_date, b.start_time).getTime() -
      combineDateTime(a.reservation_date, a.start_time).getTime(),
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-10">
      <div className="grid gap-5 md:grid-cols-2">
        {[0, 1].map((item) => (
          <div
            key={item}
            className="rounded-3xl border border-border bg-background p-6 shadow-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-full space-y-3">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-9 w-24" />
              </div>
              <Skeleton className="size-11 shrink-0 rounded-2xl" />
            </div>
            <Skeleton className="mt-4 h-2 w-full" />
            <Skeleton className="mt-4 h-4 w-4/5" />
          </div>
        ))}
      </div>
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        {[0, 1].map((item) => (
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
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const { data, error, isLoading, mutate } = useMyReservations();

  if (!user) return null;

  const firstName = getFirstName(user.full_name);
  const reservations = data ?? [];
  const upcoming = upcomingFirst(reservations.filter((item) => item.status === "CONFIRMED"));
  const history = historyFirst(reservations.filter((item) => item.status !== "CONFIRMED"));
  const activeCount = upcoming.length;
  const verified = user.university_email_verified;

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-10 md:py-12">
          <p className="eyebrow">Your dashboard</p>
          <div className="mt-4 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="display-lg">
                {getGreeting()}, {firstName}.
              </h1>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Keep track of upcoming sessions, review past bookings and book your next space.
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
        {isLoading ? (
          <DashboardSkeleton />
        ) : error ? (
          <ErrorState
            title="We couldn't load your reservations"
            message={getApiError(error).message}
            onRetry={() => void mutate()}
          />
        ) : (
          <div className="space-y-10">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-3xl border border-border bg-background p-6 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Active reservations</p>
                    <p className="mt-2 font-display text-3xl font-bold text-foreground">
                      {activeCount}
                      <span className="ml-1 text-xl font-semibold text-muted-foreground">/ 2</span>
                    </p>
                  </div>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-foreground">
                    <Layers3 className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-4 flex gap-2" aria-hidden="true">
                  {[0, 1].map((slot) => (
                    <span
                      key={slot}
                      className={cn(
                        "h-2 flex-1 rounded-full transition-colors",
                        slot < activeCount ? "bg-accent" : "bg-surface-strong",
                      )}
                    />
                  ))}
                </div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {activeCount >= 2
                    ? "You've reached the limit of two active reservations. Cancel one to free a slot for a new booking."
                    : activeCount === 1
                      ? "You have one slot left. Cancel any reservation before it starts to free it up."
                      : "You can hold up to two active reservations at once."}
                </p>
                {activeCount >= 2 ? (
                  <Link
                    to="/reservations"
                    className="mt-3 inline-block text-sm font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4"
                  >
                    Review my reservations
                  </Link>
                ) : null}
              </div>

              <div className="rounded-3xl bg-primary p-6 text-primary-foreground shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-primary-foreground/70">
                      Student discount
                    </p>
                    <p className="mt-2 font-display text-2xl font-bold">
                      {verified ? "30% discount active" : "Unlock 30% off"}
                    </p>
                  </div>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                    <GraduationCap className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 text-primary-foreground/75">
                  {verified
                    ? `Your verified university email${
                        user.university_email ? ` (${user.university_email})` : ""
                      } is applied automatically to every eligible booking.`
                    : user.university_email
                      ? "Your university email is saved but not verified yet. Verification unlocks 30% off eligible bookings."
                      : "Add your university email in your profile to make the most of every session."}
                </p>
                {!verified ? (
                  <Link
                    to="/profile"
                    className="mt-4 inline-block text-sm font-semibold text-accent underline decoration-accent decoration-2 underline-offset-4"
                  >
                    Go to profile
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="space-y-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-foreground">
                    Upcoming sessions
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Your confirmed reservations, soonest first.
                  </p>
                </div>
                {reservations.length > 0 ? (
                  <Link
                    to="/reservations"
                    className="shrink-0 text-sm font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4"
                  >
                    All reservations
                  </Link>
                ) : null}
              </div>

              {upcoming.length === 0 ? (
                <EmptyState
                  icon={<CalendarPlus className="size-5" aria-hidden="true" />}
                  title="No upcoming sessions"
                  description="Find a quiet space and reserve a slot that fits your day."
                  action={
                    <ButtonLink to="/rooms" variant="outline">
                      Browse spaces
                    </ButtonLink>
                  }
                />
              ) : (
                <ReservationList reservations={upcoming} />
              )}
            </div>

            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-foreground">
                  Past &amp; cancelled
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Completed sessions and reservations you cancelled.
                </p>
              </div>

              {history.length === 0 ? (
                <p className="rounded-3xl border border-dashed border-border bg-background px-6 py-8 text-center text-sm text-muted-foreground">
                  Nothing here yet — completed and cancelled reservations will appear here.
                </p>
              ) : (
                <ReservationList reservations={history} />
              )}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

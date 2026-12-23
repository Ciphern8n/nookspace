import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { CalendarDays, CalendarOff, Check, Clock3, MapPin, Percent, Users } from "lucide-react";

import { getApiError } from "@/api/client";
import { BookingWidget } from "@/components/booking/BookingWidget";
import { RoomClosureCalendar } from "@/components/rooms/RoomClosureCalendar";
import { Badge } from "@/components/ui/Badge";
import { ErrorState, PageLoader } from "@/components/ui/States";
import { useRoom } from "@/hooks/useRooms";
import { formatPrice } from "@/lib/format";
import { bookingStateFromLocation } from "@/lib/navigation";
import { NotFoundPage } from "@/pages/NotFoundPage";

function DetailTile({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-background p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-foreground">
        {icon}
      </span>
      <div>
        <dt className="text-sm font-semibold text-foreground">{title}</dt>
        <dd className="mt-1 text-sm leading-6 text-muted-foreground">{children}</dd>
      </div>
    </div>
  );
}

export function RoomDetailPage() {
  const { roomId } = useParams();
  const parsedId = Number(roomId);
  const validId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const { data: room, error, isLoading, mutate } = useRoom(validId);
  const location = useLocation();
  const prefill = bookingStateFromLocation(location.state);

  if (validId === null) {
    return <NotFoundPage />;
  }

  if (isLoading) {
    return (
      <div className="shell py-16">
        <PageLoader label="Loading space details…" />
      </div>
    );
  }

  if (error) {
    const info = getApiError(error, "We couldn't load this space.");
    if (info.status === 404) {
      return <NotFoundPage />;
    }
    return (
      <div className="shell py-16">
        <ErrorState
          title="We couldn't load this space"
          message={info.message}
          onRetry={() => void mutate()}
        />
      </div>
    );
  }

  if (!room) return null;

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell py-8 md:py-10">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <li>
                <Link
                  to="/rooms"
                  className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Spaces
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-medium text-foreground">
                {room.name}
              </li>
            </ol>
          </nav>

          <div className="mt-6 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-3">
                {room.is_active ? (
                  <Badge tone="accent">Bookable now</Badge>
                ) : (
                  <Badge tone="muted">Inactive — not bookable</Badge>
                )}
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="size-4" aria-hidden="true" />
                  {room.location}
                </span>
              </div>
              <h1 className="display-lg mt-4">{room.name}</h1>
              <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
                {room.description}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-x-8 gap-y-3 text-sm">
              <div>
                <p className="text-muted-foreground">Capacity</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Users className="size-4" aria-hidden="true" />
                  Up to {room.capacity} {room.capacity === 1 ? "guest" : "guests"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Hourly rate</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {formatPrice(room.base_hourly_price)} / hour
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="shell grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start lg:gap-12 lg:py-12">
        <aside className="order-first lg:order-none lg:col-start-2 lg:row-start-1 lg:sticky lg:top-24">
          <BookingWidget room={room} initialValues={prefill} />
        </aside>

        <div className="order-2 space-y-9 lg:order-none lg:col-start-1 lg:row-start-1">
          <div>
            <h2 className="font-display text-2xl font-bold text-foreground">Equipment</h2>
            {room.equipment.length > 0 ? (
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {room.equipment.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-2.5 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-medium text-foreground"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                      <Check className="size-4" aria-hidden="true" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                No equipment has been listed for this space.
              </p>
            )}
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold text-foreground">Good to know</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <DetailTile
                icon={<CalendarDays className="size-5" aria-hidden="true" />}
                title="Weekends"
              >
                {room.closed_on_weekends
                  ? "Closed on Friday and Saturday."
                  : "Open on Fridays and Saturdays."}
              </DetailTile>
              <DetailTile
                icon={<CalendarOff className="size-5" aria-hidden="true" />}
                title="Public holidays"
              >
                {room.closed_on_holidays
                  ? "Closed on Algerian public holidays."
                  : "Open on public holidays."}
              </DetailTile>
              <DetailTile
                icon={<Clock3 className="size-5" aria-hidden="true" />}
                title="Flexible hourly booking"
              >
                Pick any start and end time within a single day.
              </DetailTile>
              <DetailTile
                icon={<Percent className="size-5" aria-hidden="true" />}
                title="Automatic discounts"
              >
                30% off 08:00–11:00 or with a verified university email — never stacked.
              </DetailTile>
            </dl>
          </div>

          <RoomClosureCalendar room={room} />

          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6">
            <h2 className="font-display text-xl font-bold text-foreground">Booking rules</h2>
            <ul className="mt-3 space-y-2.5 text-sm leading-6 text-muted-foreground">
              <li>Reservations must start in the future and stay within a single day.</li>
              <li>You can hold up to 2 active reservations at once.</li>
              <li>Cancel any time before the session starts to free the slot for someone else.</li>
              <li>Prices are calculated on the server and confirmed when you submit.</li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

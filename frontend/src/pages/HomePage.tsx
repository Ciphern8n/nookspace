import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock3,
  DoorOpen,
  Layers3,
  MapPin,
  Percent,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

import { getApiError } from "@/api/client";
import { ButtonLink, buttonStyles } from "@/components/ui/Button";
import { RoomCard } from "@/components/ui/RoomCard";
import { RoomCardSkeleton } from "@/components/ui/RoomCardSkeleton";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useRooms } from "@/hooks/useRooms";
import { formatPrice, pluralize } from "@/lib/format";
import { useAuthStore } from "@/stores/authStore";

const STEPS = [
  {
    icon: Search,
    title: "Search for a space",
    description:
      "Choose your date, time window, guest count and equipment. We show only rooms that are open and genuinely free.",
  },
  {
    icon: Clock3,
    title: "Pick your slot",
    description:
      "See the full price before you commit, including any automatic off-peak or verified student discount.",
  },
  {
    icon: CalendarCheck2,
    title: "Confirm and focus",
    description:
      "Sign in, confirm your booking and manage it from your dashboard. You can cancel any time before it starts.",
  },
];

const CALENDAR_POINTS = [
  "Transparent hourly prices in Algerian dinar, with no surprise fees.",
  "Public holiday awareness using a bundled Algerian dataset.",
  "Configurable Friday and Saturday closures for every room.",
  "Automatic 30% discount for off-peak windows and verified university emails.",
];

const FEATURE_POINTS = [
  {
    icon: CalendarOff,
    title: "Friday–Saturday aware",
    description:
      "Rooms can follow the local weekend and holiday calendar, so closed days never appear as bookable.",
  },
  {
    icon: Layers3,
    title: "Two active bookings, max",
    description:
      "Everyone can hold up to two upcoming reservations. Cancel one and the slot is immediately yours to reuse.",
  },
  {
    icon: DoorOpen,
    title: "Space for every session",
    description:
      "Solo focus booths, creative studios and ten-seat boardrooms — filtered by capacity and equipment.",
  },
];

const ILLUSTRATIVE_SLOTS: Array<{ time: string; state: boolean[] }> = [
  { time: "09:00", state: [true, false, true] },
  { time: "10:00", state: [false, true, true] },
  { time: "11:00", state: [true, true, false] },
  { time: "12:00", state: [true, true, true] },
];

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="display-lg mt-4">{title}</h2>
      {description ? (
        <p className="mt-4 text-base leading-7 text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}

export function HomePage() {
  const { data: rooms, error: roomsError, isLoading, mutate } = useRooms();
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const authed = Boolean(token && user);

  const sortedRooms = rooms
    ? [...rooms].sort((a, b) => a.base_hourly_price - b.base_hourly_price)
    : [];
  const featuredRoom = sortedRooms[0];
  const featuredRooms = rooms ? rooms.slice(0, 3) : [];
  const locationCount = rooms ? new Set(rooms.map((room) => room.location)).size : 0;

  return (
    <>
      <section className="relative overflow-hidden bg-background">
        <div aria-hidden="true" className="blueprint-grid pointer-events-none absolute inset-0" />
        <div className="shell relative grid items-center gap-14 py-14 md:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:py-24">
          <div>
            <p className="eyebrow animate-rise">Coworking &amp; study spaces in Algeria</p>
            <h1 className="display-xl mt-5 animate-rise text-foreground [animation-delay:80ms]">
              Find your space.
              <span className="block text-muted-foreground">Focus on what matters.</span>
            </h1>
            <p className="mt-6 max-w-xl animate-rise text-base leading-7 text-muted-foreground [animation-delay:150ms] sm:text-lg sm:leading-8">
              NookSpace connects students, freelancers and professionals with calm, well-equipped
              rooms. Check live availability, book by the hour, and let automatic discounts do the
              maths.
            </p>
            <div className="mt-8 flex animate-rise flex-col gap-3 [animation-delay:220ms] sm:flex-row">
              <ButtonLink to="/rooms" size="lg">
                Browse spaces
                <ArrowRight className="size-4" aria-hidden="true" />
              </ButtonLink>
              <a href="#how-it-works" className={buttonStyles({ variant: "outline", size: "lg" })}>
                See how it works
              </a>
            </div>
            <ul className="mt-8 flex animate-rise flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground [animation-delay:280ms]">
              {["Live availability", "No double bookings", "Cancel before the start time"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-foreground" aria-hidden="true" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>

          <div className="relative mx-auto w-full max-w-[26rem] animate-rise [animation-delay:160ms] lg:max-w-none">
            <div
              aria-hidden="true"
              className="absolute -right-4 top-8 hidden h-full w-full rounded-t-[14rem] rounded-b-[2rem] border border-accent sm:block"
            />
            <div className="relative aspect-[4/5] overflow-hidden rounded-t-[14rem] rounded-b-[2rem] border border-border bg-surface shadow-lift">
              <img
                src="/images/hero-nook.png"
                alt="A calm study nook with a navy wall, pale oak desk and a teal doorway"
                className="size-full object-cover"
                width={768}
                height={960}
              />
            </div>

            <div className="absolute -left-2 bottom-8 w-[16.5rem] rounded-2xl border border-border bg-background p-4 shadow-lift sm:-left-8 sm:w-64">
              {isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-32" />
                </div>
              ) : featuredRoom ? (
                <Link
                  to={`/rooms/${featuredRoom.id}`}
                  className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <p className="text-sm font-medium text-muted-foreground">Featured space</p>
                  <p className="mt-1 font-display text-lg font-bold text-foreground underline-offset-4 group-hover:underline">
                    {featuredRoom.name}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-sm">
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <MapPin className="size-4" aria-hidden="true" />
                      {featuredRoom.location}
                    </span>
                    <span className="font-semibold text-foreground">
                      {formatPrice(featuredRoom.base_hourly_price)}
                      <span className="font-normal text-muted-foreground">/h</span>
                    </span>
                  </div>
                </Link>
              ) : (
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Spaces across Algeria</p>
                  <Link
                    to="/rooms"
                    className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-4"
                  >
                    Browse the catalogue
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section id="spaces" className="border-y border-border bg-surface py-20 md:py-24">
        <div className="shell">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <SectionHeading
              eyebrow="Spaces"
              title="Rooms made for the way you work."
              description={
                rooms
                  ? `Browse ${pluralize(rooms.length, "space")} across ${pluralize(locationCount, "location")} — from solo booths to full boardrooms.`
                  : "From solo focus booths to ten-person boardrooms, every space is set up for a productive session."
              }
            />
            <ButtonLink to="/rooms" variant="outline" className="self-start md:self-auto">
              View all spaces
              <ArrowRight className="size-4" aria-hidden="true" />
            </ButtonLink>
          </div>

          <div className="mt-10">
            {isLoading ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((item) => (
                  <RoomCardSkeleton key={item} />
                ))}
              </div>
            ) : roomsError ? (
              <ErrorState
                title="We couldn't load the spaces"
                message={getApiError(roomsError).message}
                onRetry={() => void mutate()}
              />
            ) : featuredRooms.length > 0 ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {featuredRooms.map((room) => (
                  <RoomCard key={room.id} room={room} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<DoorOpen className="size-5" aria-hidden="true" />}
                title="No spaces are listed yet"
                description="New rooms are added regularly. Check back soon or explore how NookSpace works."
                action={
                  <ButtonLink to="/rooms" variant="outline">
                    Open the catalogue
                  </ButtonLink>
                }
              />
            )}
          </div>
        </div>
      </section>

      <section className="py-20 md:py-24">
        <div className="shell">
          <SectionHeading
            eyebrow="Why NookSpace"
            title="Built for deep work, not double bookings."
            description="Every rule that protects your session is enforced on the server — so what you see is what you get."
          />

          <div className="mt-10 grid gap-5 md:grid-cols-12">
            <article className="relative overflow-hidden rounded-3xl bg-primary p-7 text-primary-foreground md:col-span-7 md:row-span-2 md:p-9">
              <div aria-hidden="true" className="blueprint-grid-dark absolute inset-0 opacity-50" />
              <div className="relative">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                  <SlidersHorizontal className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-2xl font-bold">
                  Live availability, not guesswork.
                </h3>
                <p className="mt-3 max-w-md text-sm leading-6 text-primary-foreground/75">
                  Pick a date and time window to see only the rooms that are truly open — filtered
                  by capacity, equipment and location, and checked against bookings, closures and
                  holidays.
                </p>
              </div>

              <div
                aria-hidden="true"
                className="relative mt-8 rounded-2xl border border-primary-foreground/10 bg-primary-foreground/5 p-4 sm:p-5"
              >
                <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr] gap-2 text-sm">
                  <span className="text-primary-foreground/60">Time</span>
                  <span className="truncate text-primary-foreground/60">Focus Pod</span>
                  <span className="truncate text-primary-foreground/60">Atlas</span>
                  <span className="truncate text-primary-foreground/60">Casbah</span>
                  {ILLUSTRATIVE_SLOTS.map((slot) => (
                    <div key={slot.time} className="contents">
                      <span className="py-2 text-primary-foreground/70">{slot.time}</span>
                      {slot.state.map((isOpen, index) => (
                        <span
                          key={`${slot.time}-${index}`}
                          className={
                            isOpen
                              ? "flex h-9 items-center justify-center rounded-lg bg-accent/20 font-medium text-accent"
                              : "flex h-9 items-center justify-center rounded-lg bg-primary-foreground/10 text-primary-foreground/55"
                          }
                        >
                          {isOpen ? "Open" : "Booked"}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </article>

            <article className="rounded-3xl border border-border bg-background p-7 md:col-span-5">
              <div className="flex items-start justify-between gap-4">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-surface text-foreground">
                  <Percent className="size-5" aria-hidden="true" />
                </span>
                <span className="rounded-full bg-accent px-3 py-1.5 font-display text-sm font-bold text-accent-foreground">
                  −30%
                </span>
              </div>
              <h3 className="mt-5 font-display text-xl font-bold">
                Fair pricing, automatically applied.
              </h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Thirty percent comes off the base price for off-peak slots between 08:00 and 11:00,
                or when you book with a verified university email. Discounts never stack, so totals
                stay predictable.
              </p>
              <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm font-medium text-foreground">
                2 h off-peak:{" "}
                <span className="line-through decoration-muted-foreground">
                  {formatPrice(2200)}
                </span>{" "}
                → {formatPrice(1540)}
              </p>
            </article>

            <article className="rounded-3xl border border-border bg-background p-7 md:col-span-5">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-surface text-foreground">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-xl font-bold">No double bookings. Ever.</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Server-side locking and a database exclusion constraint make overlapping confirmed
                reservations for the same room impossible — even when two people click at the same
                moment.
              </p>
            </article>

            {FEATURE_POINTS.map((feature) => (
              <article
                key={feature.title}
                className="rounded-3xl border border-border bg-background p-6 md:col-span-4"
              >
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-surface text-foreground">
                  <feature.icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-lg font-bold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-border bg-surface py-20 md:py-24">
        <div className="shell">
          <SectionHeading
            eyebrow="How it works"
            title={'From "I need a room" to "I\'m in flow" in three steps.'}
          />

          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="flex flex-col rounded-3xl border border-border bg-background p-7 shadow-card"
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="rounded-full bg-surface px-3 py-1.5 font-display text-sm font-bold text-foreground">
                    Step {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                    <step.icon className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <h3 className="mt-6 font-display text-xl font-bold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="about" className="py-20 md:py-24">
        <div className="shell grid items-center gap-12 lg:grid-cols-2">
          <div className="relative">
            <div className="overflow-hidden rounded-[2rem] border border-border shadow-card">
              <img
                src="/images/about-room.png"
                alt="A bright shared study room with oak tables, navy chairs and a teal doorway"
                className="aspect-[4/3] w-full object-cover"
                width={1024}
                height={768}
                loading="lazy"
              />
            </div>
            <div className="absolute -bottom-6 -right-3 hidden rounded-2xl border border-border bg-background p-4 shadow-lift sm:block md:-right-6">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <MapPin className="size-4" aria-hidden="true" />
                Local by design
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Prices in DA · Algerian holidays · Fri–Sat aware
              </p>
            </div>
          </div>

          <div>
            <SectionHeading
              eyebrow="About NookSpace"
              title="A calmer way to find a room in Algeria."
              description="NookSpace was designed for the way people actually study and work here: around exam seasons, project deadlines and local weekends. Every space has clear rules and an honest hourly price, so you can plan your day without surprises."
            />
            <ul className="mt-6 space-y-3.5">
              {CALENDAR_POINTS.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-3 text-sm leading-6 text-foreground"
                >
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                    <Check className="size-4" aria-hidden="true" />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="pb-20 md:pb-24">
        <div className="shell">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-primary px-6 py-14 text-primary-foreground sm:px-12 md:py-16">
            <div aria-hidden="true" className="blueprint-grid-dark absolute inset-0 opacity-60" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -right-10 hidden h-96 w-64 rounded-t-full border border-accent/50 md:block"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -right-28 hidden h-80 w-44 rounded-t-full border border-primary-foreground/15 md:block"
            />
            <div className="relative max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">
                Ready when you are
              </p>
              <h2 className="display-lg mt-4 text-primary-foreground">
                Your next deep-work session is one booking away.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-primary-foreground/75">
                Browse live availability, lock in a slot and get back to the work that matters.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                {authed ? (
                  <>
                    <ButtonLink to="/rooms" size="lg">
                      Book a space
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </ButtonLink>
                    <ButtonLink to="/dashboard" variant="outline" size="lg">
                      Open my dashboard
                    </ButtonLink>
                  </>
                ) : (
                  <>
                    <ButtonLink to="/rooms" size="lg">
                      Find a space
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </ButtonLink>
                    <ButtonLink to="/register" variant="outline" size="lg">
                      Create an account
                    </ButtonLink>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

import { NavLink, Outlet, useLocation } from "react-router-dom";

import { cn } from "@/lib/utils";

interface ManagerSection {
  to: string;
  label: string;
  end?: boolean;
  title: string;
  description: string;
}

const SECTIONS: ManagerSection[] = [
  {
    to: "/admin",
    label: "Overview",
    end: true,
    title: "Operations overview",
    description:
      "Upcoming reservations, recent activity, and occupancy across every NookSpace room.",
  },
  {
    to: "/admin/reservations",
    label: "Reservations",
    title: "Reservation management",
    description:
      "Search and filter bookings, inspect full details, and cancel eligible reservations safely.",
  },
  {
    to: "/admin/rooms",
    label: "Rooms",
    title: "Room management",
    description:
      "Publish new spaces, refine pricing and calendars, deactivate listings, and delete unused rooms.",
  },
  {
    to: "/admin/holidays",
    label: "Holidays",
    title: "Algerian public holidays",
    description:
      "Maintain the national holiday calendar that closes rooms which observe public holidays.",
  },
  {
    to: "/admin/closures",
    label: "Closures",
    title: "Room closures",
    description:
      "Schedule single-day closures for maintenance or events without breaking confirmed bookings.",
  },
  {
    to: "/admin/users",
    label: "Accounts",
    title: "Account management",
    description: "Promote or demote accounts and control who can sign in to NookSpace.",
  },
];

export function ManagerLayout() {
  const { pathname } = useLocation();
  const active =
    SECTIONS.find((section) =>
      section.end ? pathname === section.to : pathname.startsWith(section.to),
    ) ?? SECTIONS[0];

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="shell pt-10 md:pt-12">
          <p className="eyebrow">Manager workspace</p>
          <div className="mt-4 max-w-2xl">
            <h1 className="display-lg">{active.title}</h1>
            <p className="mt-3 text-base leading-7 text-muted-foreground">{active.description}</p>
          </div>
        </div>
        <nav
          aria-label="Manager sections"
          className="shell mt-8 flex gap-1 overflow-x-auto border-b border-transparent"
        >
          {SECTIONS.map((section) => (
            <NavLink
              key={section.to}
              to={section.to}
              end={section.end}
              className={({ isActive }) =>
                cn(
                  "relative whitespace-nowrap px-4 pb-4 pt-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
                  isActive
                    ? "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent"
                    : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              {section.label}
            </NavLink>
          ))}
        </nav>
      </section>
      <Outlet />
    </>
  );
}

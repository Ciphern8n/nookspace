import { ArrowUpRight, MapPin, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { formatPercent, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PriceBreakdown, Room } from "@/types/api";

import { Badge } from "./Badge";

interface RoomCardProps {
  room: Room;
  price?: PriceBreakdown;
  slotLabel?: string;
  className?: string;
}

export function RoomCard({ room, price, slotLabel, className }: RoomCardProps) {
  const finalPrice = price?.final_price ?? room.base_hourly_price;
  const hasDiscount = Boolean(price && price.discount_amount > 0);
  const visibleEquipment = room.equipment.slice(0, 3);
  const extraEquipment = room.equipment.length - visibleEquipment.length;

  return (
    <article className={cn("group h-full", className)}>
      <Link
        to={`/rooms/${room.id}`}
        className="flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-background shadow-card transition duration-300 hover:-translate-y-1 hover:border-foreground/15 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <div className="relative h-28 overflow-hidden bg-primary text-primary-foreground">
          <div aria-hidden="true" className="blueprint-grid-dark absolute inset-0 opacity-70" />
          <span
            aria-hidden="true"
            className="absolute -bottom-14 right-6 h-40 w-24 rounded-t-full border border-accent/60"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-14 right-2 h-28 w-12 rounded-t-full border border-primary-foreground/25"
          />
          <span className="absolute bottom-4 left-5 inline-flex items-center gap-1.5 text-sm font-medium text-primary-foreground/85">
            <Users className="size-4" aria-hidden="true" />
            Up to {room.capacity} {room.capacity === 1 ? "guest" : "guests"}
          </span>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0" aria-hidden="true" />
            {room.location}
          </p>
          <h3 className="mt-1.5 font-display text-xl font-bold leading-snug tracking-tight text-foreground">
            {room.name}
          </h3>
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
            {room.description}
          </p>

          {room.equipment.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {visibleEquipment.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-surface px-2.5 py-1 text-sm font-medium text-foreground"
                >
                  {item}
                </span>
              ))}
              {extraEquipment > 0 ? (
                <span className="rounded-full bg-surface px-2.5 py-1 text-sm font-medium text-muted-foreground">
                  +{extraEquipment} more
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-5">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm text-muted-foreground">{slotLabel ?? "Hourly rate"}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-2xl font-bold text-foreground">
                  {formatPrice(finalPrice)}
                </span>
                {hasDiscount && price ? (
                  <>
                    <span className="text-sm text-muted-foreground line-through">
                      {formatPrice(price.base_price)}
                    </span>
                    <Badge tone="accent" className="px-2.5 py-1">
                      −{formatPercent(price.discount_percentage)}
                    </Badge>
                  </>
                ) : null}
                {!price ? <span className="text-sm text-muted-foreground">/ hour</span> : null}
              </div>
            </div>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-foreground transition-colors duration-300 group-hover:bg-accent group-hover:text-accent-foreground">
              <ArrowUpRight className="size-5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}

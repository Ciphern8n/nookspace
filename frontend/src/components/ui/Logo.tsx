import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

export function LogoMark({
  inverted = false,
  className,
}: {
  inverted?: boolean;
  className?: string;
}) {
  const archColor = inverted ? "var(--color-background)" : "var(--color-primary)";
  const openingColor = inverted ? "var(--color-primary)" : "var(--color-background)";

  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={cn("size-9 shrink-0", className)}
      focusable="false"
    >
      <path d="M8 33V19C8 12.37 13.37 7 20 7s12 5.37 12 12v14H8Z" fill={archColor} />
      <path d="M14.5 33V19.5a5.5 5.5 0 0 1 11 0V33h-11Z" fill={openingColor} />
      <circle cx="22.7" cy="23.6" r="1.5" fill="var(--color-accent)" />
      <rect x="4" y="31" width="32" height="4" rx="2" fill="var(--color-accent)" />
    </svg>
  );
}

export function Logo({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <Link
      to="/"
      aria-label="NookSpace home"
      className={cn("inline-flex items-center gap-2.5 rounded-xl", className)}
    >
      <LogoMark inverted={inverted} />
      <span
        className={cn(
          "font-display text-2xl font-bold leading-none tracking-[-0.04em]",
          inverted ? "text-primary-foreground" : "text-foreground",
        )}
      >
        NookSpace
      </span>
    </Link>
  );
}

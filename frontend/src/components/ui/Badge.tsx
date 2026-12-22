import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type BadgeTone = "accent" | "neutral" | "muted" | "outline";

const tones: Record<BadgeTone, string> = {
  accent: "bg-accent text-accent-foreground",
  neutral: "bg-primary text-primary-foreground",
  muted: "bg-surface-strong text-foreground",
  outline: "border border-border bg-background text-foreground",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold leading-none",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

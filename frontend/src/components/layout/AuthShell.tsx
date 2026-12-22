import type { ReactNode } from "react";

import { Logo } from "@/components/ui/Logo";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell py-10 md:py-16">
      <div className="grid overflow-hidden rounded-[2rem] border border-border bg-background shadow-card lg:grid-cols-[0.95fr_1.05fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
          <div aria-hidden="true" className="blueprint-grid-dark absolute inset-0 opacity-60" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-16 h-80 w-52 rounded-t-full border border-accent/60"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-32 h-64 w-36 rounded-t-full border border-primary-foreground/15"
          />

          <div className="relative">
            <Logo inverted />
          </div>

          <div className="relative py-12">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">
              NookSpace
            </p>
            <p className="mt-4 max-w-sm font-display text-4xl font-bold leading-[1.08] tracking-[-0.03em]">
              Find your space. Focus on what matters.
            </p>
            <p className="mt-4 max-w-sm text-base leading-7 text-primary-foreground/75">
              Live availability, honest pricing and rooms built for deep work — all in one calm
              place.
            </p>
          </div>

          <p className="relative text-sm text-primary-foreground/65">
            Algiers · Oran · Constantine
          </p>
        </aside>

        <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">{children}</div>
      </div>
    </div>
  );
}

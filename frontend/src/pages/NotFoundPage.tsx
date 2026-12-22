import { DoorClosed } from "lucide-react";

import { ButtonLink } from "@/components/ui/Button";

export function NotFoundPage() {
  return (
    <section className="shell flex min-h-[62vh] flex-col items-center justify-center py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <DoorClosed className="size-6" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-6">404 · Not found</p>
      <h1 className="display-lg mt-4">This space doesn&apos;t exist.</h1>
      <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
        The page may have moved, or the room is no longer listed. Let&apos;s get you back to
        somewhere useful.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink to="/">Back to home</ButtonLink>
        <ButtonLink to="/rooms" variant="outline">
          Browse spaces
        </ButtonLink>
      </div>
    </section>
  );
}

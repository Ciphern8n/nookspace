import { ShieldAlert } from "lucide-react";

import { ButtonLink } from "@/components/ui/Button";
import { roleHome } from "@/lib/navigation";
import { useAuthStore } from "@/stores/authStore";

export function ForbiddenPage() {
  const user = useAuthStore((state) => state.user);

  return (
    <section className="shell flex min-h-[62vh] flex-col items-center justify-center py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <ShieldAlert className="size-6" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-6">403 · Access restricted</p>
      <h1 className="display-lg mt-4">This area is for managers.</h1>
      <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
        Your account doesn&apos;t have permission to open this page. If you think that&apos;s a
        mistake, contact a NookSpace manager.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink to={roleHome(user)}>Go to my dashboard</ButtonLink>
        <ButtonLink to="/rooms" variant="outline">
          Browse spaces
        </ButtonLink>
      </div>
    </section>
  );
}

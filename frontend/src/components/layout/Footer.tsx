import { Link } from "react-router-dom";

import { Logo } from "@/components/ui/Logo";
import { isManager, useAuthStore } from "@/stores/authStore";

const linkClass =
  "text-primary-foreground/75 underline-offset-4 transition-colors hover:text-primary-foreground hover:underline";

export function Footer() {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const year = new Date().getFullYear();
  const authed = Boolean(token && user);
  const manager = isManager(user);

  return (
    <footer className="bg-primary text-primary-foreground">
      <div className="shell grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <Logo inverted />
          <p className="mt-4 text-sm leading-6 text-primary-foreground/75">
            Calm, well-equipped rooms for students, freelancers and professionals across Algeria.
            Book by the hour and focus on what matters.
          </p>
          <p className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-accent">
            <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
            Algiers · Oran · Constantine
          </p>
        </div>

        <nav aria-label="Explore">
          <h2 className="font-display text-base font-semibold text-primary-foreground">Explore</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li>
              <Link className={linkClass} to="/rooms">
                Spaces
              </Link>
            </li>
            <li>
              <Link className={linkClass} to="/#how-it-works">
                How it works
              </Link>
            </li>
            <li>
              <Link className={linkClass} to="/#about">
                About NookSpace
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Account">
          <h2 className="font-display text-base font-semibold text-primary-foreground">Account</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {authed ? (
              <>
                <li>
                  <Link className={linkClass} to="/dashboard">
                    Dashboard
                  </Link>
                </li>
                <li>
                  <Link className={linkClass} to="/reservations">
                    My reservations
                  </Link>
                </li>
                <li>
                  <Link className={linkClass} to="/profile">
                    Profile
                  </Link>
                </li>
                {manager ? (
                  <li>
                    <Link className={linkClass} to="/admin">
                      Manager overview
                    </Link>
                  </li>
                ) : null}
              </>
            ) : (
              <>
                <li>
                  <Link className={linkClass} to="/login">
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link className={linkClass} to="/register">
                    Create an account
                  </Link>
                </li>
                <li>
                  <Link className={linkClass} to="/rooms">
                    Browse spaces
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>

      <div className="border-t border-primary-foreground/10">
        <div className="shell flex flex-col gap-2 py-5 text-sm text-primary-foreground/65 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} NookSpace. All rights reserved.</p>
          <p>Built for focused work in Algeria.</p>
        </div>
      </div>
    </footer>
  );
}

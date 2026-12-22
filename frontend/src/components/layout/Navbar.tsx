import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";

import { api } from "@/api/client";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { useToast } from "@/components/ui/Toast";
import { getFirstName, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isManager, useAuthStore } from "@/stores/authStore";

interface NavLinkItem {
  to: string;
  label: string;
}

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return cn(
    "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
  );
}

function hashLinkClass(current: string, target: string): string {
  return cn(
    "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    current === target ? "text-foreground" : "text-muted-foreground hover:text-foreground",
  );
}

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const clearSession = useAuthStore((state) => state.clearSession);
  const { pushToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const manager = isManager(user);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  async function handleSignOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.post("/api/auth/logout");
    } catch {
      // The local session is cleared even if the server call fails.
    } finally {
      clearSession();
      pushToast({
        variant: "success",
        title: "Signed out",
        description: "Your session has ended on this device.",
      });
      setLoggingOut(false);
      navigate("/");
    }
  }

  const authedLinks: NavLinkItem[] = [
    { to: "/rooms", label: "Spaces" },
    { to: "/dashboard", label: "Dashboard" },
    ...(manager ? [{ to: "/admin", label: "Admin" }] : []),
  ];
  const publicLinks: NavLinkItem[] = [
    { to: "/rooms", label: "Spaces" },
    { to: "/#how-it-works", label: "How it works" },
    { to: "/#about", label: "About" },
  ];
  const links = token && user ? authedLinks : publicLinks;

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/90">
      <div className="shell flex h-[4.5rem] items-center justify-between gap-4">
        <Logo />

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {links.map((item) =>
            item.to.includes("#") ? (
              <Link
                key={item.to}
                to={item.to}
                className={hashLinkClass(location.hash, item.to.split("/")[1] ?? "")}
              >
                {item.label}
              </Link>
            ) : (
              <NavLink key={item.to} to={item.to} className={navLinkClass}>
                {item.label}
              </NavLink>
            ),
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {token && user ? (
            <>
              <ButtonLink to="/rooms" size="sm">
                Book a space
              </ButtonLink>
              <Link
                to="/profile"
                aria-label={`Open profile for ${user.full_name}`}
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-primary font-display text-sm font-bold text-primary-foreground">
                  {getInitials(user.full_name)}
                </span>
                <span className="hidden xl:inline">{getFirstName(user.full_name)}</span>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                disabled={loggingOut}
                aria-label="Sign out"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden xl:inline">Sign out</span>
              </Button>
            </>
          ) : (
            <>
              <Link to="/login" className={buttonStyles({ variant: "ghost", size: "sm" })}>
                Sign in
              </Link>
              <ButtonLink to="/rooms" size="sm">
                Find a space
              </ButtonLink>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-xl border border-border text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? (
            <X className="size-5" aria-hidden="true" />
          ) : (
            <Menu className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen ? (
        <div id="mobile-navigation" className="border-t border-border bg-background lg:hidden">
          <nav aria-label="Mobile" className="shell flex flex-col gap-1 py-4">
            {links.map((item) =>
              item.to.includes("#") ? (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-xl px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-surface"
                >
                  {item.label}
                </Link>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "rounded-xl px-3 py-2.5 text-base font-medium transition-colors",
                      isActive ? "bg-surface text-foreground" : "text-foreground hover:bg-surface",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ),
            )}

            <div className="mt-3 flex flex-col gap-2 border-t border-border pt-4">
              {token && user ? (
                <>
                  <Link
                    to="/profile"
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-base font-medium text-foreground hover:bg-surface"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary font-display text-sm font-bold text-primary-foreground">
                      {getInitials(user.full_name)}
                    </span>
                    <span>
                      {user.full_name}
                      <span className="block text-sm font-normal text-muted-foreground">
                        View profile
                      </span>
                    </span>
                  </Link>
                  <ButtonLink to="/rooms" className="w-full">
                    Book a space
                  </ButtonLink>
                  <Button
                    variant="outline"
                    onClick={handleSignOut}
                    disabled={loggingOut}
                    className="w-full"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    {loggingOut ? "Signing out…" : "Sign out"}
                  </Button>
                </>
              ) : (
                <>
                  <ButtonLink to="/rooms" className="w-full">
                    Find a space
                  </ButtonLink>
                  <Link
                    to="/login"
                    className={buttonStyles({ variant: "outline", className: "w-full" })}
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

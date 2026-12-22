import type { User } from "@/types/api";

export interface BookingState {
  date: string;
  startTime: string;
  endTime: string;
}

export interface AuthRedirectState {
  from?: string;
  booking?: BookingState;
}

export function roleHome(user: Pick<User, "role"> | null | undefined): string {
  return user?.role === "MANAGER" ? "/admin" : "/dashboard";
}

export function safeRedirectPath(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

export function destinationFromState(state: unknown, user: Pick<User, "role"> | null): string {
  const fallback = roleHome(user);
  if (!state || typeof state !== "object") return fallback;
  const candidate = (state as AuthRedirectState).from;
  return safeRedirectPath(candidate, fallback);
}

export function bookingStateFromLocation(state: unknown): BookingState | undefined {
  if (!state || typeof state !== "object") return undefined;
  const booking = (state as AuthRedirectState).booking;
  if (!booking || typeof booking !== "object") return undefined;
  if (
    typeof booking.date !== "string" ||
    typeof booking.startTime !== "string" ||
    typeof booking.endTime !== "string"
  ) {
    return undefined;
  }
  return { date: booking.date, startTime: booking.startTime, endTime: booking.endTime };
}

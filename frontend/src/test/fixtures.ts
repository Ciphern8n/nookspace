import { toISODate, todayISO } from "@/lib/format";
import type {
  AdminDashboardStats,
  AdminReservation,
  AdminUser,
  Holiday,
  Room,
  RoomClosure,
  User,
} from "@/types/api";

export function isoOffset(days: number): string {
  const value = new Date();
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() + days);
  return toISODate(value);
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 7,
    full_name: "Nadia Manager",
    email: "nadia@nookspace.dz",
    role: "MANAGER",
    university_email: null,
    university_email_verified: false,
    is_active: true,
    created_at: "2026-12-01T09:00:00+00:00",
    ...overrides,
  };
}

export const managerUser = makeUser();
export const customerUser = makeUser({
  id: 8,
  full_name: "Yacine Customer",
  email: "yacine@nookspace.dz",
  role: "CUSTOMER",
});

export function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: 1,
    name: "Atlas Studio",
    description: "Bright room with a whiteboard.",
    capacity: 6,
    location: "Algiers Centre",
    base_hourly_price: 1500,
    is_active: true,
    closed_on_weekends: false,
    closed_on_holidays: true,
    equipment: ["Wi-Fi", "Whiteboard"],
    created_at: "2026-12-01T09:00:00+00:00",
    updated_at: "2026-12-01T09:00:00+00:00",
    ...overrides,
  };
}

export function makeReservation(overrides: Partial<AdminReservation> = {}): AdminReservation {
  return {
    id: 101,
    status: "CONFIRMED",
    reservation_date: isoOffset(4),
    start_time: "10:00:00",
    end_time: "12:00:00",
    base_price: 3000,
    discount_percentage: 30,
    discount_amount: 900,
    final_price: 2100,
    created_at: "2026-12-20T10:00:00+00:00",
    cancelled_at: null,
    can_cancel: true,
    can_reschedule: true,
    customer: { id: 12, full_name: "Alice Benali", email: "alice@example.dz" },
    room: { id: 1, name: "Atlas Studio", location: "Algiers Centre", capacity: 6 },
    ...overrides,
  };
}

export function makeAdminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 12,
    full_name: "Alice Benali",
    email: "alice@example.dz",
    role: "CUSTOMER",
    university_email_verified: true,
    is_active: true,
    created_at: "2026-12-10T09:00:00+00:00",
    reservation_count: 3,
    ...overrides,
  };
}

export function makeDashboard(overrides: Partial<AdminDashboardStats> = {}): AdminDashboardStats {
  const today = todayISO();
  return {
    total_rooms: 3,
    active_rooms: 2,
    inactive_rooms: 1,
    total_customers: 5,
    total_reservations: 4,
    active_reservations: 2,
    completed_reservations: 1,
    cancelled_reservations: 1,
    upcoming_count: 2,
    today_reservations: 1,
    cancellation_rate: 25,
    occupancy_rate: 1.3,
    upcoming_reservations: [makeReservation()],
    recent_activity: [
      {
        id: "reservation-101-created",
        kind: "RESERVATION_CREATED",
        title: "New reservation",
        detail: "Alice Benali booked Atlas Studio on 2027-01-03 · 10:00–12:00",
        timestamp: "2026-12-23T09:30:00+00:00",
        room_id: 1,
        reservation_id: 101,
      },
      {
        id: "holiday-1-created",
        kind: "HOLIDAY_CREATED",
        title: "Holiday added",
        detail: "Insight Day · 2027-01-05",
        timestamp: "2026-12-23T09:00:00+00:00",
        room_id: null,
        reservation_id: null,
      },
    ],
    daily_reservations: Array.from({ length: 14 }, (_, index) => ({
      date:
        index === 13
          ? today
          : (() => {
              const value = new Date();
              value.setHours(12, 0, 0, 0);
              value.setDate(value.getDate() - (13 - index));
              return toISODate(value);
            })(),
      created: index === 13 ? 2 : 0,
      confirmed: index === 13 ? 2 : 0,
      completed: 0,
      cancelled: 0,
    })),
    upcoming_load: Array.from({ length: 7 }, (_, index) => ({
      date: isoOffset(index),
      booked_hours: index === 1 ? 2 : 0,
      reservations: index === 1 ? 1 : 0,
    })),
    room_utilization: [
      {
        room_id: 1,
        room_name: "Atlas Studio",
        location: "Algiers Centre",
        reservations: 1,
        booked_hours: 2,
        bookable_hours: 156,
        utilization_rate: 1.3,
      },
    ],
    ...overrides,
  };
}

export function makeHoliday(overrides: Partial<Holiday> = {}): Holiday {
  return {
    id: 1,
    date: isoOffset(10),
    name: "Insight Day",
    country: "DZ",
    is_active: true,
    source: "MANAGER",
    created_at: "2026-12-20T10:00:00+00:00",
    updated_at: "2026-12-20T10:00:00+00:00",
    ...overrides,
  };
}

export function makeClosure(overrides: Partial<RoomClosure> = {}): RoomClosure {
  return {
    id: 1,
    room_id: 1,
    date: isoOffset(5),
    reason: "Deep cleaning",
    created_at: "2026-12-20T10:00:00+00:00",
    room: { id: 1, name: "Atlas Studio", location: "Algiers Centre", capacity: 6 },
    confirmed_reservations: 0,
    ...overrides,
  };
}

export interface SwrLike<T> {
  data: T | undefined;
  error: unknown;
  isLoading: boolean;
  isValidating: boolean;
  mutate: () => Promise<unknown>;
}

export function swrData<T>(data: T): SwrLike<T> {
  return {
    data,
    error: undefined,
    isLoading: false,
    isValidating: false,
    mutate: async () => undefined,
  };
}

export function swrLoading<T>(): SwrLike<T> {
  return {
    data: undefined,
    error: undefined,
    isLoading: true,
    isValidating: false,
    mutate: async () => undefined,
  };
}

export function swrError<T>(error: unknown): SwrLike<T> {
  return {
    data: undefined,
    error,
    isLoading: false,
    isValidating: false,
    mutate: async () => undefined,
  };
}

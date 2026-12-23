export type Role = "CUSTOMER" | "MANAGER";

export interface User {
  id: number;
  full_name: string;
  email: string;
  role: Role;
  university_email: string | null;
  university_email_verified: boolean;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export interface UniversityVerificationRequestResponse {
  message: string;
  resend_after_seconds: number;
  expires_in_minutes: number;
}

export interface Room {
  id: number;
  name: string;
  description: string;
  capacity: number;
  location: string;
  base_hourly_price: number;
  is_active: boolean;
  closed_on_weekends: boolean;
  closed_on_holidays: boolean;
  equipment: string[];
  created_at: string;
  updated_at: string;
}

export interface RoomBrief {
  id: number;
  name: string;
  location: string;
  capacity: number;
}

export type DiscountReason = "OFF_PEAK" | "UNIVERSITY_EMAIL";

export interface PriceBreakdown {
  duration_hours: number;
  base_price: number;
  discount_percentage: number;
  discount_amount: number;
  final_price: number;
  off_peak: boolean;
  university_eligible: boolean;
  discount_eligible: boolean;
  discount_reasons: DiscountReason[];
}

export interface AvailabilityRoom {
  room: Room;
  price: PriceBreakdown;
}

export interface AvailabilityParams {
  date: string;
  start_time: string;
  end_time: string;
  min_capacity?: number;
  equipment?: string;
  location?: string;
  search?: string;
}

export interface ReservationPayload {
  room_id: number;
  reservation_date: string;
  start_time: string;
  end_time: string;
}

export interface ReschedulePayload {
  reservation_date: string;
  start_time: string;
  end_time: string;
}

export interface PasswordResetRequestResponse {
  message: string;
  expires_in_minutes: number;
}

export type ReservationStatus = "CONFIRMED" | "CANCELLED" | "COMPLETED";

export interface Reservation {
  id: number;
  user_id: number;
  room_id: number;
  reservation_date: string;
  start_time: string;
  end_time: string;
  base_price: number;
  discount_percentage: number;
  discount_amount: number;
  final_price: number;
  status: ReservationStatus;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
  room: RoomBrief;
}

export interface ReservationDayPoint {
  date: string;
  created: number;
  confirmed: number;
  completed: number;
  cancelled: number;
}

export interface UpcomingDayLoad {
  date: string;
  booked_hours: number;
  reservations: number;
}

export interface RoomUtilizationItem {
  room_id: number;
  room_name: string;
  location: string;
  reservations: number;
  booked_hours: number;
  bookable_hours: number;
  utilization_rate: number;
}

export type AdminActivityKind =
  "RESERVATION_CREATED" | "RESERVATION_CANCELLED" | "CLOSURE_CREATED" | "HOLIDAY_CREATED";

export interface AdminActivityItem {
  id: string;
  kind: AdminActivityKind;
  title: string;
  detail: string;
  timestamp: string;
  room_id: number | null;
  reservation_id: number | null;
}

export interface AdminDashboardStats {
  total_rooms: number;
  active_rooms: number;
  inactive_rooms: number;
  total_customers: number;
  total_reservations: number;
  active_reservations: number;
  completed_reservations: number;
  cancelled_reservations: number;
  upcoming_count: number;
  today_reservations: number;
  cancellation_rate: number;
  occupancy_rate: number;
  upcoming_reservations: AdminReservation[];
  recent_activity: AdminActivityItem[];
  daily_reservations: ReservationDayPoint[];
  upcoming_load: UpcomingDayLoad[];
  room_utilization: RoomUtilizationItem[];
}

export interface AdminCustomer {
  id: number;
  full_name: string;
  email: string;
}

export interface AdminReservation {
  id: number;
  status: ReservationStatus;
  reservation_date: string;
  start_time: string;
  end_time: string;
  base_price: number;
  discount_percentage: number;
  discount_amount: number;
  final_price: number;
  created_at: string;
  cancelled_at: string | null;
  can_cancel: boolean;
  can_reschedule: boolean;
  customer: AdminCustomer;
  room: RoomBrief;
}

export interface RoomPayload {
  name: string;
  description: string;
  capacity: number;
  location: string;
  base_hourly_price: number;
  is_active: boolean;
  closed_on_weekends: boolean;
  closed_on_holidays: boolean;
  equipment: string[];
}

export interface Holiday {
  id: number;
  date: string;
  name: string;
  country: string;
  is_active: boolean;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface PublicHoliday {
  date: string;
  name: string;
  country: string;
}

export interface HolidayCreatePayload {
  date: string;
  name: string;
  country?: string;
}

export interface HolidayUpdatePayload {
  name?: string;
  is_active?: boolean;
}

export interface RoomClosure {
  id: number;
  room_id: number;
  date: string;
  reason: string | null;
  created_at: string;
  room: RoomBrief;
  confirmed_reservations: number;
}

export interface PublicRoomClosure {
  id: number;
  room_id: number;
  date: string;
  reason: string | null;
  created_at: string;
}

export interface RoomClosureCreatePayload {
  room_id: number;
  date: string;
  reason?: string | null;
}

export interface RoomClosureUpdatePayload {
  date?: string;
  reason?: string | null;
}

export interface AdminUser extends AdminCustomer {
  role: Role;
  university_email_verified: boolean;
  is_active: boolean;
  created_at: string;
  reservation_count: number;
}

export interface AdminUserUpdatePayload {
  role?: Role;
  is_active?: boolean;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiErrorField {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: ApiErrorField[];
  };
}

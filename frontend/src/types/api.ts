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

export interface AdminDashboardStats {
  total_rooms: number;
  active_rooms: number;
  inactive_rooms: number;
  total_customers: number;
  total_reservations: number;
  active_reservations: number;
  completed_reservations: number;
  cancelled_reservations: number;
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
  customer: AdminCustomer;
  room: RoomBrief;
}

export interface AdminUser extends AdminCustomer {
  role: Role;
  university_email_verified: boolean;
  is_active: boolean;
  created_at: string;
  reservation_count: number;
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

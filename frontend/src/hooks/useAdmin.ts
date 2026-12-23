import useSWR, { mutate } from "swr";

import { api } from "@/api/client";
import { fetcher } from "@/api/fetcher";
import { buildQuery } from "@/hooks/useRooms";
import { useAuthStore } from "@/stores/authStore";
import type {
  AdminDashboardStats,
  AdminReservation,
  AdminUser,
  AdminUserUpdatePayload,
  Holiday,
  HolidayCreatePayload,
  HolidayUpdatePayload,
  Paged,
  PasswordResetRequestResponse,
  ReservationStatus,
  ReschedulePayload,
  Room,
  RoomClosure,
  RoomClosureCreatePayload,
  RoomClosureUpdatePayload,
  RoomPayload,
} from "@/types/api";

export interface AdminReservationQuery {
  status?: ReservationStatus | "";
  room_id?: number | "";
  search?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}

export interface AdminClosureQuery {
  room_id?: number | "";
  date_from?: string;
  date_to?: string;
}

function reservationQueryString(filters: AdminReservationQuery): string {
  return buildQuery({
    status: filters.status || undefined,
    room_id: filters.room_id === "" ? undefined : filters.room_id,
    search: filters.search?.trim() || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
    page: filters.page ?? 1,
    page_size: filters.page_size ?? 20,
  });
}

export function useAdminDashboard() {
  const token = useAuthStore((state) => state.token);
  return useSWR<AdminDashboardStats>(token ? "/api/admin/dashboard" : null, fetcher);
}

export function useAdminReservations(filters: AdminReservationQuery = {}) {
  const token = useAuthStore((state) => state.token);
  return useSWR<Paged<AdminReservation>>(
    token ? `/api/admin/reservations?${reservationQueryString(filters)}` : null,
    fetcher,
    { keepPreviousData: true },
  );
}

export function useAdminReservation(reservationId: number | null) {
  const token = useAuthStore((state) => state.token);
  return useSWR<AdminReservation>(
    token && reservationId !== null ? `/api/admin/reservations/${reservationId}` : null,
    fetcher,
  );
}

export function useAdminUsers(page = 1, pageSize = 6, search = "") {
  const token = useAuthStore((state) => state.token);
  const query = buildQuery({
    page,
    page_size: pageSize,
    search: search.trim() || undefined,
  });
  return useSWR<Paged<AdminUser>>(token ? `/api/admin/users?${query}` : null, fetcher, {
    keepPreviousData: true,
  });
}

export function useAdminHolidays(options: { year?: number; includeInactive?: boolean } = {}) {
  const token = useAuthStore((state) => state.token);
  const query = buildQuery({
    year: options.year,
    include_inactive:
      options.includeInactive === undefined ? undefined : String(options.includeInactive),
  });
  return useSWR<Holiday[]>(token ? `/api/admin/holidays?${query}` : null, fetcher);
}

export function useAdminClosures(filters: AdminClosureQuery = {}) {
  const token = useAuthStore((state) => state.token);
  const query = buildQuery({
    room_id: filters.room_id === "" ? undefined : filters.room_id,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  });
  return useSWR<RoomClosure[]>(token ? `/api/admin/closures?${query}` : null, fetcher);
}

export function useManagerRooms() {
  const token = useAuthStore((state) => state.token);
  return useSWR<Room[]>(token ? "/api/rooms?include_inactive=true" : null, fetcher);
}

export function useEquipmentNames() {
  return useSWR<string[]>("/api/rooms/equipment", fetcher);
}

export async function createRoomRequest(payload: RoomPayload): Promise<Room> {
  const response = await api.post<Room>("/api/rooms", payload);
  return response.data;
}

export async function updateRoomRequest(
  roomId: number,
  payload: Partial<RoomPayload>,
): Promise<Room> {
  const response = await api.patch<Room>(`/api/rooms/${roomId}`, payload);
  return response.data;
}

export async function deleteRoomRequest(roomId: number): Promise<"deleted" | "deactivated"> {
  const response = await api.delete(`/api/rooms/${roomId}`);
  const outcome = String(response.headers["x-room-delete-result"] ?? "");
  return outcome === "deactivated" ? "deactivated" : "deleted";
}

export async function createHolidayRequest(payload: HolidayCreatePayload): Promise<Holiday> {
  const response = await api.post<Holiday>("/api/admin/holidays", payload);
  return response.data;
}

export async function updateHolidayRequest(
  holidayId: number,
  payload: HolidayUpdatePayload,
): Promise<Holiday> {
  const response = await api.patch<Holiday>(`/api/admin/holidays/${holidayId}`, payload);
  return response.data;
}

export async function createClosureRequest(
  payload: RoomClosureCreatePayload,
): Promise<RoomClosure> {
  const response = await api.post<RoomClosure>("/api/admin/closures", payload);
  return response.data;
}

export async function updateClosureRequest(
  closureId: number,
  payload: RoomClosureUpdatePayload,
): Promise<RoomClosure> {
  const response = await api.patch<RoomClosure>(`/api/admin/closures/${closureId}`, payload);
  return response.data;
}

export async function deleteClosureRequest(closureId: number): Promise<void> {
  await api.delete(`/api/admin/closures/${closureId}`);
}

export async function cancelAdminReservationRequest(
  reservationId: number,
): Promise<AdminReservation> {
  const response = await api.patch<AdminReservation>(
    `/api/admin/reservations/${reservationId}/cancel`,
  );
  return response.data;
}

export async function updateAdminUserRequest(
  userId: number,
  payload: AdminUserUpdatePayload,
): Promise<AdminUser> {
  const response = await api.patch<AdminUser>(`/api/admin/users/${userId}`, payload);
  return response.data;
}

export async function rescheduleAdminReservationRequest(
  reservationId: number,
  payload: ReschedulePayload,
): Promise<AdminReservation> {
  const response = await api.patch<AdminReservation>(
    `/api/admin/reservations/${reservationId}/reschedule`,
    payload,
  );
  return response.data;
}

export async function sendPasswordResetRequest(
  userId: number,
): Promise<PasswordResetRequestResponse> {
  const response = await api.post<PasswordResetRequestResponse>(
    `/api/admin/users/${userId}/password-reset`,
  );
  return response.data;
}

export function refreshManagerCaches(): Promise<unknown> {
  return mutate((key) => {
    if (typeof key !== "string") return false;
    return key.startsWith("/api/admin") || key.startsWith("/api/rooms");
  });
}

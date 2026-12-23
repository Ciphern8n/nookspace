import { mutate } from "swr";
import useSWR from "swr";

import { api } from "@/api/client";
import { fetcher } from "@/api/fetcher";
import { useAuthStore } from "@/stores/authStore";
import type { Reservation, ReservationPayload, ReschedulePayload } from "@/types/api";

export function useMyReservations() {
  const token = useAuthStore((state) => state.token);
  return useSWR<Reservation[]>(token ? "/api/reservations/me" : null, fetcher);
}

export async function createReservationRequest(payload: ReservationPayload): Promise<Reservation> {
  const response = await api.post<Reservation>("/api/reservations", payload);
  return response.data;
}

export async function cancelReservationRequest(reservationId: number): Promise<Reservation> {
  const response = await api.patch<Reservation>(`/api/reservations/${reservationId}/cancel`);
  return response.data;
}

export async function rescheduleReservationRequest(
  reservationId: number,
  payload: ReschedulePayload,
): Promise<Reservation> {
  const response = await api.patch<Reservation>(
    `/api/reservations/${reservationId}/reschedule`,
    payload,
  );
  return response.data;
}

export function refreshBookingCaches(): Promise<unknown> {
  return mutate((key) => {
    if (typeof key === "string") return key === "/api/reservations/me";
    return Array.isArray(key) && key[0] === "availability";
  });
}

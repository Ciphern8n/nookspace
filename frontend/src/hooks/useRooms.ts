import useSWR from "swr";

import { fetcher } from "@/api/fetcher";
import { useAuthStore } from "@/stores/authStore";
import type { AvailabilityParams, AvailabilityRoom, Room } from "@/types/api";

type QueryValue = string | number | undefined | null;

export function buildQuery(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return search.toString();
}

export function useRooms() {
  return useSWR<Room[]>("/api/rooms", fetcher);
}

export function useRoom(roomId: number | null) {
  return useSWR<Room>(roomId !== null ? `/api/rooms/${roomId}` : null, fetcher);
}

export function useAvailability(params: AvailabilityParams | null) {
  const hasToken = useAuthStore((state) => Boolean(state.token));
  const query = params ? buildQuery({ ...params }) : "";
  const key = params ? (["availability", query, hasToken ? "member" : "guest"] as const) : null;

  return useSWR<AvailabilityRoom[]>(
    key,
    ([, queryString]) => fetcher<AvailabilityRoom[]>(`/api/rooms/availability?${queryString}`),
    { keepPreviousData: true },
  );
}

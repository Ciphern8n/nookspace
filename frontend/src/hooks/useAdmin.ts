import useSWR from "swr";

import { fetcher } from "@/api/fetcher";
import { useAuthStore } from "@/stores/authStore";
import type { AdminDashboardStats, AdminReservation, AdminUser, Paged } from "@/types/api";

export function useAdminDashboard() {
  const token = useAuthStore((state) => state.token);
  return useSWR<AdminDashboardStats>(token ? "/api/admin/dashboard" : null, fetcher);
}

export function useAdminReservations(page = 1, pageSize = 8) {
  const token = useAuthStore((state) => state.token);
  return useSWR<Paged<AdminReservation>>(
    token ? `/api/admin/reservations?page=${page}&page_size=${pageSize}` : null,
    fetcher,
  );
}

export function useAdminUsers(page = 1, pageSize = 6) {
  const token = useAuthStore((state) => state.token);
  return useSWR<Paged<AdminUser>>(
    token ? `/api/admin/users?page=${page}&page_size=${pageSize}` : null,
    fetcher,
  );
}

import useSWR from "swr";

import { getApiError } from "@/api/client";
import { fetcher } from "@/api/fetcher";
import { useAuthStore } from "@/stores/authStore";
import type { User } from "@/types/api";

export function useSessionSync(): void {
  const token = useAuthStore((state) => state.token);
  const setUser = useAuthStore((state) => state.setUser);
  const clearSession = useAuthStore((state) => state.clearSession);

  useSWR<User>(token ? "/api/auth/me" : null, fetcher, {
    revalidateOnFocus: true,
    shouldRetryOnError: false,
    onSuccess: (user) => {
      setUser(user);
    },
    onError: (error) => {
      const info = getApiError(error);
      if (info.status === 401 || info.status === 403) {
        clearSession();
      }
    },
  });
}

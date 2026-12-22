import { mutate as mutateCache } from "swr";
import { create } from "zustand";

import { clearStoredSession, readStoredSession, writeStoredSession } from "@/api/client";
import type { User } from "@/types/api";

interface AuthState {
  token: string | null;
  user: User | null;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  clearSession: () => void;
}

const stored = readStoredSession();

function clearClientCaches(): void {
  void mutateCache(() => true, undefined, { revalidate: false });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: stored?.token ?? null,
  user: stored?.user ?? null,
  setSession: (token, user) => {
    clearClientCaches();
    writeStoredSession({ token, user });
    set({ token, user });
  },
  setUser: (user) => {
    const token = get().token;
    if (token) writeStoredSession({ token, user });
    set({ user });
  },
  clearSession: () => {
    clearStoredSession();
    clearClientCaches();
    set({ token: null, user: null });
  },
}));

export function isManager(user: User | null | undefined): boolean {
  return user?.role === "MANAGER";
}

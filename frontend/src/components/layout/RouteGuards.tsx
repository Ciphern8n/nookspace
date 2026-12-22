import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { ForbiddenPage } from "@/pages/ForbiddenPage";
import { useAuthStore } from "@/stores/authStore";
import type { Role } from "@/types/api";

export function RequireAuth({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (!token || !user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  if (roles && !roles.includes(user.role)) {
    return <ForbiddenPage />;
  }

  return <>{children}</>;
}

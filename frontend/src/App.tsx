import { BrowserRouter, Route, Routes } from "react-router-dom";

import { AppLayout } from "@/components/layout/AppLayout";
import { RequireAuth } from "@/components/layout/RouteGuards";
import { ManagerLayout } from "@/components/manager/ManagerLayout";
import { ToastProvider } from "@/components/ui/Toast";
import { useSessionSync } from "@/hooks/useSession";
import { AdminClosuresPage } from "@/pages/AdminClosuresPage";
import { AdminDashboardPage } from "@/pages/AdminDashboardPage";
import { AdminHolidaysPage } from "@/pages/AdminHolidaysPage";
import { AdminReservationsPage } from "@/pages/AdminReservationsPage";
import { AdminRoomsPage } from "@/pages/AdminRoomsPage";
import { AdminUsersPage } from "@/pages/AdminUsersPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { HomePage } from "@/pages/HomePage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ReservationsPage } from "@/pages/ReservationsPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { RoomDetailPage } from "@/pages/RoomDetailPage";
import { RoomsPage } from "@/pages/RoomsPage";

function SessionSync() {
  useSessionSync();
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SessionSync />
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<HomePage />} />
            <Route path="rooms" element={<RoomsPage />} />
            <Route path="rooms/:roomId" element={<RoomDetailPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="reset-password" element={<ResetPasswordPage />} />
            <Route
              path="dashboard"
              element={
                <RequireAuth>
                  <DashboardPage />
                </RequireAuth>
              }
            />
            <Route
              path="reservations"
              element={
                <RequireAuth>
                  <ReservationsPage />
                </RequireAuth>
              }
            />
            <Route
              path="profile"
              element={
                <RequireAuth>
                  <ProfilePage />
                </RequireAuth>
              }
            />
            <Route
              path="admin"
              element={
                <RequireAuth roles={["MANAGER"]}>
                  <ManagerLayout />
                </RequireAuth>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="reservations" element={<AdminReservationsPage />} />
              <Route path="rooms" element={<AdminRoomsPage />} />
              <Route path="holidays" element={<AdminHolidaysPage />} />
              <Route path="closures" element={<AdminClosuresPage />} />
              <Route path="users" element={<AdminUsersPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}

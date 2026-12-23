import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { ManagerLayout } from "@/components/manager/ManagerLayout";
import { RequireAuth } from "@/components/layout/RouteGuards";
import { customerUser, managerUser } from "@/test/fixtures";
import { useAuthStore } from "@/stores/authStore";

function renderManagerRoutes(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<div>Login page</div>} />
        <Route
          path="/admin"
          element={
            <RequireAuth roles={["MANAGER"]}>
              <ManagerLayout />
            </RequireAuth>
          }
        >
          <Route index element={<div>Dashboard content</div>} />
          <Route path="reservations" element={<div>Reservations content</div>} />
          <Route path="rooms" element={<div>Rooms content</div>} />
          <Route path="holidays" element={<div>Holidays content</div>} />
          <Route path="closures" element={<div>Closures content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  useAuthStore.setState({ token: null, user: null });
});

describe("manager routes", () => {
  it("redirects anonymous visitors to the login page", () => {
    renderManagerRoutes("/admin/reservations");
    expect(screen.getByText("Login page")).toBeInTheDocument();
    expect(screen.queryByText("Reservations content")).not.toBeInTheDocument();
  });

  it("blocks customers from every manager route", () => {
    useAuthStore.setState({ token: "customer-token", user: customerUser });
    renderManagerRoutes("/admin/rooms");
    expect(screen.getByText("This area is for managers.")).toBeInTheDocument();
    expect(screen.queryByText("Rooms content")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Manager sections" })).not.toBeInTheDocument();
  });

  it("shows the manager workspace navigation and nested section to managers", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ token: "manager-token", user: managerUser });
    renderManagerRoutes("/admin/reservations");

    expect(
      screen.getByRole("heading", { level: 1, name: "Reservation management" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Reservations content")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Manager sections" });
    const reservationsLink = screen.getByRole("link", { name: "Reservations" });
    expect(reservationsLink).toHaveAttribute("aria-current", "page");
    expect(nav).toContainElement(reservationsLink);

    await user.click(screen.getByRole("link", { name: "Holidays" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Algerian public holidays" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Holidays content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Holidays" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    for (const label of ["Overview", "Rooms", "Closures"]) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
  });
});

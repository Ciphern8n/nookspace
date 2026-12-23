import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminDashboardPage } from "@/pages/AdminDashboardPage";
import {
  makeAdminUser,
  makeDashboard,
  swrData,
  swrError,
  swrLoading,
} from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useAdminDashboard: vi.fn(),
  useAdminUsers: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdminDashboard: mocks.useAdminDashboard,
  useAdminUsers: mocks.useAdminUsers,
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminDashboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.useAdminDashboard.mockReturnValue(swrData(makeDashboard()));
  mocks.useAdminUsers.mockReturnValue(
    swrData({
      items: [makeAdminUser({ full_name: "Recent Account" })],
      total: 1,
      page: 1,
      page_size: 6,
    }),
  );
});

describe("AdminDashboardPage", () => {
  it("renders occupancy stats, charts, upcoming reservations and activity", () => {
    renderPage();

    expect(screen.getByText("Occupancy rate")).toBeInTheDocument();
    expect(screen.getAllByText("1.3%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("25%").length).toBeGreaterThan(0);
    expect(screen.getByText("2/3")).toBeInTheDocument();

    expect(screen.getByText("Bookings created")).toBeInTheDocument();
    expect(screen.getByText("Upcoming load")).toBeInTheDocument();
    expect(screen.getByText("Room utilization")).toBeInTheDocument();
    expect(screen.getByText("Reservation mix")).toBeInTheDocument();

    expect(screen.getAllByText("Upcoming reservations").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Alice Benali")).toBeInTheDocument();
    expect(screen.getAllByText("Atlas Studio").length).toBeGreaterThan(0);
    expect(screen.getByText("Recent activity")).toBeInTheDocument();
    expect(screen.getByText("New reservation")).toBeInTheDocument();
    expect(screen.getByText("Holiday added")).toBeInTheDocument();
    expect(screen.getByText("Recent Account")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /bookings created per day over the last 14 days/i }),
    ).toBeInTheDocument();
  });

  it("shows empty states when there is no operational data", () => {
    mocks.useAdminDashboard.mockReturnValue(
      swrData(
        makeDashboard({
          total_reservations: 0,
          active_reservations: 0,
          completed_reservations: 0,
          cancelled_reservations: 0,
          upcoming_count: 0,
          today_reservations: 0,
          occupancy_rate: 0,
          cancellation_rate: 0,
          upcoming_reservations: [],
          recent_activity: [],
          room_utilization: [],
          daily_reservations: makeDashboard().daily_reservations.map((point) => ({
            ...point,
            created: 0,
            confirmed: 0,
          })),
          upcoming_load: makeDashboard().upcoming_load.map((day) => ({
            ...day,
            booked_hours: 0,
            reservations: 0,
          })),
        }),
      ),
    );
    renderPage();

    expect(screen.getByText("No upcoming sessions")).toBeInTheDocument();
    expect(screen.getByText("Nothing has happened yet")).toBeInTheDocument();
    expect(screen.getByText("No active rooms to measure yet.")).toBeInTheDocument();
    expect(screen.getByText("No reservations recorded yet.")).toBeInTheDocument();
  });

  it("shows the loading skeleton", () => {
    mocks.useAdminDashboard.mockReturnValue(swrLoading());
    mocks.useAdminUsers.mockReturnValue(swrLoading());
    renderPage();
    expect(screen.getByRole("status", { name: "Loading dashboard" })).toBeInTheDocument();
  });

  it("shows an error state and retries the request", async () => {
    const user = userEvent.setup();
    const mutate = vi.fn(async () => undefined);
    mocks.useAdminDashboard.mockReturnValue({
      ...swrError(new Error("boom")),
      mutate,
    });
    renderPage();

    expect(screen.getByText("We couldn't load the dashboard")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminReservationsPage } from "@/pages/AdminReservationsPage";
import { ToastProvider } from "@/components/ui/Toast";
import {
  makeReservation,
  makeRoom,
  swrData,
  swrError,
  swrLoading,
} from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useAdminReservations: vi.fn(),
  useAdminReservation: vi.fn(),
  useManagerRooms: vi.fn(),
  cancelAdminReservationRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdminReservations: mocks.useAdminReservations,
  useAdminReservation: mocks.useAdminReservation,
  useManagerRooms: mocks.useManagerRooms,
  cancelAdminReservationRequest: mocks.cancelAdminReservationRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AdminReservationsPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.useAdminReservations.mockReturnValue(
    swrData({ items: [makeReservation()], total: 1, page: 1, page_size: 10 }),
  );
  mocks.useAdminReservation.mockReturnValue(swrData(makeReservation()));
  mocks.useManagerRooms.mockReturnValue(swrData([makeRoom()]));
  mocks.cancelAdminReservationRequest.mockResolvedValue(
    makeReservation({ status: "CANCELLED", can_cancel: false }),
  );
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
});

describe("AdminReservationsPage", () => {
  it("renders reservations and applies the search filter", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("Alice Benali")).toBeInTheDocument();
    expect(screen.getByText("alice@example.dz")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Atlas Studio")).toBeInTheDocument();
    expect(screen.getByText("1 reservation match the current filters.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search"), "Alice");
    await user.click(screen.getByRole("button", { name: "Apply search" }));

    await waitFor(() => {
      const lastCall = mocks.useAdminReservations.mock.calls.at(-1)?.[0];
      expect(lastCall).toMatchObject({ search: "Alice", page: 1 });
    });
  });

  it("changes filters and clears them", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Status"), "CANCELLED");
    await waitFor(() => {
      expect(mocks.useAdminReservations.mock.calls.at(-1)?.[0]).toMatchObject({
        status: "CANCELLED",
        page: 1,
      });
    });

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => {
      expect(mocks.useAdminReservations.mock.calls.at(-1)?.[0]).toMatchObject({
        status: "",
        search: "",
        page: 1,
      });
    });
  });

  it("opens details and cancels an eligible reservation through the confirmation", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: /View details for reservation 101/i }));
    const detailDialog = await screen.findByRole("dialog", { name: "Reservation details" });
    expect(within(detailDialog).getByText("Booking #101 · Alice Benali")).toBeInTheDocument();
    expect(within(detailDialog).getByText(/Base price/)).toBeInTheDocument();

    await user.click(within(detailDialog).getByRole("button", { name: "Cancel reservation" }));
    const confirmDialog = screen.getByRole("dialog", { name: "Cancel this reservation?" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Cancel reservation" }));

    await waitFor(() => {
      expect(mocks.cancelAdminReservationRequest).toHaveBeenCalledWith(101);
    });
    expect(mocks.refreshManagerCaches).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByText("Reservation cancelled")).toBeInTheDocument();
    });
  });

  it("disables cancellation for reservations that can no longer be cancelled", async () => {
    const user = userEvent.setup();
    mocks.useAdminReservation.mockReturnValue(
      swrData(
        makeReservation({
          status: "COMPLETED",
          can_cancel: false,
        }),
      ),
    );
    renderPage();

    await user.click(screen.getByRole("button", { name: /View details for reservation 101/i }));
    const detailDialog = await screen.findByRole("dialog", { name: "Reservation details" });
    expect(
      within(detailDialog).getByText("Completed reservations cannot be cancelled."),
    ).toBeInTheDocument();
    expect(
      within(detailDialog).queryByRole("button", { name: "Cancel reservation" }),
    ).not.toBeInTheDocument();
  });

  it("shows loading, empty, and error states", () => {
    mocks.useAdminReservations.mockReturnValue(swrLoading());
    const { unmount } = renderPage();
    expect(screen.getByRole("status", { name: "Loading reservations" })).toBeInTheDocument();
    unmount();

    mocks.useAdminReservations.mockReturnValue(
      swrData({ items: [], total: 0, page: 1, page_size: 10 }),
    );
    const empty = renderPage();
    expect(screen.getByText("No reservations yet")).toBeInTheDocument();
    empty.unmount();

    mocks.useAdminReservations.mockReturnValue(swrError(new Error("failed")));
    renderPage();
    expect(screen.getByText("We couldn't load reservations")).toBeInTheDocument();
  });
});

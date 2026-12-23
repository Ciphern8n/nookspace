import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminRoomsPage } from "@/pages/AdminRoomsPage";
import { ToastProvider } from "@/components/ui/Toast";
import { makeRoom, swrData, swrError, swrLoading } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useManagerRooms: vi.fn(),
  createRoomRequest: vi.fn(),
  updateRoomRequest: vi.fn(),
  deleteRoomRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useManagerRooms: mocks.useManagerRooms,
  createRoomRequest: mocks.createRoomRequest,
  updateRoomRequest: mocks.updateRoomRequest,
  deleteRoomRequest: mocks.deleteRoomRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

function renderPage() {
  return render(
    <ToastProvider>
      <AdminRoomsPage />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mocks.useManagerRooms.mockReturnValue(
    swrData([
      makeRoom(),
      makeRoom({ id: 2, name: "Sahara Hall", location: "Oran", is_active: false }),
    ]),
  );
  mocks.createRoomRequest.mockResolvedValue(makeRoom({ id: 3, name: "New Space" }));
  mocks.updateRoomRequest.mockResolvedValue(makeRoom({ is_active: false }));
  mocks.deleteRoomRequest.mockResolvedValue("deactivated");
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
});

describe("AdminRoomsPage", () => {
  it("lists rooms with status and supports deactivating a room", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("2 rooms · 1 active · 1 inactive")).toBeInTheDocument();
    expect(screen.getByText("Atlas Studio")).toBeInTheDocument();
    expect(screen.getByText("Sahara Hall")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deactivate Atlas Studio" }));
    await waitFor(() => {
      expect(mocks.updateRoomRequest).toHaveBeenCalledWith(1, { is_active: false });
    });
    expect(mocks.refreshManagerCaches).toHaveBeenCalled();
    expect(await screen.findByText("Room deactivated")).toBeInTheDocument();
  });

  it("filters rooms with the search input", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("Search rooms"), "sahara");
    expect(screen.queryByText("Atlas Studio")).not.toBeInTheDocument();
    expect(screen.getByText("Sahara Hall")).toBeInTheDocument();
  });

  it("deletes a room and reports when history kept it as deactivated", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Delete Sahara Hall" }));
    const confirmDialog = screen.getByRole("dialog", { name: "Delete Sahara Hall?" });
    expect(confirmDialog).toHaveTextContent("reservation history are deactivated");
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete room" }));

    await waitFor(() => {
      expect(mocks.deleteRoomRequest).toHaveBeenCalledWith(2);
    });
    expect(await screen.findByText("Room deactivated")).toBeInTheDocument();
    expect(
      screen.getByText(/Sahara Hall has reservation history, so it was deactivated/),
    ).toBeInTheDocument();
  });

  it("creates a room with validated input", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "New room" }));
    const dialog = screen.getByRole("dialog", { name: "New room" });

    await user.click(within(dialog).getByRole("button", { name: "Create room" }));
    expect(
      within(dialog).getByText("Enter a room name of at least 2 characters."),
    ).toBeInTheDocument();
    expect(mocks.createRoomRequest).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/^Name/), "New Space");
    await user.type(within(dialog).getByLabelText(/^Location/), "Oran");
    await user.clear(within(dialog).getByLabelText(/^Capacity/));
    await user.type(within(dialog).getByLabelText(/^Capacity/), "8");
    await user.type(within(dialog).getByLabelText(/^Hourly price/), "1200");
    await user.type(within(dialog).getByLabelText(/^Description/), "Quiet room by the sea.");
    await user.type(within(dialog).getByLabelText(/^Equipment/), "Wi-Fi, Projector, wi-fi");
    await user.click(within(dialog).getByRole("button", { name: "Create room" }));

    await waitFor(() => {
      expect(mocks.createRoomRequest).toHaveBeenCalledWith({
        name: "New Space",
        description: "Quiet room by the sea.",
        capacity: 8,
        location: "Oran",
        base_hourly_price: 1200,
        is_active: true,
        closed_on_weekends: false,
        closed_on_holidays: true,
        equipment: ["Wi-Fi", "Projector"],
      });
    });
    expect(await screen.findByText("Room created")).toBeInTheDocument();
  });

  it("shows loading and error states", () => {
    mocks.useManagerRooms.mockReturnValue(swrLoading());
    const { unmount } = renderPage();
    expect(screen.getByRole("status", { name: "Loading rooms" })).toBeInTheDocument();
    unmount();

    mocks.useManagerRooms.mockReturnValue(swrError(new Error("failed")));
    renderPage();
    expect(screen.getByText("We couldn't load rooms")).toBeInTheDocument();
  });
});

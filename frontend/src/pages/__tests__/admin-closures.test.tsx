import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminClosuresPage } from "@/pages/AdminClosuresPage";
import { ToastProvider } from "@/components/ui/Toast";
import { isoOffset } from "@/test/fixtures";
import { makeClosure, makeRoom, swrData, swrError, swrLoading } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useAdminClosures: vi.fn(),
  useManagerRooms: vi.fn(),
  createClosureRequest: vi.fn(),
  updateClosureRequest: vi.fn(),
  deleteClosureRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdminClosures: mocks.useAdminClosures,
  useManagerRooms: mocks.useManagerRooms,
  createClosureRequest: mocks.createClosureRequest,
  updateClosureRequest: mocks.updateClosureRequest,
  deleteClosureRequest: mocks.deleteClosureRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

function renderPage() {
  return render(
    <ToastProvider>
      <AdminClosuresPage />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mocks.useAdminClosures.mockReturnValue(
    swrData([
      makeClosure(),
      makeClosure({
        id: 2,
        date: isoOffset(-2),
        reason: "Old maintenance",
      }),
    ]),
  );
  mocks.useManagerRooms.mockReturnValue(
    swrData([makeRoom(), makeRoom({ id: 2, name: "Sahara Hall", location: "Oran" })]),
  );
  mocks.createClosureRequest.mockResolvedValue(makeClosure({ id: 3 }));
  mocks.updateClosureRequest.mockResolvedValue(makeClosure({ reason: "Repairs" }));
  mocks.deleteClosureRequest.mockResolvedValue(undefined);
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
});

describe("AdminClosuresPage", () => {
  it("shows upcoming closures by default and can reveal past ones", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("2 closures · 1 upcoming · 1 past")).toBeInTheDocument();
    expect(screen.getByText("Deep cleaning")).toBeInTheDocument();
    expect(screen.queryByText("Old maintenance")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Timeframe"), "all");
    expect(screen.getByText("Old maintenance")).toBeInTheDocument();
  });

  it("schedules a closure and protects dates with confirmed reservations", async () => {
    const user = userEvent.setup();
    mocks.useAdminClosures.mockReturnValue(
      swrData([makeClosure({ confirmed_reservations: 2 })]),
    );
    renderPage();

    expect(screen.getByText("2 confirmed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Schedule closure" }));
    const dialog = screen.getByRole("dialog", { name: "Schedule closure" });
    await user.selectOptions(within(dialog).getByLabelText(/^Room/), "2");
    fireEvent.change(within(dialog).getByLabelText(/^Date/), {
      target: { value: "2027-02-10" },
    });
    await user.type(within(dialog).getByLabelText(/^Reason/), "  Annual  maintenance ");
    await user.click(within(dialog).getByRole("button", { name: "Schedule closure" }));

    await waitFor(() => {
      expect(mocks.createClosureRequest).toHaveBeenCalledWith({
        room_id: 2,
        date: "2027-02-10",
        reason: "Annual maintenance",
      });
    });
    expect(await screen.findByText("Closure scheduled")).toBeInTheDocument();
  });

  it("edits and removes a closure through confirmation", async () => {
    const user = userEvent.setup();
    const closure = makeClosure();
    mocks.useAdminClosures.mockReturnValue(swrData([closure]));
    renderPage();

    await user.click(
      screen.getByRole("button", { name: `Edit closure for Atlas Studio on ${closure.date}` }),
    );
    const editDialog = screen.getByRole("dialog", { name: "Edit closure" });
    const reasonInput = within(editDialog).getByLabelText(/^Reason/);
    await user.clear(reasonInput);
    await user.type(reasonInput, "Repairs");
    await user.click(within(editDialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(mocks.updateClosureRequest).toHaveBeenCalledWith(closure.id, {
        date: closure.date,
        reason: "Repairs",
      });
    });

    await user.click(
      screen.getByRole("button", {
        name: `Remove closure for Atlas Studio on ${closure.date}`,
      }),
    );
    const confirmDialog = screen.getByRole("dialog", {
      name: `Remove closure on ${closure.date}?`,
    });
    await user.click(within(confirmDialog).getByRole("button", { name: "Remove closure" }));

    await waitFor(() => {
      expect(mocks.deleteClosureRequest).toHaveBeenCalledWith(closure.id);
    });
    expect(await screen.findByText("Closure removed")).toBeInTheDocument();
  });

  it("shows loading, empty, and error states", () => {
    mocks.useAdminClosures.mockReturnValue(swrLoading());
    const { unmount } = renderPage();
    expect(screen.getByRole("status", { name: "Loading closures" })).toBeInTheDocument();
    unmount();

    mocks.useAdminClosures.mockReturnValue(swrData([]));
    const empty = renderPage();
    expect(screen.getByText("No room closures scheduled")).toBeInTheDocument();
    empty.unmount();

    mocks.useAdminClosures.mockReturnValue(swrError(new Error("failed")));
    renderPage();
    expect(screen.getByText("We couldn't load closures")).toBeInTheDocument();
  });
});

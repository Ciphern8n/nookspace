import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminHolidaysPage } from "@/pages/AdminHolidaysPage";
import { ToastProvider } from "@/components/ui/Toast";
import { makeHoliday, swrData, swrError, swrLoading } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useAdminHolidays: vi.fn(),
  createHolidayRequest: vi.fn(),
  updateHolidayRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdminHolidays: mocks.useAdminHolidays,
  createHolidayRequest: mocks.createHolidayRequest,
  updateHolidayRequest: mocks.updateHolidayRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

function renderPage() {
  return render(
    <ToastProvider>
      <AdminHolidaysPage />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mocks.useAdminHolidays.mockReturnValue(
    swrData([
      makeHoliday(),
      makeHoliday({
        id: 2,
        date: "2027-01-01",
        name: "New Year's Day",
        source: "BUNDLED",
        is_active: false,
      }),
    ]),
  );
  mocks.createHolidayRequest.mockResolvedValue(makeHoliday({ id: 3, name: "Spring Day" }));
  mocks.updateHolidayRequest.mockResolvedValue(makeHoliday({ is_active: false }));
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
});

describe("AdminHolidaysPage", () => {
  it("lists holidays with source and status filters", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("2 holidays · 1 active · 1 archived")).toBeInTheDocument();
    expect(screen.getByText("Insight Day")).toBeInTheDocument();
    expect(screen.getByText("New Year's Day")).toBeInTheDocument();
    expect(screen.getByText("Manager entry")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "active");
    expect(screen.queryByText("New Year's Day")).not.toBeInTheDocument();
    expect(screen.getByText("Insight Day")).toBeInTheDocument();
  });

  it("creates a holiday with validated input", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "New holiday" }));
    const dialog = screen.getByRole("dialog", { name: "New holiday" });

    await user.click(within(dialog).getByRole("button", { name: "Create holiday" }));
    expect(
      within(dialog).getByText("Choose a holiday date."),
    ).toBeInTheDocument();
    expect(mocks.createHolidayRequest).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/^Date/), {
      target: { value: "2027-03-21" },
    });
    await user.type(within(dialog).getByLabelText(/^Name/), "Spring Day");
    await user.click(within(dialog).getByRole("button", { name: "Create holiday" }));

    await waitFor(() => {
      expect(mocks.createHolidayRequest).toHaveBeenCalledWith({
        date: "2027-03-21",
        name: "Spring Day",
        country: "DZ",
      });
    });
    expect(await screen.findByText("Holiday added")).toBeInTheDocument();
  });

  it("edits a holiday name and archives it from the table", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Edit Insight Day" }));
    const dialog = screen.getByRole("dialog", { name: "Edit holiday" });
    const nameInput = within(dialog).getByLabelText(/^Name/);
    await user.clear(nameInput);
    await user.type(nameInput, "Renamed Day");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(mocks.updateHolidayRequest).toHaveBeenCalledWith(1, {
        name: "Renamed Day",
        is_active: true,
      });
    });

    await user.click(screen.getByRole("button", { name: "Archive Insight Day" }));
    await waitFor(() => {
      expect(mocks.updateHolidayRequest).toHaveBeenCalledWith(1, { is_active: false });
    });
    expect(await screen.findByText("Holiday archived")).toBeInTheDocument();
  });

  it("shows archived empty results, loading, and error states", () => {
    mocks.useAdminHolidays.mockReturnValue(swrLoading());
    const { unmount } = renderPage();
    expect(screen.getByRole("status", { name: "Loading holidays" })).toBeInTheDocument();
    unmount();

    mocks.useAdminHolidays.mockReturnValue(swrData([]));
    const empty = renderPage();
    expect(screen.getByText("No holidays on record")).toBeInTheDocument();
    empty.unmount();

    mocks.useAdminHolidays.mockReturnValue(swrError(new Error("failed")));
    renderPage();
    expect(screen.getByText("We couldn't load holidays")).toBeInTheDocument();
  });
});

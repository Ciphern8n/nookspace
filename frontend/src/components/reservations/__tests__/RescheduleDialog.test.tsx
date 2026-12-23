import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/Toast";
import { RescheduleDialog } from "@/components/reservations/RescheduleDialog";
import { isoOffset } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  rescheduleReservationRequest: vi.fn(),
  refreshBookingCaches: vi.fn(),
  rescheduleAdminReservationRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useReservations", () => ({
  rescheduleReservationRequest: mocks.rescheduleReservationRequest,
  refreshBookingCaches: mocks.refreshBookingCaches,
}));

vi.mock("@/hooks/useAdmin", () => ({
  rescheduleAdminReservationRequest: mocks.rescheduleAdminReservationRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

const reservation = {
  id: 101,
  reservation_date: isoOffset(4),
  start_time: "10:00:00",
  end_time: "12:00:00",
  room: { name: "Atlas Studio" },
};

function renderDialog(mode: "customer" | "manager" = "customer") {
  const onClose = vi.fn();
  const onRescheduled = vi.fn();
  mocks.rescheduleReservationRequest.mockResolvedValue({
    ...reservation,
    final_price: 1400,
  });
  mocks.rescheduleAdminReservationRequest.mockResolvedValue({
    ...reservation,
    final_price: 1400,
    can_cancel: true,
    can_reschedule: true,
  });
  mocks.refreshBookingCaches.mockResolvedValue(undefined);
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
  render(
    <ToastProvider>
      <RescheduleDialog
        mode={mode}
        reservation={reservation}
        onClose={onClose}
        onRescheduled={onRescheduled}
      />
    </ToastProvider>,
  );
  return { onClose, onRescheduled };
}

describe("RescheduleDialog", () => {
  it("prefills the current slot and saves a customer reschedule", async () => {
    vi.clearAllMocks();
    const { onClose, onRescheduled } = renderDialog("customer");
    const newDate = isoOffset(6);

    expect(screen.getByLabelText(/New date/)).toHaveValue(reservation.reservation_date);
    expect(screen.getByLabelText(/Start time/)).toHaveValue("10:00");
    expect(screen.getByLabelText(/End time/)).toHaveValue("12:00");

    fireEvent.change(screen.getByLabelText(/New date/), { target: { value: newDate } });
    fireEvent.change(screen.getByLabelText(/Start time/), { target: { value: "08:00" } });
    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new time" }));

    await waitFor(() => {
      expect(mocks.rescheduleReservationRequest).toHaveBeenCalledWith(reservation.id, {
        reservation_date: newDate,
        start_time: "08:00",
        end_time: "10:00",
      });
    });
    expect(mocks.refreshBookingCaches).toHaveBeenCalled();
    expect(onRescheduled).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(await screen.findByText("Reservation rescheduled")).toBeInTheDocument();
  });

  it("uses the manager endpoint in manager mode and blocks invalid windows", async () => {
    vi.clearAllMocks();
    renderDialog("manager");

    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new time" }));
    expect(await screen.findByText("End time must be after the start time.")).toBeInTheDocument();
    expect(mocks.rescheduleAdminReservationRequest).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: "11:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new time" }));

    await waitFor(() => {
      expect(mocks.rescheduleAdminReservationRequest).toHaveBeenCalledWith(
        reservation.id,
        expect.objectContaining({ start_time: "10:00", end_time: "11:00" }),
      );
    });
    expect(mocks.refreshManagerCaches).toHaveBeenCalled();
  });

  it("surfaces server errors without closing", async () => {
    vi.clearAllMocks();
    const onClose = vi.fn();
    mocks.rescheduleReservationRequest.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          error: {
            code: "ROOM_ALREADY_BOOKED",
            message: "This room is already reserved for the selected time range.",
            fields: [],
          },
        },
        headers: {},
      },
    });
    render(
      <ToastProvider>
        <RescheduleDialog mode="customer" reservation={reservation} onClose={onClose} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save new time" }));
    expect(
      await screen.findByText("This room is already reserved for the selected time range."),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

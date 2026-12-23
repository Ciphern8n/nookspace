import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RoomClosureCalendar } from "@/components/rooms/RoomClosureCalendar";
import { makeRoom, swrData, swrError, swrLoading } from "@/test/fixtures";
import type { PublicHoliday, PublicRoomClosure } from "@/types/api";

const mocks = vi.hoisted(() => ({
  useRoomClosures: vi.fn(),
  useUpcomingHolidays: vi.fn(),
}));

vi.mock("@/hooks/useRooms", () => ({
  useRoomClosures: mocks.useRoomClosures,
  useUpcomingHolidays: mocks.useUpcomingHolidays,
}));

function makePublicClosure(overrides: Partial<PublicRoomClosure> = {}): PublicRoomClosure {
  return {
    id: 1,
    room_id: 1,
    date: "2030-01-08",
    reason: "Window repairs",
    created_at: "2029-12-20T10:00:00+00:00",
    ...overrides,
  };
}

function makePublicHoliday(overrides: Partial<PublicHoliday> = {}): PublicHoliday {
  return {
    date: "2030-01-01",
    name: "New Year's Day",
    country: "DZ",
    ...overrides,
  };
}

beforeEach(() => {
  mocks.useRoomClosures.mockReturnValue(
    swrData([makePublicClosure(), makePublicClosure({ id: 2, date: "2030-02-12", reason: null })]),
  );
  mocks.useUpcomingHolidays.mockReturnValue(swrData([makePublicHoliday()]));
});

describe("RoomClosureCalendar", () => {
  it("shows upcoming closures and public holidays for a holiday-closed room", () => {
    render(<RoomClosureCalendar room={makeRoom()} />);

    expect(screen.getByRole("heading", { name: "Upcoming closures" })).toBeInTheDocument();
    expect(screen.getByText("Window repairs")).toBeInTheDocument();
    expect(screen.getByText("Closed all day")).toBeInTheDocument();
    expect(screen.getByText("New Year's Day")).toBeInTheDocument();
    expect(screen.getByText(/Bookings are blocked on these dates/)).toBeInTheDocument();

    expect(mocks.useRoomClosures).toHaveBeenCalledWith(1);
    expect(mocks.useUpcomingHolidays).toHaveBeenCalledWith(true);
  });

  it("hides public holidays when the room stays open on holidays", () => {
    mocks.useRoomClosures.mockReturnValue(swrData([]));

    render(<RoomClosureCalendar room={makeRoom({ closed_on_holidays: false })} />);

    expect(
      screen.getByText("No upcoming closure days scheduled for this space."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Upcoming public holidays" }),
    ).not.toBeInTheDocument();
    expect(mocks.useUpcomingHolidays).toHaveBeenCalledWith(false);
  });

  it("shows loading and error states without breaking the page", () => {
    mocks.useRoomClosures.mockReturnValue(swrLoading());
    mocks.useUpcomingHolidays.mockReturnValue(swrError(new Error("offline")));

    render(<RoomClosureCalendar room={makeRoom()} />);

    expect(screen.getByLabelText("Loading closure days")).toBeInTheDocument();
    expect(
      screen.getByText("The public holiday calendar is unavailable right now."),
    ).toBeInTheDocument();
  });
});

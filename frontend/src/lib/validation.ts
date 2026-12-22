import { parseISODate } from "./format";

export interface BookingValues {
  date: string;
  startTime: string;
  endTime: string;
}

export type BookingErrors = Partial<Record<keyof BookingValues, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return "Enter your email address.";
  if (!EMAIL_RE.test(trimmed)) return "Enter a valid email address, like name@example.com.";
  if (trimmed.length > 255) return "Email must be 255 characters or fewer.";
  return undefined;
}

export function validateOptionalEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return validateEmail(trimmed);
}

export function validateFullName(value: string): string | undefined {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2) return "Enter your full name (at least 2 characters).";
  if (trimmed.length > 120) return "Full name must be 120 characters or fewer.";
  return undefined;
}

export function validatePassword(value: string, mode: "login" | "register"): string | undefined {
  if (!value) return "Enter your password.";
  if (mode === "register" && value.length < 8) return "Use at least 8 characters.";
  if (value.length > 128) return "Password must be 128 characters or fewer.";
  return undefined;
}

export function validateBookingValues(values: BookingValues): BookingErrors {
  const errors: BookingErrors = {};

  if (!values.date) {
    errors.date = "Choose a date.";
  } else if (!DATE_RE.test(values.date)) {
    errors.date = "Enter a valid date.";
  } else {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (parseISODate(values.date) < today) {
      errors.date = "Choose today or a later date.";
    }
  }

  if (!values.startTime) {
    errors.startTime = "Choose a start time.";
  } else if (!TIME_RE.test(values.startTime)) {
    errors.startTime = "Use 24-hour time (HH:MM).";
  }

  if (!values.endTime) {
    errors.endTime = "Choose an end time.";
  } else if (!TIME_RE.test(values.endTime)) {
    errors.endTime = "Use 24-hour time (HH:MM).";
  }

  if (!errors.startTime && !errors.endTime && values.endTime <= values.startTime) {
    errors.endTime = "End time must be after the start time.";
  }

  if (!errors.date && !errors.startTime) {
    const start = new Date(`${values.date}T${values.startTime}:00`);
    if (Number.isNaN(start.getTime())) {
      errors.startTime = "Choose a valid start time.";
    } else if (start.getTime() <= Date.now()) {
      errors.startTime = "Choose a start time later than now.";
    }
  }

  return errors;
}

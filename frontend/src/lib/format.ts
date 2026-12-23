const WEEKEND_DAYS = new Set([5, 6]);

export function parseISODate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

export function toISODate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function nextWorkingDateISO(daysAhead = 1): string {
  const value = new Date();
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() + daysAhead);
  while (WEEKEND_DAYS.has(value.getDay())) {
    value.setDate(value.getDate() + 1);
  }
  return toISODate(value);
}

export function formatDate(value: string, options?: { short?: boolean }): string {
  const parsed = parseISODate(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(
    "en-GB",
    options?.short
      ? { day: "numeric", month: "short" }
      : { weekday: "short", day: "numeric", month: "short", year: "numeric" },
  ).format(parsed);
}

export function formatDateParts(value: string): { month: string; day: string; weekday: string } {
  const parsed = parseISODate(value);
  if (Number.isNaN(parsed.getTime())) return { month: "", day: "", weekday: "" };
  return {
    month: new Intl.DateTimeFormat("en-US", { month: "short" }).format(parsed).toUpperCase(),
    day: new Intl.DateTimeFormat("en-US", { day: "numeric" }).format(parsed),
    weekday: new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(parsed),
  };
}

export function formatTime(value: string): string {
  return value.slice(0, 5);
}

export function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)} – ${formatTime(end)}`;
}

export function formatPrice(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const fractionDigits = Number.isInteger(rounded) ? 0 : 2;
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(rounded);
  return `${formatted} DA`;
}

export function formatDuration(hours: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(hours)} h`;
}

export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value)}%`;
}

export function combineDateTime(date: string, time: string): Date {
  const normalized = time.length === 5 ? `${time}:00` : time;
  return new Date(`${date}T${normalized}`);
}

export function getGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function getFirstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NS";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function roleLabel(role: string): string {
  return role === "MANAGER" ? "Manager" : "Customer";
}

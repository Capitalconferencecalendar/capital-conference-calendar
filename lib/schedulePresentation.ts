export type DatedScheduleEvent = { id: string; title: string; startDate: string; endDate: string };

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateRange(event: DatedScheduleEvent) {
  if (!validDate(event.startDate)) return null;
  const end = validDate(event.endDate) && event.endDate >= event.startDate ? event.endDate : event.startDate;
  return { start: event.startDate, end };
}

export function scheduleDateLabel(startDate: string, endDate: string) {
  if (!validDate(startDate)) return "Date unavailable";
  const end = validDate(endDate) && endDate >= startDate ? endDate : startDate;
  const start = new Date(`${startDate}T00:00:00Z`);
  const finish = new Date(`${end}T00:00:00Z`);
  const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const day = (date: Date) => String(date.getUTCDate()).padStart(2, "0");
  const startLabel = `${months[start.getUTCMonth()]} ${day(start)}`;
  if (end === startDate) return `${weekdays[start.getUTCDay()]} · ${startLabel}`;
  const weekdayRange = `${weekdays[start.getUTCDay()]}–${weekdays[finish.getUTCDay()]}`;
  const endLabel = start.getUTCMonth() === finish.getUTCMonth() && start.getUTCFullYear() === finish.getUTCFullYear()
    ? day(finish) : `${months[finish.getUTCMonth()]} ${day(finish)}`;
  return `${weekdayRange} · ${startLabel}–${endLabel}`;
}

export function nextScheduledEvent(events: DatedScheduleEvent[], today: string) {
  return events
    .filter((event) => validDate(event.startDate) && event.startDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))[0] ?? null;
}

export function nextScheduledEventDate(events: DatedScheduleEvent[], today: string) {
  return nextScheduledEvent(events, today)?.startDate ?? null;
}

export function scheduledStartsIn30Days(events: DatedScheduleEvent[], today: string) {
  // Advance the date-only boundary independently of local daylight-saving changes.
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 30);
  const exclusiveEnd = end.toISOString().slice(0, 10);
  const ids = new Set<string>();
  for (const { id, startDate } of events) {
    if (!validDate(startDate)) return null;
    if (startDate >= today && startDate < exclusiveEnd) ids.add(id);
  }
  return ids.size;
}

export function scheduledEventRange(event: DatedScheduleEvent) {
  const range = dateRange(event);
  if (!range) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).formatRange(new Date(range.start), new Date(range.end));
}

export function overlappingScheduleEvents<T extends DatedScheduleEvent>(event: T, scheduled: T[]): T[] {
  const current = dateRange(event);
  if (!current) return [];
  return scheduled.filter((other) => {
    if (other.id === event.id) return false;
    const range = dateRange(other);
    return Boolean(range && current.start <= range.end && range.start <= current.end);
  });
}

export function groupScheduleRows<T extends { id: string; event?: DatedScheduleEvent }>(rows: T[]) {
  const groups = new Map<string, { key: string; label: string; rows: T[] }>();
  const sorted = [...rows].sort((a, b) =>
    (validDate(a.event?.startDate || "") ? a.event!.startDate : "9999-12-31")
      .localeCompare(validDate(b.event?.startDate || "") ? b.event!.startDate : "9999-12-31") ||
    (a.event?.title || a.id).localeCompare(b.event?.title || b.id)
  );
  for (const row of sorted) {
    const start = row.event?.startDate || "";
    const key = validDate(start) ? start.slice(0, 7) : "undated";
    if (!groups.has(key)) {
      const label = key === "undated" ? "Date unavailable" : new Intl.DateTimeFormat("en-US", {
        month: "long", year: "numeric", timeZone: "UTC",
      }).format(new Date(`${start}T00:00:00Z`));
      groups.set(key, { key, label, rows: [] });
    }
    groups.get(key)!.rows.push(row);
  }
  return [...groups.values()];
}

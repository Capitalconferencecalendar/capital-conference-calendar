import { createHash } from "node:crypto";
import { calendarEventUid } from "./calendarEventUid.ts";
import { calendarFilterParams } from "./calendarFilterContract.ts";
import type { CalendarEventLinks } from "./calendarLinkTracking.ts";
import type { DiscoveryEvent, DiscoveryQuery } from "./discoveryDataset";

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function fold(line: string): string {
  const chunks: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char, "utf8") > 73) {
      chunks.push(current);
      current = ` ${char}`;
    } else current += char;
  }
  if (current) chunks.push(current);
  return chunks.join("\r\n");
}

function nextDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10).replaceAll("-", "");
}

export function calendarFeedIdentity(query: DiscoveryQuery): string {
  return `ccc-${createHash("sha256").update(calendarFilterParams(query).toString()).digest("hex").slice(0, 24)}`;
}

export function buildFilteredCalendar(events: DiscoveryEvent[], query: DiscoveryQuery, name = "Capital Conference Calendar", now = new Date(), links?: CalendarEventLinks, linkedFeedId?: string): string {
  const identity = linkedFeedId ? `ccc-${createHash("sha256").update(linkedFeedId).digest("hex").slice(0, 24)}` : calendarFeedIdentity(query);
  const dtstamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Capital Conference Calendar//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    fold(`X-WR-RELCALID:${identity}`),
    fold(`X-WR-CALNAME:${escapeText(name)}`),
  ];
  for (const event of events) {
    const location = [event.venue, event.city, event.state, event.country].filter(Boolean).join(", ");
    const tracked = links?.get(event.id);
    const url = tracked?.official || event.website || event.sourcePage || "https://capitalconferencedatabase.com";
    const description = [event.organizer && `Organizer: ${event.organizer}`, event.conferenceType && `Conference Type: ${event.conferenceType}`, event.industry && `Industry: ${event.industry}`, `Event Link: ${url}`, tracked?.ccc && `View on CCC: ${tracked.ccc}`].filter(Boolean).join("\n");
    lines.push("BEGIN:VEVENT", `DTSTAMP:${dtstamp}`, fold(`UID:${escapeText(calendarEventUid(event.id))}`), fold(`SUMMARY:${escapeText(event.title)}`),
      `DTSTART;VALUE=DATE:${event.startDate.replaceAll("-", "")}`,
      `DTEND;VALUE=DATE:${nextDate(event.endDate || event.startDate)}`);
    if (location) lines.push(fold(`LOCATION:${escapeText(location)}`));
    lines.push(fold(`DESCRIPTION:${escapeText(description)}`), fold(`URL:${escapeText(url)}`), "STATUS:CONFIRMED", "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

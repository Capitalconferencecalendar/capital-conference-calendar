import type { DiscoveryEvent } from "./discoveryDataset";
import { calendarEventUid } from "./calendarEventUid.ts";
import type { CalendarEventLinks } from "./calendarLinkTracking.ts";

type CalendarEvent = Pick<DiscoveryEvent, "id" | "title" | "startDate" | "endDate" | "venue" | "city" | "state" | "country" | "organizer" | "conferenceType" | "eventFeatures" | "website" | "sourcePage" | "cccInsight">;

function dateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function foldLine(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      parts.push(current);
      current = ` ${character}`;
      bytes = size + 1;
    } else {
      current += character;
      bytes += size;
    }
  }
  return [...parts, current].join("\r\n");
}

export function buildScheduleCalendarExport(events: CalendarEvent[], name: string, now = new Date(), kind: "My Schedule" | "List" = "My Schedule", links?: CalendarEventLinks) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//Capital Conference Database//${kind}//EN`,
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", foldLine(`X-WR-CALNAME:${escapeText(name)}`),
  ];
  const seen = new Set<string>();
  let eventCount = 0;

  for (const event of events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const start = dateOnly(event.startDate);
    const end = dateOnly(event.endDate || event.startDate);
    if (!start || !end || end < start) continue;
    end.setUTCDate(end.getUTCDate() + 1);
    const tracked = links?.get(event.id);
    const eventLink = tracked?.official || [event.website, event.sourcePage].find((value) => /^https?:\/\//i.test(value || "")) || "";
    const description = [
      event.organizer && `Organizer: ${event.organizer}`,
      event.conferenceType && `Conference Type: ${event.conferenceType}`,
      event.eventFeatures && `Event Features: ${event.eventFeatures}`,
      event.cccInsight && `CCC Insight: ${event.cccInsight}`,
      eventLink && `Event Link: ${eventLink}`,
      tracked?.ccc && `View on CCC: ${tracked.ccc}`,
    ].filter(Boolean).join("\n");
    const location = [event.venue, event.city, event.state, event.country].filter(Boolean).join(", ");
    lines.push(
      "BEGIN:VEVENT",
      `DTSTAMP:${stamp}`,
      foldLine(`UID:${escapeText(calendarEventUid(event.id))}`),
      `DTSTART;VALUE=DATE:${event.startDate.replaceAll("-", "")}`,
      `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replaceAll("-", "")}`,
      foldLine(`SUMMARY:${escapeText(event.title)}`),
      ...(location ? [foldLine(`LOCATION:${escapeText(location)}`)] : []),
      ...(description ? [foldLine(`DESCRIPTION:${escapeText(description)}`)] : []),
      ...(eventLink ? [foldLine(`URL:${escapeText(eventLink)}`)] : []),
      "STATUS:CONFIRMED", "TRANSP:TRANSPARENT", "END:VEVENT",
    );
    eventCount += 1;
  }

  lines.push("END:VCALENDAR");
  return { content: `${lines.join("\r\n")}\r\n`, eventCount };
}

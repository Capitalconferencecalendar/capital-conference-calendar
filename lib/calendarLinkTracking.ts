import { isIP } from "node:net";

export type CalendarLinkDestination = "ccc" | "official";
export type CalendarEventLinks = Map<string, Partial<Record<CalendarLinkDestination, string>>>;
export type CalendarLinkClassification = "likely_human" | "automated_or_unknown";

export function approvedOfficialDestination(value: string | undefined): string | null {
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if ((url.protocol !== "https:" && url.protocol !== "http:") ||
      url.username || url.password || !host.includes(".") || host.startsWith("[") || isIP(host) !== 0 ||
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function classifyCalendarLinkRequest(request: Request): CalendarLinkClassification {
  const agent = request.headers.get("user-agent") || "";
  const purpose = `${request.headers.get("purpose") || ""} ${request.headers.get("sec-purpose") || ""}`;
  const mode = request.headers.get("sec-fetch-mode");
  if (request.method !== "GET" || /prefetch|prerender/i.test(purpose) ||
    /bot|crawl|spider|preview|scanner|slack|discord|facebookexternalhit|curl|wget|python|headless/i.test(agent) ||
    (mode && mode !== "navigate")) return "automated_or_unknown";
  return /Chrome\/|Safari\/|Firefox\/|Edg\//i.test(agent)
    ? "likely_human" : "automated_or_unknown";
}

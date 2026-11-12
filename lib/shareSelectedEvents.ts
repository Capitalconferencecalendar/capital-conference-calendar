type ShareEvent = {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  city: string;
  state: string;
};

export function buildSelectedEventsMailto<T extends ShareEvent>(events: T[], getEventUrl: (event: T) => string) {
  const selected = events.slice(0, 20);
  if (!selected.length) return null;
  const lines = selected.map((event) => [
    `• ${event.title}`,
    `  Date: ${event.startDate}${event.endDate && event.endDate !== event.startDate ? ` to ${event.endDate}` : ""}`,
    `  Location: ${[event.city, event.state].filter(Boolean).join(", ") || "Location TBD"}`,
    `  Event URL: ${getEventUrl(event) || "Not available"}`,
  ].join("\n")).join("\n\n");
  const intro = [
    "This list is provided by Capital Conference Calendar (https://capitalconferencedatabase.com).",
    "",
    "Track conference density, active cities, event clusters, and participation trends across the market calendar and convert filtered conference views into continuously updating calendar subscriptions.",
    "",
    "Selected Conferences:",
    "",
  ].join("\n");
  return `mailto:?subject=${encodeURIComponent("Selected conferences")}&body=${encodeURIComponent(`${intro}${lines}`)}`;
}

"use client";

import { calendarSubscriptionUrl, openOutlookInstructions } from "./calendarSubscriptionOrigin";

type Provider = "google" | "apple" | "outlook";

export const CALENDAR_STATUS_CHANGED_EVENT = "ccc:calendar-status-changed";

export function notifyCalendarStatusChanged() {
  window.dispatchEvent(new Event(CALENDAR_STATUS_CHANGED_EVENT));
}

export async function openCalendarSubscription(provider: Provider, params: URLSearchParams, savedViewId?: string) {
  const popup = window.open("about:blank", "_blank");
  if (!popup) return;
  popup.opener = null;
  try {
    const response = await fetch("/api/calendar/feeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queryString: params.toString(), savedViewId }),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Calendar feed creation failed");
    const result = await response.json() as { id: string; path: string };
    if (!/^\/api\/calendar\/feeds\/[0-9a-f]{64}$/.test(result.path)) throw new Error("Invalid feed link");
    try {
      await fetch("/api/calendar/feeds/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedType: "filtered", feedId: result.id, provider }),
        cache: "no-store",
      });
    } catch {
      // The subscription link remains usable when initiation telemetry fails.
    }
    notifyCalendarStatusChanged();

    const feedUrl = calendarSubscriptionUrl(result.path);
    const webcalUrl = feedUrl.replace(/^https?:\/\//, "webcal://");
    if (provider === "google") {
      popup.location.replace(`https://calendar.google.com/calendar/u/0/r/settings/addbyurl?cid=${encodeURIComponent(webcalUrl)}`);
    } else if (provider === "outlook") {
      openOutlookInstructions(popup, feedUrl);
    } else {
      popup.location.replace(webcalUrl);
    }
  } catch {
    popup.close();
    window.alert("Your calendar link could not be created. Please try again.");
  }
}

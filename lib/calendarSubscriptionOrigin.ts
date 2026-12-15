"use client";

export function calendarSubscriptionUrl(path: string) {
  const configured = process.env.NEXT_PUBLIC_CALENDAR_ORIGIN;
  if (!configured) throw new Error("Calendar origin is not configured.");
  const url = new URL(path, configured);
  if (url.origin !== new URL(configured).origin || url.protocol !== "https:") {
    throw new Error("Calendar origin is invalid.");
  }
  return url.href;
}

export function openOutlookInstructions(popup: Window, feedUrl: string) {
  popup.sessionStorage.setItem("ccc:outlook-feed-url", feedUrl);
  popup.opener = null;
  popup.location.replace(new URL("/help/outlook-calendar", window.location.origin).href);
}

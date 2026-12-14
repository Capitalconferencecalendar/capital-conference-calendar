"use client";

type Provider = "google" | "apple" | "outlook";

export async function openCalendarSubscription(provider: Provider, params: URLSearchParams, savedViewId?: string) {
  const popup = window.open("about:blank", "_blank");
  if (!popup) return;
  popup.opener = null;
  const publicPath = `/api/ics${params.size ? `?${params.toString()}` : ""}`;
  let path = publicPath;
  try {
    const response = await fetch("/api/calendar/feeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queryString: params.toString(), savedViewId }),
      cache: "no-store",
    });
    if (response.ok) {
      const result = await response.json() as { id: string; path: string };
      if (!/^\/api\/calendar\/feeds\/[0-9a-f]{64}$/.test(result.path)) throw new Error("Invalid feed link");
      path = result.path;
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
    }
  } catch {
    // Keep anonymous/public calendar feeds usable if owned feed creation fails.
  }

  const feedUrl = new URL(path, window.location.origin).href;
  const webcalUrl = feedUrl.replace(/^https?:\/\//, "webcal://");
  if (provider === "google") {
    popup.location.replace(`https://calendar.google.com/calendar/u/0/r/settings/addbyurl?cid=${encodeURIComponent(webcalUrl)}`);
  } else if (provider === "outlook") {
    popup.location.replace(`/help/outlook-calendar?feedUrl=${encodeURIComponent(feedUrl)}`);
  } else {
    popup.location.replace(webcalUrl);
  }
}

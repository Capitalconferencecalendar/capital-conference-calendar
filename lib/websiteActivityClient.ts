"use client";

import type { WebsiteActivityInput } from "./websiteActivity";

export function trackWebsiteActivity(action: WebsiteActivityInput["action"], details: Omit<WebsiteActivityInput, "action"> = {}) {
  try {
    void fetch("/api/activity", {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...details }),
    }).catch(() => {});
  } catch {
    // Activity collection is never a prerequisite for a user action.
  }
}

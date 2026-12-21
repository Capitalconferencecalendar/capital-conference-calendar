import "server-only";

import { createHash } from "node:crypto";
import { calendarServiceClient } from "./calendarFeedServer";
import type { WebsiteActivityInput } from "./websiteActivity";

export async function recordWebsiteActivity(userId: string, input: WebsiteActivityInput) {
  try {
    const client = calendarServiceClient();
    if (!client) return;
    const bucketSeconds = input.action.startsWith("visit_") ? 300
      : input.action === "search_used" || input.action === "filter_used" ? 60
      : input.action === "conference_details_open" || input.action === "official_link_open" ? 30
      : input.action === "sign_in" ? 30 : 0;
    const dedupeKey = bucketSeconds
      ? createHash("sha256").update(JSON.stringify([
        userId, input.action, input.eventId, input.category,
        Math.floor(Date.now() / (bucketSeconds * 1000)),
      ])).digest("hex") : null;
    const { error } = await client.rpc("record_website_activity", {
      p_user_id: userId, p_action: input.action, p_event_id: input.eventId || null,
      p_list_id: input.listId || null, p_saved_view_id: input.savedViewId || null,
      p_category: input.category || null, p_dedupe_key: dedupeKey,
    });
    if (error) console.error("Website activity recording failed", { code: error.code });
  } catch {
    console.error("Website activity recording failed");
  }
}

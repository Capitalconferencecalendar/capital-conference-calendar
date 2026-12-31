import "server-only";

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./supabase/config";

export const calendarResponseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function sameCalendarOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.slice(0, -1);
  return Boolean(origin && host && origin === `${protocol}://${host}`);
}

export function calendarConfigKey(userId: string, savedViewId: string | null, queryString: string): string {
  // Snapshot keys must stay byte-for-byte compatible. A linked feed follows the set, not its revision.
  return createHash("sha256").update(JSON.stringify([userId, savedViewId, savedViewId ? "" : queryString])).digest("hex");
}

export function listCalendarConfigKey(userId: string, listId: string): string {
  return createHash("sha256").update(JSON.stringify([userId, "list", listId])).digest("hex");
}

export function calendarServiceClient() {
  const config = getSupabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !key) return null;
  return createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function recordCalendarDelivery(
  feedType: "filtered" | "schedule" | "list",
  feedId: string,
  success: boolean,
  outcome: string,
  eventCount: number,
  durationMs: number,
): Promise<void> {
  const client = calendarServiceClient();
  if (!client) return;
  try {
    const { error } = await client.rpc("record_calendar_feed_delivery", {
      p_feed_type: feedType,
      p_feed_id: feedId,
      p_success: success,
      p_outcome: outcome,
      p_event_count: eventCount,
      p_duration_ms: durationMs,
    });
    if (error) console.error("Calendar delivery telemetry failed", { code: error.code, feedType });
  } catch {
    console.error("Calendar delivery telemetry failed", { feedType });
  }
}

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverFeedback, feedbackMailConfig } from "./feedbackDelivery";

export async function notifyFounders(service: SupabaseClient, id: string) {
  try {
    const config = feedbackMailConfig(process.env);
    if (config) await deliverFeedback(service, id, config);
  } catch {
    // Never log provider payloads, user content, or the server client.
    console.error("Feedback notification queue unavailable");
  }
}

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverFeedback, feedbackMailConfig } from "./feedbackDelivery";
import type { FeedbackConference } from "./platformFeedback";

export async function notifyFounders(service: SupabaseClient, id: string, conference?: FeedbackConference) {
  try {
    const config = feedbackMailConfig(process.env);
    if (config) await deliverFeedback(service, id, { ...config, conference });
  } catch {
    // Never log provider payloads, user content, or the server client.
    console.error("Feedback notification queue unavailable");
  }
}

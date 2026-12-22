// Operator only. Supply credentials via a private environment, never CLI flags.
import { createClient } from "@supabase/supabase-js";
import { deliverFeedback, feedbackMailConfig } from "../lib/feedbackDelivery.ts";

const id = process.argv[2];
const config = feedbackMailConfig(process.env);
if (!config || !process.env.SUPABASE_SECRET_KEY ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
  console.error("Requires a feedback UUID and private Development notification configuration.");
  process.exitCode = 1;
} else {
  try {
    const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } });
    const result = await deliverFeedback(service, id, config, true);
    console.log("Development notification:", result);
    if (result !== "sent") process.exitCode = 1;
  } catch {
    console.error("Check protected notification status before retrying.");
    process.exitCode = 1;
  }
}

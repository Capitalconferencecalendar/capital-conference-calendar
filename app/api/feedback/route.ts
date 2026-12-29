import { after } from "next/server";
import { notifyFounders } from "../../../lib/feedbackNotificationServer";
import { isActiveAccount } from "../../../lib/accountAccessServer";
import { calendarServiceClient } from "../../../lib/calendarFeedServer";
import { getApprovedEventsByIds } from "../../../lib/discoveryDataset";
import { validateFeedback, type FeedbackConference } from "../../../lib/platformFeedback";
import { createSupabaseServerClient } from "../../../lib/supabase/server";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Feedback could not be submitted." }, { status: 403, headers });
  }
  const client = await createSupabaseServerClient();
  if (!client) return Response.json({ error: "Feedback is unavailable." }, { status: 503, headers });
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) return Response.json({ error: "Please log in to submit feedback." }, { status: 401, headers });
  if (!(await isActiveAccount(user.id))) {
    return Response.json({ error: "Feedback is unavailable for this account." }, { status: 403, headers });
  }

  const body = await request.text().catch(() => "");
  if (body.length > 5000) return Response.json({ error: "Feedback is too long." }, { status: 400, headers });
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch {
    return Response.json({ error: "Please check your feedback and try again." }, { status: 400, headers });
  }
  const input = validateFeedback(parsed);
  if (!input) return Response.json({ error: "Please check your feedback and try again." }, { status: 400, headers });

  let conference: FeedbackConference | undefined;
  if (input.eventId) {
    try {
      const events = await getApprovedEventsByIds([input.eventId]);
      conference = events.find(event => event.id === input.eventId);
      if (!conference) {
        return Response.json({ error: "The selected conference is unavailable." }, { status: 400, headers });
      }
    } catch {
      return Response.json({ error: "Feedback could not be submitted. Please try again." }, { status: 503, headers });
    }
  }

  const service = calendarServiceClient();
  if (!service) return Response.json({ error: "Feedback is unavailable." }, { status: 503, headers });
  const { data, error } = await service.rpc("submit_platform_feedback", {
    p_user_id: user.id,
    p_request_id: input.requestId,
    p_category: input.category,
    p_message: input.message,
    p_section: input.section,
    p_event_id: input.eventId,
    p_may_contact: input.mayContact,
  });
  if (error) {
    if (error.code === "P0001") return Response.json({ error: "Please wait before submitting more feedback." }, { status: 429, headers });
    console.error("Feedback storage failed", { code: error.code });
    return Response.json({ error: "Feedback could not be submitted. Please try again." }, { status: 503, headers });
  }
  // Storage is authoritative. Provider errors must not change this response.
  after(() => notifyFounders(service, data, conference));
  return Response.json({ id: data }, { status: 201, headers });
}

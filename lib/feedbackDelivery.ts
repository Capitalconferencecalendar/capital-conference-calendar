import type { SupabaseClient } from "@supabase/supabase-js";
import { feedbackCategoryLabels, feedbackDates, type FeedbackCategory, type FeedbackConference } from "./platformFeedback.ts";
import { approvedOfficialDestination } from "./calendarLinkTracking.ts";

type Config = { from: string; to: string[]; key: string };
type Report = {
  id: string; user_id: string; category: FeedbackCategory; submitted_at: string;
  section: string; event_id: string | null; message: string; may_contact: boolean;
};
type Author = { first_name: string; last_name: string; company: string | null };

export function feedbackMailConfig(env: NodeJS.ProcessEnv): Config | null {
  const key = env.CCC_FEEDBACK_EMAIL_API_KEY?.trim();
  const from = env.CCC_FEEDBACK_FROM?.trim();
  const to = env.CCC_FEEDBACK_TO?.split(",").map(address => address.trim().toLowerCase());
  if (env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== "https://knljnlsxsejlnfrfecbe.supabase.co"
    || env.NEXT_PUBLIC_CALENDAR_ORIGIN !== "https://ccc-development.vercel.app"
    || !key || !from || !/^notifications@(?:mail\.)?capdavate\.com$/.test(from)
    || !to || to.length > 2 || new Set(to).size !== to.length
    || !to.every(address => /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(address))) return null;
  return { key, from, to };
}

// Withhold the entire field on likely credentials or links, including pasted calendar URLs.
function safeText(value: string) {
  const text = value.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "");
  if (/https?:|webcal:|www\.|\/api\/calendar|\/auth\/|\b(?:password|passcode|secret|bearer|authorization|api[_ -]?key|token|code)\s*[:=]|\b(?:password|passcode|bearer|verification code|token)\s+\S+|[a-z0-9_-]{30,}|\b\d{6}\b/i.test(text))
    return "[Content withheld. Review the protected feedback record.]";
  return text.replace(/\S+@\S+/g, "[email withheld]");
}

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function composeFeedback(report: Report, author: Author, accountEmail?: string, approved?: FeedbackConference) {
  const category = feedbackCategoryLabels[report.category];
  // A replay may return the original submission, not the event in the latest request.
  const event = approved?.id === report.event_id ? approved : undefined;
  const dates = event && feedbackDates(event);
  const website = approvedOfficialDestination(event?.website);
  const fields = [
    ["Reference", report.id], ["Submitted (UTC)", new Date(report.submitted_at).toISOString()],
    ["Category", category], ["Professional", safeText(author.first_name + " " + author.last_name)],
    ...(author.company ? [["Organization", safeText(author.company)]] : []),
    ["Section", report.section === "market_intel" ? "Market Intel" : report.section],
    ...(event ? [["Conference", safeText(event.title)]] : []),
    ...(dates ? [["Dates", dates]] : []),
    ...(event?.organizer ? [["Organizer", safeText(event.organizer)]] : []),
    ...(website ? [["Official website", website]] : []),
    ...(report.event_id ? [["Events 2.0 ID", report.event_id]] : []),
    ["Follow-up", report.may_contact ? "Permitted" : "Not permitted. Do not contact."],
    ...(report.may_contact && accountEmail ? [["Account email", accountEmail]] : []),
    ["Message", safeText(report.message)],
  ];
  const heading = "CCC Development test | Founder feedback";
  return {
    subject: "CCC Feedback — " + category,
    text: [heading, ...fields.map(([label, value]) => label + ": " + value)].join("\n\n"),
    html: '<div style="font:15px/1.5 Arial,sans-serif;color:#102639"><strong>' + heading +
      "</strong>" + fields.map(([label, value]) => "<p><strong>" + label + ":</strong> " +
        (label === "Official website" ? `<a href="${escapeHtml(value)}">${escapeHtml(value)}</a>`
          : escapeHtml(value).replaceAll("\n", "<br>")) + "</p>").join("") + "</div>",
  };
}

async function prepare(service: SupabaseClient, id: string, config: Config, conference?: FeedbackConference) {
  const { data, error } = await service.from("platform_feedback")
    .select("id,user_id,category,submitted_at,section,event_id,message,may_contact")
    .eq("id", id).single<Report>();
  if (error || !data) throw Error("record");
  const { data: author } = await service.from("profiles").select("first_name,last_name,company")
    .eq("user_id", data.user_id).single<Author>();
  if (!author) throw Error("author");
  let email: string | undefined;
  if (data.may_contact) {
    const result = await service.auth.admin.getUserById(data.user_id);
    if (result.error || !result.data.user.email_confirmed_at) throw Error("contact");
    email = result.data.user.email;
  }
  return {
    submitted: Date.parse(data.submitted_at),
    body: JSON.stringify({
      from: "Capital Conference Database <" + config.from + ">", to: config.to,
      ...composeFeedback(data, author, email, conference),
    }),
  };
}

type Result = "sent" | "failed" | "skipped";
const leaseMs = 90_000;
const retryDelays = [2_000, 8_000];
const maxAttempts = retryDelays.length + 1;

// Compare-and-set on the existing protected row. Only the winner may contact Resend.
// Keep even manual retries inside Resend's 24-hour idempotency window.
export async function deliverFeedback(service: SupabaseClient, id: string, config: Config & { conference?: FeedbackConference },
  manual = false, send = fetch, sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
): Promise<Result> {
  const queue = () => service.from("platform_feedback_notification");
  const { data: row, error } = await queue().select("delivery_status,attempts,last_attempt_at")
    .eq("feedback_id", id).single();
  if (error || !row) throw Error("queue");
  const stale = row.delivery_status === "pending" && Date.parse(row.last_attempt_at) < Date.now() - leaseMs;
  if (!(row.delivery_status === "pending_configuration" || stale ||
    (manual && row.delivery_status === "failed"))) return "skipped";

  let attempts = row.attempts;
  const budget = manual ? 1 : Math.max(0, maxAttempts - attempts);
  let status = row.delivery_status;
  let payload: Awaited<ReturnType<typeof prepare>> | undefined;
  for (let index = 0; index < budget; index++) {
    const claim = await queue().update({ delivery_status: "pending", attempts: attempts + 1,
      last_attempt_at: new Date().toISOString(), last_error_code: null })
      .eq("feedback_id", id).eq("delivery_status", status).eq("attempts", attempts)
      .select("feedback_id").maybeSingle();
    if (claim.error) throw Error("claim");
    if (!claim.data) return "skipped";
    status = "pending";
    attempts++;
    let failure: string | null = "record_unavailable";
    let retryable = true;
    try {
      payload ??= await prepare(service, id, config, config.conference);
      if (!Number.isFinite(payload.submitted) || Date.now() - payload.submitted >= 23 * 3600_000) {
        failure = "requires_reconciliation";
        retryable = false;
      } else {
        failure = "provider_unavailable";
        const response = await send("https://api.resend.com/emails", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
          headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json",
            "Idempotency-Key": "ccc-development/feedback/" + id },
          body: payload.body,
        });
        if (response.ok) {
          const receipt = await response.json();
          if (typeof receipt?.id === "string" && receipt.id) failure = null;
        } else {
          failure = "http_" + response.status;
          retryable = response.status === 429 || response.status >= 500 || response.status === 408;
        }
      }
    } catch { /* Only the fixed failure codes above may leave this worker. */ }
    if (failure && retryable && index + 1 < budget) {
      await sleep(retryDelays[index]);
      continue;
    }
    const outcome = failure ? "failed" : "sent";
    const finish = await queue().update({ delivery_status: outcome, last_error_code: failure })
      .eq("feedback_id", id).eq("delivery_status", "pending").eq("attempts", attempts)
      .select("feedback_id").single();
    if (finish.error) throw Error("finalize");
    return outcome;
  }
  return "skipped";
}

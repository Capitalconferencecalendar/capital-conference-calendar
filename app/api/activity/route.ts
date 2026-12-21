import { createSupabaseServerClient } from "../../../lib/supabase/server";
import { validateWebsiteActivity } from "../../../lib/websiteActivity";
import { recordWebsiteActivity } from "../../../lib/websiteActivityServer";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 403, headers });
  const client = await createSupabaseServerClient();
  if (!client) return new Response(null, { status: 503, headers });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return new Response(null, { status: 401, headers });
  const text = await request.text().catch(() => "");
  if (text.length > 512) return new Response(null, { status: 400, headers });
  let value: unknown;
  try { value = JSON.parse(text); } catch { return new Response(null, { status: 400, headers }); }
  const input = validateWebsiteActivity(value);
  if (!input || input.action === "sign_in") return new Response(null, { status: 400, headers });
  await recordWebsiteActivity(data.user.id, input);
  return new Response(null, { status: 204, headers });
}

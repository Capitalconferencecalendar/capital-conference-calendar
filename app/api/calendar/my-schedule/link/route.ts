import { createSupabaseServerClient } from "../../../../../lib/supabase/server";

const headers = { "Cache-Control": "no-store, max-age=0", "Referrer-Policy": "no-referrer" };

async function authenticatedClient() {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  return !error && data.user ? { client, userId: data.user.id } : null;
}

async function currentToken(client: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>, userId: string) {
  const { data, error } = await client.from("user_calendar_subscriptions")
    .select("token").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (data) return data.token as string;

  const created = await client.from("user_calendar_subscriptions")
    .insert({ user_id: userId }).select("token").single();
  if (!created.error) return created.data.token as string;
  if (created.error.code !== "23505") throw created.error;

  const retry = await client.from("user_calendar_subscriptions")
    .select("token").eq("user_id", userId).single();
  if (retry.error) throw retry.error;
  return retry.data.token as string;
}

function linkResponse(token: string) {
  return Response.json({ path: `/api/calendar/my-schedule/${token}` }, { headers });
}

export async function GET() {
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    return linkResponse(await currentToken(auth.client, auth.userId));
  } catch {
    return Response.json({ error: "My Schedule calendar link is unavailable." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  }
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    await currentToken(auth.client, auth.userId);
    const { data, error } = await auth.client.from("user_calendar_subscriptions")
      .update({ token: "0".repeat(64) }).eq("user_id", auth.userId).select("token").single();
    if (error) throw error;
    return linkResponse(data.token as string);
  } catch {
    return Response.json({ error: "Could not regenerate My Schedule calendar link." }, { status: 503, headers });
  }
}

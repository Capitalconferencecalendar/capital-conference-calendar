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
    .select("token,revoked_at").eq("user_id", userId).maybeSingle();
  if (error) {
    const previous = await client.from("user_calendar_subscriptions")
      .select("token").eq("user_id", userId).maybeSingle();
    if (previous.error) throw previous.error;
    return previous.data?.token as string | undefined;
  }
  return data?.revoked_at ? undefined : data?.token as string | undefined;
}

async function createToken(client: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>, userId: string) {
  const existing = await currentToken(client, userId);
  if (existing) return existing;
  const revoked = await client.from("user_calendar_subscriptions")
    .select("user_id").eq("user_id", userId).not("revoked_at", "is", null).maybeSingle();
  if (revoked.error && revoked.error.code !== "42703" && revoked.error.code !== "PGRST204") throw revoked.error;
  if (revoked.data) {
    const restored = await client.from("user_calendar_subscriptions")
      .update({ revoked_at: null }).eq("user_id", userId).select("token").single();
    if (restored.error) throw restored.error;
    return restored.data.token as string;
  }
  const created = await client.from("user_calendar_subscriptions")
    .insert({ user_id: userId }).select("token").single();
  if (!created.error) return created.data.token as string;
  if (created.error.code !== "23505") throw created.error;
  const retry = await currentToken(client, userId);
  if (!retry) throw created.error;
  return retry;
}

function linkResponse(token: string) {
  return Response.json({ path: `/api/calendar/my-schedule/${token}` }, { headers });
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.slice(0, -1);
  return !!origin && !!host && origin === `${protocol}://${host}`;
}

export async function GET() {
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    const token = await currentToken(auth.client, auth.userId);
    return token ? linkResponse(token) : Response.json({ status: "not_created" }, { status: 404, headers });
  } catch {
    return Response.json({ error: "Your My Schedule calendar link could not be loaded." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  }
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    return linkResponse(await createToken(auth.client, auth.userId));
  } catch {
    return Response.json({ error: "Your My Schedule calendar link could not be created." }, { status: 503, headers });
  }
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  }
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    const existing = await currentToken(auth.client, auth.userId);
    if (!existing) return Response.json({ status: "not_created" }, { status: 404, headers });
    const { data, error } = await auth.client.from("user_calendar_subscriptions")
      .update({ token: "0".repeat(64) }).eq("user_id", auth.userId).select("token").single();
    if (error) throw error;
    return linkResponse(data.token as string);
  } catch {
    return Response.json({ error: "Could not regenerate My Schedule calendar link." }, { status: 503, headers });
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  }
  const auth = await authenticatedClient();
  if (!auth) return Response.json({ error: "Sign in to access My Schedule." }, { status: 401, headers });
  try {
    const { data, error } = await auth.client.from("user_calendar_subscriptions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", auth.userId).is("revoked_at", null)
      .select("user_id").maybeSingle();
    if (error || !data) return Response.json({ status: "not_created" }, { status: 404, headers });
    return Response.json({ revoked: true }, { headers });
  } catch {
    return Response.json({ error: "Could not revoke My Schedule calendar link." }, { status: 503, headers });
  }
}

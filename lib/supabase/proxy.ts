import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";

export async function updateSupabaseSession(request: NextRequest, validateUser = true) {
  const config = getSupabaseConfig();
  if (!config) return { response: NextResponse.next({ request }), supabase: null, user: null };

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  if (!validateUser) {
    await supabase.auth.getClaims();
    response.headers.set("Cache-Control", "private, no-store");
    return { response, supabase, user: null };
  }

  const { data, error } = await supabase.auth.getUser();
  // Auth can reject a deleted user without emitting a SIGNED_OUT cookie update.
  // Only expire this project's session, not the gate, PKCE verifier or other projects.
  if (error && (error.name === "AuthSessionMissingError" ||
    ["user_not_found", "session_not_found", "session_expired", "bad_jwt",
      "refresh_token_not_found", "refresh_token_already_used"].includes(error.code ?? ""))) {
    const key = `sb-${new URL(config.url).hostname.split(".")[0]}-auth-token`;
    const stale = request.cookies.getAll().filter(({ name }) =>
      name === key || (name.startsWith(key + ".") && /^\d+$/.test(name.slice(key.length + 1))));
    if (stale.length) {
      for (const { name } of stale) request.cookies.delete(name);
      const cleaned = NextResponse.next({ request });
      for (const cookie of response.cookies.getAll()) cleaned.cookies.set(cookie);
      for (const { name } of stale) cleaned.cookies.delete(name);
      response = cleaned;
    }
  }
  response.headers.set("Cache-Control", "private, no-store");
  return { response, supabase, user: error ? null : data.user };
}

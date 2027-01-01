import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { updateSupabaseSession } from "./lib/supabase/proxy";
import { getSupabaseConfig } from "./lib/supabase/config";
import { isActiveAccount } from "./lib/accountAccessServer";
import { isProfessionalProfileComplete } from "./lib/accountRegistration";
import { developmentAccessCookieName, hasDevelopmentAccessCookie } from "./lib/developmentGate";
import { developmentTesterEmails } from "./lib/developmentRegistration";

const noindex = "noindex, nofollow, noarchive";

function isCalendarRetrieval(path: string, method: string) {
  return (method === "GET" || method === "HEAD")
    && (/^\/api\/calendar\/my-schedule\/[0-9a-f]{64}$/.test(path)
      || /^\/api\/calendar\/feeds\/[0-9a-f]{64}$/.test(path)
      || /^\/api\/calendar\/lists\/[0-9a-f]{64}$/.test(path)
      || /^\/api\/calendar\/go\/[0-9a-f-]{36}$/.test(path));
}

function isAuthEntry(path: string) {
  return path === "/account/sign-in"
    || path === "/account/create"
    || path === "/account/forgot-password"
    || path === "/account/reset-password"
    || path === "/auth/callback"
    || path === "/auth/confirm";
}

function withNoindex(response: NextResponse) {
  response.headers.set("X-Robots-Tag", noindex);
  return response;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (isCalendarRetrieval(path, request.method)) return withNoindex(NextResponse.next({ request }));
  if (path === "/api/beta-access" && request.method === "POST")
    return withNoindex(NextResponse.next({ request }));
  if (path === "/api/request-access" && request.method === "POST"
    && request.headers.get("origin") === request.nextUrl.origin)
    return withNoindex(NextResponse.next({ request }));
  if (path === "/") return withNoindex(NextResponse.next({ request }));
  if (isAuthEntry(path)) {
    const entry = path === "/account/sign-in" || path === "/account/create";
    return withNoindex((await updateSupabaseSession(request, entry)).response);
  }
  if ((path === "/legal/terms" || path === "/legal/privacy")
    && request.nextUrl.hostname === "ccc-development.vercel.app"
    && process.env.CCC_DEV_REGISTRATION_TEST_ENABLED === "true"
    && await hasDevelopmentAccessCookie(request.cookies.get(developmentAccessCookieName)?.value))
    return withNoindex(NextResponse.next({ request }));
  if ((path === "/legal/terms" || path === "/legal/privacy")
    && process.env.CCC_LOCAL_LEGAL_PREVIEW === "true"
    && ["localhost", "127.0.0.1"].includes(request.nextUrl.hostname))
    return withNoindex(NextResponse.next({ request }));

  const config = getSupabaseConfig();
  const approved = developmentTesterEmails();
  if (!config || !approved.length) return withNoindex(new NextResponse("Development access is unavailable.", { status: 503 }));

  const { response, supabase, user } = await updateSupabaseSession(request);
  function finish(result: NextResponse) {
    // A redirect or denial replaces the pass-through response, not its cookie updates.
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    result.headers.set("Cache-Control", "private, no-store");
    return withNoindex(result);
  }
  const allowed = !!user?.email_confirmed_at
    && approved.includes(user.email?.toLowerCase() ?? "");
  if (allowed && path === "/account") return withNoindex(response);
  if (allowed && supabase && await isActiveAccount(user.id)) {
    const { data: profile } = await supabase.from("profiles")
      .select("first_name,last_name,company,title,linkedin_url")
      .eq("user_id", user.id).maybeSingle();
    if (isProfessionalProfileComplete(profile)) return withNoindex(response);
    if (path.startsWith("/api/")) return finish(new NextResponse("Complete your profile.", { status: 403 }));
    return finish(NextResponse.redirect(new URL("/account", request.url)));
  }

  if (path.startsWith("/api/") || (user && !allowed)) return finish(new NextResponse("Forbidden.", { status: 403 }));
  if (user) return finish(NextResponse.redirect(new URL("/account", request.url)));
  const signIn = new URL("/account/sign-in", request.url);
  if (request.method === "GET" || request.method === "HEAD") {
    signIn.searchParams.set("next", `${path}${request.nextUrl.search}`);
    return finish(NextResponse.redirect(signIn));
  }
  return finish(new NextResponse("Forbidden.", { status: 403 }));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};

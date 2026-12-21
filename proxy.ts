import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { updateSupabaseSession } from "./lib/supabase/proxy";
import { getSupabaseConfig } from "./lib/supabase/config";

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
  if (isAuthEntry(path)) return withNoindex(await updateSupabaseSession(request));

  const config = getSupabaseConfig();
  const approved = process.env.CCC_DEV_TESTER_EMAILS?.split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean) ?? [];
  if (!config || !approved.length) return withNoindex(new NextResponse("Development access is unavailable.", { status: 503 }));

  const response = await updateSupabaseSession(request);
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: () => {},
    },
  });
  const { data, error } = await supabase.auth.getUser();
  const allowed = !error && !!data.user?.email_confirmed_at
    && approved.includes(data.user.email?.toLowerCase() ?? "");
  if (allowed) return withNoindex(response);

  if (path.startsWith("/api/") || data.user) return withNoindex(new NextResponse("Forbidden.", { status: 403 }));
  const signIn = new URL("/account/sign-in", request.url);
  if (request.method === "GET" || request.method === "HEAD") {
    signIn.searchParams.set("next", `${path}${request.nextUrl.search}`);
    return withNoindex(NextResponse.redirect(signIn));
  }
  return withNoindex(new NextResponse("Forbidden.", { status: 403 }));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};

import { NextResponse } from "next/server";
import { createDevelopmentAccessCookie, matchesDevelopmentAccessCode } from "../../../lib/developmentGate";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ success: false }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim() : "";

  if (!await matchesDevelopmentAccessCode(code)) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const response = NextResponse.json({ success: true });
  const cookie = await createDevelopmentAccessCookie();
  response.cookies.set(cookie.name, cookie.value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: cookie.maxAge,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

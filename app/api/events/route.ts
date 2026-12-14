import { NextRequest, NextResponse } from "next/server";
import { getApprovedListCardsByIds, getApprovedScheduleDetailsByIds, getDiscoveryPage, type DiscoveryQuery } from "../../../lib/discoveryDataset";
import { getOrCreateDiscoverySession, limitDiscoveryRequest } from "../../../lib/discoveryRateLimit";
import { parseDiscoveryFilters } from "../../../lib/calendarFilterContract";

const LOAD_MORE_INCREMENT = 20;

function values(params: URLSearchParams, key: string) {
  return params.getAll(key).map((value) => value.trim()).filter(Boolean);
}

export async function GET(request: NextRequest) {
  const sessionId = getOrCreateDiscoverySession(request);
  const rateLimit = limitDiscoveryRequest(request, sessionId);
  const sessionCookie = {
    name: "ccc_discovery_sid",
    value: sessionId,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  };

  if (!rateLimit.allowed) {
    const response = NextResponse.json(
      { error: "Too many Discovery requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
    response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
    return response;
  }

  try {
    const params = request.nextUrl.searchParams;
    if (params.get("listCards") === "1") {
      const ids = values(params, "eventId");
      if (!ids.length || ids.length > 100 || ids.some((id) => !/^rec[A-Za-z0-9]{14}$/.test(id))) {
        const response = NextResponse.json({ error: "Invalid conference IDs." }, { status: 400 });
        response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
        return response;
      }
      const response = NextResponse.json(await getApprovedListCardsByIds(ids), {
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      });
      response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
      return response;
    }
    if (params.get("scheduleDetails") === "1") {
      const ids = values(params, "eventId");
      if (!ids.length || ids.length > 25 || ids.some((id) => !/^rec[A-Za-z0-9]{14}$/.test(id))) {
        const response = NextResponse.json({ error: "Invalid conference IDs." }, { status: 400 });
        response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
        return response;
      }
      const started = performance.now();
      const events = await getApprovedScheduleDetailsByIds(ids);
      const response = NextResponse.json({ events }, {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          "Server-Timing": `schedule-details;dur=${(performance.now() - started).toFixed(1)}`,
        },
      });
      response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
      return response;
    }
    const sort = params.get("sort");
    const includeMarketViewIntelligence = params.get("includeMarketViewIntelligence") === "1";
    const query: DiscoveryQuery = {
      cursor: params.get("cursor"),
      limit: Number(params.get("limit") || LOAD_MORE_INCREMENT),
      ...parseDiscoveryFilters(params),
      eventIds: values(params, "eventId"),
      eventIdsOnly: params.get("schedule") === "1",
      sort: sort === "city" ? "city" : "soonest",
    };
    const response = NextResponse.json(await getDiscoveryPage(query, {
      includeMarketAnalytics: includeMarketViewIntelligence,
      includeMarketViewIntelligence,
      includeAllMarketAnalytics: false,
      includeAllMarketViewIntelligence: false,
      includeScheduleInsight: query.eventIdsOnly && params.get("scheduleInsight") === "1",
    }), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
    response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load conferences.";
    const response = NextResponse.json({ error: message }, { status: 500 });
    response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookie.options);
    return response;
  }
}

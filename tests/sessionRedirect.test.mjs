import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";

// Exercise the real Next routes and response cookies without a hosted session.
function load(path, imports) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  Function("exports", "require", outputText)(exports, name => {
    assert.ok(name in imports, name);
    return imports[name];
  });
  return exports;
}

const session = "sb-testing-auth-token";
const activeUser = { id: "test", email: "test@example.org", email_confirmed_at: "confirmed" };
function routes({ user = activeUser, error = null, active = true, complete = true, refresh = false } = {}) {
  const config = { getSupabaseConfig: () => ({ url: "https://testing.supabase.co", key: "test" }) };
  const access = { isActiveAccount: async () => active };
  const profile = { isProfessionalProfileComplete: () => complete };
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: {} }) };
  const client = {
    auth: {
      getUser: async () => ({ data: { user }, error }),
      getClaims: async () => ({ data: { claims: { sub: "test" } } }),
    },
    from: () => query,
  };
  const middleware = load("lib/supabase/proxy.ts", {
    "next/server": { NextResponse }, "./config": config,
    "@supabase/ssr": { createServerClient: (_, __, { cookies }) => {
      if (refresh) cookies.setAll([{ name: session, value: "new", options: { path: "/" } }], {});
      return client;
    } },
  });
  const { proxy } = load("proxy.ts", {
    "next/server": { NextResponse }, "./lib/supabase/proxy": middleware,
    "./lib/supabase/config": config, "./lib/accountAccessServer": access,
    "./lib/accountRegistration": profile, "./lib/developmentGate": {},
    "./lib/developmentRegistration": { developmentTesterEmails: () => [activeUser.email] },
  });
  const { redirectAuthenticatedEntry } = load("app/account/redirectAuthenticatedEntry.ts", {
    "server-only": {}, "next/navigation": { redirect: path => { throw Error(path); } },
    "../../lib/supabase/server": { createSupabaseServerClient: async () => client },
    "../../lib/accountAccessServer": access, "../../lib/accountRegistration": profile,
  });
  return { proxy, entry: redirectAuthenticatedEntry };
}

function request(path) {
  return new NextRequest("https://example.org" + path, { headers: {
    cookie: `${session}.0=part1; ${session}.1=part2; ${session}-code-verifier=keep; ccc_beta_access=keep; sb-other-auth-token=keep`,
  } });
}

test("deleted identity with valid claims stops at sign-in and clears just its session", async () => {
  const { proxy, entry } = routes({ user: null, error: { code: "user_not_found" } });
  for (const path of ["/my-view", "/account", "/api/calendar/status", "/account/sign-in", "/account/create"]) {
    const req = request(path);
    const res = await proxy(req);
    assert.deepEqual(res.cookies.getAll().map(c => c.name), [session + ".0", session + ".1"]);
    assert.ok(res.cookies.getAll().every(c => c.expires.getTime() === 0));
    assert.equal(req.cookies.getAll().length, 3);
    assert.match(res.headers.get("cache-control"), /no-store/);
    if (path.startsWith("/api/")) assert.equal(res.status, 403);
    else if (path.startsWith("/account/")) assert.equal(res.status, 200);
    else assert.equal(new URL(res.headers.get("location")).pathname, "/account/sign-in");
  }
  await entry();
});

test("transient Auth failure denies protected access without clearing credentials", async () => {
  const { proxy, entry } = routes({ user: null, error: { status: 503 } });
  const res = await proxy(request("/api/calendar/status"));
  assert.equal(res.status, 403);
  assert.equal(res.cookies.getAll().length, 0);
  await entry();
});

test("suspended and incomplete users reach Account only, with refreshed cookies", async () => {
  for (const state of [{ active: false }, { complete: false }]) {
    const { proxy, entry } = routes({ ...state, refresh: true });
    const res = await proxy(request("/my-view"));
    assert.equal(new URL(res.headers.get("location")).pathname, "/account");
    assert.equal(res.cookies.get(session).value, "new");
    assert.equal((await proxy(request("/account"))).status, 200);
    assert.equal((await proxy(request("/api/calendar/status"))).status, 403);
    await assert.rejects(entry, /^Error: \/account$/);
  }
});

test("complete testers reach Workspace, other and unverified users are denied", async () => {
  const { proxy, entry } = routes();
  assert.equal((await proxy(request("/my-view"))).status, 200);
  await assert.rejects(entry, /^Error: \/my-view$/);
  for (const change of [{ email: "outside@example.org" }, { email_confirmed_at: null }]) {
    const other = routes({ user: { ...activeUser, ...change } });
    assert.equal((await other.proxy(request("/my-view"))).status, 403);
  }
});

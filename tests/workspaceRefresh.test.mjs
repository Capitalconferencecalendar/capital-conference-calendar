import assert from "node:assert/strict";
import test from "node:test";
import {
  getVerifiedWorkspaceUser,
  invalidateWorkspaceAuth,
  resetWorkspaceFocusFreshness,
  subscribeWorkspaceFocus,
  WORKSPACE_FOCUS_FRESHNESS_MS,
} from "../lib/supabase/workspaceRefresh.ts";

test("focus refresh is shared and skips brief returns", () => {
  const originalWindow = globalThis.window;
  const originalNow = Date.now;
  const handlers = new Map();
  let now = 1_000_000;
  Date.now = () => now;
  globalThis.window = {
    addEventListener: (event, handler) => handlers.set(event, handler),
    removeEventListener: (event) => handlers.delete(event),
  };
  try {
    resetWorkspaceFocusFreshness();
    const calls = [0, 0];
    const unsubscribeA = subscribeWorkspaceFocus(() => { calls[0] += 1; });
    const unsubscribeB = subscribeWorkspaceFocus(() => { calls[1] += 1; });
    assert.equal(handlers.size, 1);
    handlers.get("focus")();
    now += WORKSPACE_FOCUS_FRESHNESS_MS - 1;
    handlers.get("focus")();
    assert.deepEqual(calls, [1, 1]);
    now += 1;
    handlers.get("focus")();
    assert.deepEqual(calls, [2, 2]);
    unsubscribeA();
    unsubscribeB();
    assert.equal(handlers.size, 0);
  } finally {
    Date.now = originalNow;
    globalThis.window = originalWindow;
  }
});

test("auth verification shares only concurrent requests", async () => {
  invalidateWorkspaceAuth();
  let calls = 0;
  let finish;
  const client = { auth: { getUser: () => {
    calls += 1;
    return new Promise((resolve) => { finish = resolve; });
  } } };
  const first = getVerifiedWorkspaceUser(client);
  const second = getVerifiedWorkspaceUser(client);
  assert.equal(calls, 1);
  finish({ data: { user: { id: "user-a" } }, error: null });
  assert.equal((await first).user.id, "user-a");
  assert.equal((await second).user.id, "user-a");
  const third = getVerifiedWorkspaceUser(client);
  assert.equal(calls, 2);
  finish({ data: { user: { id: "user-b" } }, error: null });
  assert.equal((await third).user.id, "user-b");
});

test("auth invalidation prevents reusing an earlier in-flight identity", async () => {
  invalidateWorkspaceAuth();
  const finishes = [];
  const client = { auth: { getUser: () => new Promise((resolve) => finishes.push(resolve)) } };
  const oldRequest = getVerifiedWorkspaceUser(client);
  invalidateWorkspaceAuth();
  const newRequest = getVerifiedWorkspaceUser(client);
  assert.equal(finishes.length, 2);
  finishes[0]({ data: { user: { id: "user-a" } }, error: null });
  finishes[1]({ data: { user: { id: "user-b" } }, error: null });
  assert.equal((await oldRequest).user.id, "user-a");
  assert.equal((await newRequest).user.id, "user-b");
});

test("failed verification never leaves a reusable identity", async () => {
  invalidateWorkspaceAuth();
  let calls = 0;
  const client = { auth: { getUser: async () => {
    calls += 1;
    if (calls === 1) throw new Error("expired session");
    return { data: { user: { id: "user-b" } }, error: null };
  } } };
  assert.deepEqual(await getVerifiedWorkspaceUser(client), { user: null, error: true });
  assert.equal((await getVerifiedWorkspaceUser(client)).user.id, "user-b");
  assert.equal(calls, 2);
});

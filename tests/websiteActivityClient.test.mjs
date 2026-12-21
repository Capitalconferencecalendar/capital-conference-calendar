import assert from "node:assert/strict";
import test from "node:test";
import { trackWebsiteActivity } from "../lib/websiteActivityClient.ts";

test("activity transport failure never interrupts the initiating action", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = () => { throw new Error("network unavailable"); };
    assert.doesNotThrow(() => trackWebsiteActivity("search_used"));

    globalThis.fetch = () => Promise.reject(new Error("request failed"));
    assert.doesNotThrow(() => trackWebsiteActivity("filter_used", { category: "location" }));
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildSelectedEventsMailto } from "../lib/shareSelectedEvents.ts";

const event = (id) => ({ id, title: `Conference ${id}`, startDate: "2026-11-09", endDate: "2026-11-10", city: "New York", state: "NY" });

test("Discovery and My Schedule selections use the same email draft format", () => {
  const url = buildSelectedEventsMailto([event("rec-a"), event("rec-b")], (selected) => `https://example.com/${selected.id}`);
  assert.ok(url?.startsWith("mailto:?subject=Selected%20conferences&body="));
  const body = decodeURIComponent(url.split("&body=")[1]);
  assert.match(body, /Conference rec-a/);
  assert.match(body, /Conference rec-b/);
  assert.match(body, /Date: 2026-11-09 to 2026-11-10/);
  assert.match(body, /Location: New York, NY/);
  assert.match(body, /Event URL: https:\/\/example.com\/rec-a/);
});

test("empty selections do not open an email draft and existing 20-event cap remains", () => {
  assert.equal(buildSelectedEventsMailto([], () => ""), null);
  const url = buildSelectedEventsMailto(Array.from({ length: 21 }, (_, index) => event(String(index))), () => "");
  assert.doesNotMatch(decodeURIComponent(url.split("&body=")[1]), /Conference 20/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { promoteTrackedEvent } from "../lib/supabase/promoteTrackedEvent.ts";

test("list membership is removed only after a successful schedule write", async () => {
  const steps = [];
  const result = await promoteTrackedEvent("rec-a", "list-a",
    async (ids) => { steps.push(["schedule", ids]); return true; },
    async (listId, ids) => { steps.push(["remove", listId, ids]); return true; });
  assert.equal(result, "moved");
  assert.deepEqual(steps, [["schedule", ["rec-a"]], ["remove", "list-a", ["rec-a"]]]);
});

test("a failed schedule write never removes the tracked event", async () => {
  let removed = false;
  await assert.rejects(promoteTrackedEvent("rec-a", "list-a",
    async () => { throw new Error("write failed"); },
    async () => { removed = true; return true; }));
  assert.equal(removed, false);
});

test("a failed list removal leaves the event scheduled for explicit retry", async () => {
  const result = await promoteTrackedEvent("rec-a", "list-a",
    async () => true,
    async () => { throw new Error("remove failed"); });
  assert.equal(result, "added-but-tracked");
});

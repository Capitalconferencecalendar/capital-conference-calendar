import test from "node:test";
import assert from "node:assert/strict";
import { excludeProcessedSelection, processSelectedSequentially, selectionMembership } from "../lib/selectionMembership.ts";

test("selection actions only affect missing or present members", () => {
  assert.deepEqual(selectionMembership([], ["a"]), { add: [], remove: [] });
  assert.deepEqual(selectionMembership(["a", "b", "b", "c"], ["a", "c"]), {
    add: ["b"], remove: ["a", "c"],
  });
  assert.deepEqual(selectionMembership(["a"], ["a"]), { add: [], remove: ["a"] });
});

test("only completed events are deselected", () => {
  assert.deepEqual(excludeProcessedSelection(["a"], ["a"]), []);
  assert.deepEqual(excludeProcessedSelection(["a", "b", "c"], ["a", "c"]), ["b"]);
  assert.deepEqual(excludeProcessedSelection(["a", "b"], []), ["a", "b"]);
});

test("sequential removal reports only events completed before a failure", async () => {
  const calls = [];
  const processed = await processSelectedSequentially(["a", "b", "c"], async (id) => {
    calls.push(id);
    if (id === "b") throw new Error("write failed");
    return true;
  });
  assert.deepEqual(processed, ["a"]);
  assert.deepEqual(calls, ["a", "b"]);
  assert.deepEqual(excludeProcessedSelection(["a", "b", "c"], processed), ["b", "c"]);
  assert.deepEqual(await processSelectedSequentially(["a"], async () => false), []);
});

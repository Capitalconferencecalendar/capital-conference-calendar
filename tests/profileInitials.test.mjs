import assert from "node:assert/strict";
import test from "node:test";
import { profileInitials } from "../lib/profileInitials.ts";

test("uses actual professional first and last initials, including compound names", () => {
  assert.equal(profileInitials({ first_name: "  ana maria ", last_name: "de la Cruz" }), "AD");
  assert.equal(profileInitials({ first_name: "e\u0301lodie", last_name: "O'Neil" }), "\u00c9O");
});

test("missing professional names never produce synthetic initials", () => {
  assert.equal(profileInitials(null), "");
  assert.equal(profileInitials({ first_name: " ", last_name: null }), "");
  assert.equal(profileInitials({ first_name: "Lee" }), "L");
  assert.equal(profileInitials({ display_name: "Placeholder Account" }), "");
});

import assert from "node:assert/strict";
import test from "node:test";
import { createDevelopmentAccessCookie, hasDevelopmentAccessCookie, matchesDevelopmentAccessCode } from "../lib/developmentGate.ts";

test("gate requires the configured code and a signed, unexpired cookie", async () => {
  process.env.BETA_ACCESS_CODE = "only-for-this-test";
  try {
    assert.equal(await matchesDevelopmentAccessCode("incorrect"), false);
    assert.equal(await matchesDevelopmentAccessCode("only-for-this-test"), true);
    const cookie = await createDevelopmentAccessCookie();
    assert.equal(cookie.name, "ccc_beta_access");
    assert.equal(await hasDevelopmentAccessCookie(cookie.value), true);
    assert.equal(await hasDevelopmentAccessCookie("granted"), false);
    assert.equal(await hasDevelopmentAccessCookie(`x${cookie.value.slice(1)}`), false);
  } finally {
    delete process.env.BETA_ACCESS_CODE;
  }
  assert.equal(await matchesDevelopmentAccessCode("only-for-this-test"), false);
});

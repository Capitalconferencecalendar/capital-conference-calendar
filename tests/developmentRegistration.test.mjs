import assert from "node:assert/strict";
import test from "node:test";
import { developmentRegistrationConfigured, developmentRegistrationDocuments, developmentTesterEmails } from "../lib/developmentRegistration.ts";

const configured = {
  CCC_DEV_REGISTRATION_TEST_ENABLED: "true",
  NEXT_PUBLIC_SUPABASE_URL: "https://knljnlsxsejlnfrfecbe.supabase.co",
  NEXT_PUBLIC_CALENDAR_ORIGIN: "https://ccc-development.vercel.app",
  CCC_DEV_TESTER_EMAILS: "tester@example.com",
};

test("only the explicitly authorized Development plus address joins existing testers", () => {
  const env = { ...configured, CCC_DEV_TESTER_EMAILS: " other@example.org, tester@example.com",
    CCC_DEV_TESTER_ALIAS: " Tester+verify@EXAMPLE.COM " };
  const existing = ["other@example.org", "tester@example.com"];
  assert.deepEqual(developmentTesterEmails(env), [...existing, "tester+verify@example.com"]);
  for (const change of [
    { CCC_DEV_TESTER_ALIAS: "tester+verify@another.org" },
    { CCC_DEV_TESTER_ALIAS: "tester+*@example.com" },
    { CCC_DEV_TESTER_ALIAS: "tester+verify@example.com,tester+second@example.com" },
    { CCC_DEV_REGISTRATION_TEST_ENABLED: "false" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" },
    { NEXT_PUBLIC_CALENDAR_ORIGIN: "https://example.com" },
  ]) assert.deepEqual(developmentTesterEmails({ ...env, ...change }), existing);
  assert.deepEqual(developmentTesterEmails({ ...env, CCC_DEV_TESTER_EMAILS: "" }), []);
});

test("additional aliases preserve existing testers and require an approved base and the Development gate", () => {
  const env = {
    ...configured,
    CCC_DEV_TESTER_ALIAS: "tester+verify@example.com",
    CCC_DEV_TESTER_ADDITIONAL_ALIASES: " Tester+Verify2@EXAMPLE.com ,tester+verify@example.com,other+verify@example.com,tester+*@example.com,tester+tag+more@example.com",
  };
  assert.deepEqual(developmentTesterEmails(env), ["tester@example.com", "tester+verify@example.com", "tester+verify2@example.com"]);
  for (const change of [
    { CCC_DEV_REGISTRATION_TEST_ENABLED: "false" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" },
    { NEXT_PUBLIC_CALENDAR_ORIGIN: "https://example.org" },
  ]) assert.deepEqual(developmentTesterEmails({ ...env, ...change }), ["tester@example.com"]);
  assert.deepEqual(developmentTesterEmails({ ...env, CCC_DEV_TESTER_EMAILS: "" }), []);
});

test("Development test registration fails closed outside its exact project and opt-in", () => {
  assert.equal(developmentRegistrationConfigured(configured), true);
  assert.equal(developmentRegistrationConfigured({ ...configured, CCC_DEV_REGISTRATION_TEST_ENABLED: "false" }), false);
  assert.equal(developmentRegistrationConfigured({ ...configured, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }), false);
  assert.equal(developmentRegistrationConfigured({ ...configured, NEXT_PUBLIC_CALENDAR_ORIGIN: "https://capital-conference-calendar.vercel.app" }), false);
  assert.equal(developmentRegistrationConfigured({ ...configured, CCC_DEV_TESTER_EMAILS: "" }), false);
});

test("draft acknowledgment has distinct versions and uses current document hashes", () => {
  const documents = developmentRegistrationDocuments(configured);
  assert.equal(documents?.kind, "development-test");
  assert.equal(documents?.termsVersion, "draft-1.0-development-test");
  assert.match(documents?.termsHash || "", /^[a-f0-9]{64}$/);
  assert.deepEqual(developmentTesterEmails({ CCC_DEV_TESTER_EMAILS: " A@EXAMPLE.COM, b@example.com " }),
    ["a@example.com", "b@example.com"]);
});

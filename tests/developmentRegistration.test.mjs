import assert from "node:assert/strict";
import test from "node:test";
import { developmentRegistrationConfigured, developmentRegistrationDocuments, developmentTesterEmails } from "../lib/developmentRegistration.ts";

const configured = {
  CCC_DEV_REGISTRATION_TEST_ENABLED: "true",
  NEXT_PUBLIC_SUPABASE_URL: "https://knljnlsxsejlnfrfecbe.supabase.co",
  NEXT_PUBLIC_CALENDAR_ORIGIN: "https://ccc-development.vercel.app",
  CCC_DEV_TESTER_EMAILS: "tester@example.com",
};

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

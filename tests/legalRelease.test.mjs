import assert from "node:assert/strict";
import test from "node:test";
import { approvedLegalDocuments, draftDocumentHash, registrationLegalDocuments } from "../lib/legalRelease.ts";

const approved = {
  NEXT_PUBLIC_CALENDAR_ORIGIN: "https://ccc-development.vercel.app",
  CCC_LEGAL_APPROVED: "true",
  CCC_REGISTRATION_ENABLED: "true",
  CCC_TERMS_VERSION: "1.0",
  CCC_PRIVACY_VERSION: "1.0",
  CCC_TERMS_URL: "https://ccc-development.vercel.app/legal/terms",
  CCC_PRIVACY_URL: "https://ccc-development.vercel.app/legal/privacy",
  CCC_TERMS_APPROVED_SHA256: draftDocumentHash("terms"),
  CCC_PRIVACY_APPROVED_SHA256: draftDocumentHash("privacy"),
};

test("URLs and versions alone cannot approve drafts or open registration", () => {
  const { CCC_LEGAL_APPROVED, CCC_REGISTRATION_ENABLED, ...urlsOnly } = approved;
  assert.equal(approvedLegalDocuments(urlsOnly), null);
  assert.equal(registrationLegalDocuments(urlsOnly), null);
  assert.equal(registrationLegalDocuments({ ...approved, CCC_REGISTRATION_ENABLED: "false" }), null);
  assert.ok(approvedLegalDocuments({ ...approved, CCC_REGISTRATION_ENABLED: "false" }));
});

test("approval is tied to exact v1.0 document bytes and legal route URLs", () => {
  assert.ok(registrationLegalDocuments(approved));
  assert.equal(approvedLegalDocuments({ ...approved, CCC_TERMS_APPROVED_SHA256: "0".repeat(64) }), null);
  assert.equal(approvedLegalDocuments({ ...approved, CCC_PRIVACY_VERSION: "2.0" }), null);
  assert.equal(approvedLegalDocuments({ ...approved, CCC_TERMS_URL: "https://example.com/legal/terms" , CCC_PRIVACY_URL: "https://ccc-development.vercel.app/legal/privacy" }), null);
  assert.equal(approvedLegalDocuments({ ...approved, CCC_TERMS_URL: "https://ccc-development.vercel.app/account/create" }), null);
});

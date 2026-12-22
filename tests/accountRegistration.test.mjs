import assert from "node:assert/strict";
import test from "node:test";
import { isProfessionalProfileComplete, requiresLinkedinForEmail, validateProfessionalDetails, validLinkedinUrl } from "../lib/accountRegistration.ts";

function details(email, linkedinUrl = "") {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    firstName: "Ana-Maria", lastName: "O'Neil", company: "Independent",
    title: "Advisor", email, linkedinUrl,
  })) form.set(key, value);
  return validateProfessionalDetails(form);
}

test("corporate email needs no LinkedIn profile", () => {
  assert.equal(details("Ana@company.example").details?.email, "ana@company.example");
});

test("common personal email requires a professional LinkedIn profile", () => {
  assert.equal(requiresLinkedinForEmail("Ana@GMAIL.COM"), true);
  assert.equal(requiresLinkedinForEmail("ana@company.example"), false);
  assert.match(details("ana@gmail.com").error, /LinkedIn/);
  assert.equal(details("ana@gmail.com", "https://www.linkedin.com/in/ana-oneil?trk=public").details?.linkedinUrl,
    "https://www.linkedin.com/in/ana-oneil");
});

test("disposable domains and deceptive LinkedIn hosts are rejected", () => {
  assert.match(details("ana@mailinator.com").error, /temporary/);
  assert.equal(validLinkedinUrl("https://www.linkedin.com.evil.example/in/ana"), null);
  assert.equal(validLinkedinUrl("http://www.linkedin.com/in/ana"), null);
});

test("professional fields accept legitimate punctuation but reject empty and oversized values", () => {
  assert.equal(details("ana@company.example").details?.lastName, "O'Neil");
  const form = new FormData();
  form.set("firstName", "A".repeat(121));
  form.set("lastName", "O'Neil");
  form.set("company", "Independent");
  form.set("title", "Advisor");
  form.set("email", "ana@company.example");
  assert.ok(validateProfessionalDetails(form).error);
});

test("legacy onboarding uses core professional fields while new registration retains LinkedIn validation", () => {
  const profile = { first_name: "Ana", last_name: "O'Neil", company: "Independent", title: "Advisor", linkedin_url: null };
  assert.equal(isProfessionalProfileComplete(profile), true);
  assert.equal(isProfessionalProfileComplete({ ...profile, title: " " }), false);
  assert.equal(isProfessionalProfileComplete(null), false);
  assert.match(details("ana@gmail.com").error, /LinkedIn/);
  assert.equal(details("ana@gmail.com").details, undefined);
  const legacyForm = new FormData();
  for (const [key, value] of Object.entries({ firstName: "Ana", lastName: "O'Neil", company: "Independent", title: "Advisor", email: "ana@gmail.com" })) legacyForm.set(key, value);
  assert.equal(validateProfessionalDetails(legacyForm, false).details?.email, "ana@gmail.com");
});

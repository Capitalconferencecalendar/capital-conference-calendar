import { draftDocumentHash } from "./legalRelease.ts";

const developmentSupabaseHost = "knljnlsxsejlnfrfecbe.supabase.co";
const developmentSite = "https://ccc-development.vercel.app";

function developmentTestSite(env: NodeJS.ProcessEnv) {
  try {
    return env.CCC_DEV_REGISTRATION_TEST_ENABLED === "true"
      && new URL(env.NEXT_PUBLIC_SUPABASE_URL || "").host === developmentSupabaseHost
      && new URL(env.NEXT_PUBLIC_CALENDAR_ORIGIN || "").origin === developmentSite;
  } catch { return false; }
}

export function developmentTesterEmails(env: NodeJS.ProcessEnv = process.env) {
  const approved = (env.CCC_DEV_TESTER_EMAILS || "").split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean);
  if (!developmentTestSite(env)) return approved;
  // Keep both write-only Vercel values intact. Each alias needs an approved base.
  const aliases = [env.CCC_DEV_TESTER_ALIAS, ...(env.CCC_DEV_TESTER_ADDITIONAL_ALIASES || "").split(",")];
  for (const entry of aliases) {
    const alias = entry?.trim().toLowerCase();
    const parts = alias?.match(/^([a-z0-9._-]+)\+[a-z0-9_-]+@([a-z0-9.-]+)$/);
    if (alias && parts && approved.includes(parts[1] + "@" + parts[2]) && !approved.includes(alias))
      approved.push(alias);
  }
  return approved;
}

export function developmentRegistrationConfigured(env: NodeJS.ProcessEnv = process.env) {
  return developmentTestSite(env) && developmentTesterEmails(env).length > 0;
}

export function developmentRegistrationDocuments(env: NodeJS.ProcessEnv = process.env) {
  if (!developmentRegistrationConfigured(env)) return null;
  return {
    kind: "development-test" as const,
    termsVersion: "draft-1.0-development-test",
    privacyVersion: "draft-1.0-development-test",
    termsUrl: `${developmentSite}/legal/terms`,
    privacyUrl: `${developmentSite}/legal/privacy`,
    termsHash: draftDocumentHash("terms"),
    privacyHash: draftDocumentHash("privacy"),
  };
}

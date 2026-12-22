import { draftDocumentHash } from "./legalRelease.ts";

const developmentSupabaseHost = "knljnlsxsejlnfrfecbe.supabase.co";
const developmentSite = "https://ccc-development.vercel.app";

export function developmentTesterEmails(env: NodeJS.ProcessEnv = process.env) {
  return (env.CCC_DEV_TESTER_EMAILS || "").split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean);
}

export function developmentRegistrationConfigured(env: NodeJS.ProcessEnv = process.env) {
  try {
    return env.CCC_DEV_REGISTRATION_TEST_ENABLED === "true"
      && new URL(env.NEXT_PUBLIC_SUPABASE_URL || "").host === developmentSupabaseHost
      && new URL(env.NEXT_PUBLIC_CALENDAR_ORIGIN || "").origin === developmentSite
      && developmentTesterEmails(env).length > 0;
  } catch { return false; }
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

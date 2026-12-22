import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

export function draftDocumentHash(kind: "terms" | "privacy") {
  const body = readFileSync(path.join(process.cwd(), "legal", "drafts", `${kind}-v1.0.md`));
  return createHash("sha256").update(body).digest("hex");
}

function documentUrl(value: string | undefined, pathname: string) {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" && url.pathname === pathname && !url.search && !url.hash ? url.toString() : null;
  } catch { return null; }
}

export function approvedLegalDocuments(env: NodeJS.ProcessEnv = process.env) {
  if (env.CCC_LEGAL_APPROVED !== "true" || env.CCC_TERMS_VERSION !== "1.0" || env.CCC_PRIVACY_VERSION !== "1.0") return null;
  const termsUrl = documentUrl(env.CCC_TERMS_URL, "/legal/terms");
  const privacyUrl = documentUrl(env.CCC_PRIVACY_URL, "/legal/privacy");
  let siteOrigin: string;
  try { siteOrigin = new URL(env.NEXT_PUBLIC_CALENDAR_ORIGIN || "").origin; } catch { return null; }
  if (!termsUrl || !privacyUrl || new URL(termsUrl).origin !== siteOrigin
    || new URL(privacyUrl).origin !== siteOrigin) return null;
  const termsHash = draftDocumentHash("terms");
  const privacyHash = draftDocumentHash("privacy");
  if (env.CCC_TERMS_APPROVED_SHA256 !== termsHash || env.CCC_PRIVACY_APPROVED_SHA256 !== privacyHash) return null;
  return { kind: "approved" as const, termsVersion: "1.0", privacyVersion: "1.0", termsUrl, privacyUrl, termsHash, privacyHash };
}

export function registrationLegalDocuments(env: NodeJS.ProcessEnv = process.env) {
  return env.CCC_REGISTRATION_ENABLED === "true" ? approvedLegalDocuments(env) : null;
}

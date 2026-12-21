import "server-only";

import { calendarServiceClient } from "./calendarFeedServer";

export function legalDocuments() {
  const termsVersion = process.env.CCC_TERMS_VERSION?.trim();
  const privacyVersion = process.env.CCC_PRIVACY_VERSION?.trim();
  const termsUrl = process.env.CCC_TERMS_URL?.trim();
  const privacyUrl = process.env.CCC_PRIVACY_URL?.trim();
  const validUrl = (value: string | undefined) => {
    try { return !!value && new URL(value).protocol === "https:"; } catch { return false; }
  };
  if (!termsVersion || !privacyVersion || !validUrl(termsUrl) || !validUrl(privacyUrl)) return null;
  return { termsVersion, privacyVersion, termsUrl: termsUrl!, privacyUrl: privacyUrl! };
}

export async function isActiveAccount(userId: string): Promise<boolean> {
  const service = calendarServiceClient();
  if (!service) return false;
  const { data, error } = await service.rpc("account_is_active", { p_user_id: userId });
  return !error && data === true;
}

export async function accountAccess(userId: string) {
  const service = calendarServiceClient();
  if (!service) return null;
  const { data, error } = await service.from("account_access")
    .select("status,legacy_access,terms_version,privacy_version,terms_accepted_at,privacy_acknowledged_at")
    .eq("user_id", userId).maybeSingle();
  return error ? null : data;
}

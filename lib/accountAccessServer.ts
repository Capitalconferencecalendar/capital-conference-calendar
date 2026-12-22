import "server-only";

import { calendarServiceClient } from "./calendarFeedServer";
import { approvedLegalDocuments } from "./legalRelease";

export function legalDocuments() {
  return approvedLegalDocuments();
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

import "server-only";

import { cookies } from "next/headers";
import { developmentAccessCookieName, hasDevelopmentAccessCookie } from "./developmentGate";
import { developmentRegistrationDocuments } from "./developmentRegistration";
import { registrationLegalDocuments } from "./legalRelease";

export async function registrationDocuments() {
  const approved = registrationLegalDocuments();
  if (approved) return approved;
  const cookie = (await cookies()).get(developmentAccessCookieName)?.value;
  return await hasDevelopmentAccessCookie(cookie) ? developmentRegistrationDocuments() : null;
}

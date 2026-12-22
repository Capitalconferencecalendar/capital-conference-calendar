import AccountEntry from "../AccountEntry";
import { registrationDocuments } from "../../../lib/registrationDocumentsServer";
import { redirectAuthenticatedEntry } from "../redirectAuthenticatedEntry";

export default async function SignInPage({ searchParams }: { searchParams?: Promise<{ error?: string; next?: string }> }) {
  await redirectAuthenticatedEntry();
  const params = await searchParams;
  return <AccountEntry initialMode="sign-in" legal={await registrationDocuments()} linkError={params?.error === "link"} next={params?.next} />;
}

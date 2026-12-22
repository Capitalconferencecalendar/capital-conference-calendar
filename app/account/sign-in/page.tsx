import AccountEntry from "../AccountEntry";
import { registrationLegalDocuments } from "../../../lib/legalRelease";

export default async function SignInPage({ searchParams }: { searchParams?: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  return <AccountEntry initialMode="sign-in" legal={registrationLegalDocuments()} linkError={params?.error === "link"} next={params?.next} />;
}

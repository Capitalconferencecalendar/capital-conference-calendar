import AccountEntry from "../AccountEntry";
import { legalDocuments } from "../../../lib/accountAccessServer";

export default async function SignInPage({ searchParams }: { searchParams?: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  return <AccountEntry initialMode="sign-in" legal={legalDocuments()} linkError={params?.error === "link"} next={params?.next} />;
}

import AccountEntry from "../AccountEntry";
import { registrationDocuments } from "../../../lib/registrationDocumentsServer";
import { redirectAuthenticatedEntry } from "../redirectAuthenticatedEntry";

export default async function CreateAccountPage() {
  await redirectAuthenticatedEntry();
  return <AccountEntry initialMode="create" legal={await registrationDocuments()} />;
}

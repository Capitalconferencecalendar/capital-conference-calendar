import AccountEntry from "../AccountEntry";
import { registrationDocuments } from "../../../lib/registrationDocumentsServer";

export default async function CreateAccountPage() {
  return <AccountEntry initialMode="create" legal={await registrationDocuments()} />;
}

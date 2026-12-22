import AccountEntry from "../AccountEntry";
import { registrationLegalDocuments } from "../../../lib/legalRelease";

export default function CreateAccountPage() {
  return <AccountEntry initialMode="create" legal={registrationLegalDocuments()} />;
}

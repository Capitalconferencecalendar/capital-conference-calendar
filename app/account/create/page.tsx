import AccountEntry from "../AccountEntry";
import { legalDocuments } from "../../../lib/accountAccessServer";

export default function CreateAccountPage() {
  return <AccountEntry initialMode="create" legal={legalDocuments()} />;
}

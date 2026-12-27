import AccountEntry from "../AccountEntry";
import { registrationDocuments } from "../../../lib/registrationDocumentsServer";

export default async function ForgotPasswordPage() {
  return <AccountEntry initialMode="forgot-password" legal={await registrationDocuments()} />;
}

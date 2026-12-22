import type { Metadata } from "next";
import DraftDocument from "../DraftDocument";
import { getPublicTickerEvents } from "../../../lib/publicTickerEvents";

export const metadata: Metadata = { title: "Draft Terms and Conditions | Capital Conference Database", robots: { index: false, follow: false } };

export default async function TermsPage() {
  return <DraftDocument kind="terms" tickerEvents={await getPublicTickerEvents().catch(() => [])} />;
}

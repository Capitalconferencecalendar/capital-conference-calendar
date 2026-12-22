import type { Metadata } from "next";
import DraftDocument from "../DraftDocument";
import { getPublicTickerEvents } from "../../../lib/publicTickerEvents";

export const metadata: Metadata = { title: "Draft Privacy Policy | Capital Conference Database", robots: { index: false, follow: false } };

export default async function PrivacyPage() {
  return <DraftDocument kind="privacy" tickerEvents={await getPublicTickerEvents().catch(() => [])} />;
}

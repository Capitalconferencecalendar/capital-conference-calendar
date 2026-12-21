import type { Metadata } from "next";
import AppShell from "../components/AppShell";
import { getPublicTickerEvents } from "../../lib/publicTickerEvents";
import styles from "./account.module.css";

export const metadata: Metadata = {
  title: "Account | Capital Conference Database",
};

export const revalidate = 300;

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const tickerEvents = await getPublicTickerEvents().catch(() => []);
  return (
    <AppShell active="account" simpleAuthHeader tickerEvents={tickerEvents}>
      <div className={styles.frame}>
        {children}
      </div>
    </AppShell>
  );
}

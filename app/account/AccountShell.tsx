"use client";

import { usePathname } from "next/navigation";
import AppShell from "../components/AppShell";
import styles from "./account.module.css";

const entryPaths = new Set([
  "/account/create",
  "/account/sign-in",
  "/account/forgot-password",
  "/account/reset-password",
]);

export default function AccountShell({ children, complete, tickerEvents }: {
  children: React.ReactNode;
  complete: boolean;
  tickerEvents: Array<{ id: string; title: string; startDate: string; endDate: string; city: string }>;
}) {
  const entry = entryPaths.has(usePathname());
  return (
    <AppShell active="account" simpleAuthHeader={entry || !complete} hideHeader={entry} tickerEvents={tickerEvents}>
      <div className={!entry && complete ? styles.accountFrame : styles.frame}>{children}</div>
    </AppShell>
  );
}

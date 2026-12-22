import type { Metadata } from "next";
import AppShell from "../components/AppShell";
import { getPublicTickerEvents } from "../../lib/publicTickerEvents";
import styles from "./account.module.css";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { isActiveAccount } from "../../lib/accountAccessServer";
import { isProfessionalProfileComplete } from "../../lib/accountRegistration";

export const metadata: Metadata = {
  title: "Account | Capital Conference Database",
};

export const revalidate = 300;

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const tickerEvents = await getPublicTickerEvents().catch(() => []);
  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.auth.getClaims() : { data: null };
  const userId = data?.claims?.sub;
  const { data: profile } = userId && supabase
    ? await supabase.from("profiles").select("first_name,last_name,company,title,linkedin_url")
      .eq("user_id", userId).maybeSingle()
    : { data: null };
  const complete = Boolean(userId && await isActiveAccount(userId)
    && isProfessionalProfileComplete(profile));
  return (
    <AppShell active="account" simpleAuthHeader={!complete} tickerEvents={tickerEvents}>
      <div className={styles.frame}>
        {children}
      </div>
    </AppShell>
  );
}

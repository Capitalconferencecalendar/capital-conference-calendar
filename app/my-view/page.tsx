import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AppShell from "../components/AppShell";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import MyViewClient from "./MyViewClient";
import { isActiveAccount } from "../../lib/accountAccessServer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Workspace | Capital Conference Database",
};

export default async function MyViewPage() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = supabase ? await supabase.auth.getClaims() : { data: null, error: null };
  if (error || !data?.claims) redirect("/account/sign-in?next=%2Fmy-view");
  if (!await isActiveAccount(data.claims.sub)) redirect("/account");

  return (
    <AppShell active="dashboard" workspaceMode="myview">
      <MyViewClient />
    </AppShell>
  );
}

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
  if (!supabase) redirect("/account/sign-in?next=%2Fmy-view");
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) redirect("/account/sign-in?next=%2Fmy-view");
  const userId = data.claims.sub;
  const [active, { data: profile }] = await Promise.all([
    isActiveAccount(userId),
    supabase.from("profiles").select("first_name,last_name,company").eq("user_id", userId).maybeSingle(),
  ]);
  if (!active) redirect("/account");
  const fullName = [profile?.first_name?.trim(), profile?.last_name?.trim()].filter(Boolean).join(" ");

  return (
    <AppShell active="dashboard" workspaceMode="myview">
      <MyViewClient fullName={fullName} company={profile?.company?.trim()} />
    </AppShell>
  );
}

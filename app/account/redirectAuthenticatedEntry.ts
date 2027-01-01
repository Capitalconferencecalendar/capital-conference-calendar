import "server-only";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { isActiveAccount } from "../../lib/accountAccessServer";
import { isProfessionalProfileComplete } from "../../lib/accountRegistration";

export async function redirectAuthenticatedEntry() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  // A signed JWT can outlive both its session and its Auth identity.
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return;
  if (!await isActiveAccount(user.id)) redirect("/account");
  const { data: profile } = await supabase.from("profiles")
    .select("first_name,last_name,company,title,linkedin_url")
    .eq("user_id", user.id).maybeSingle();
  if (isProfessionalProfileComplete(profile)) redirect("/my-view");
  redirect("/account");
}

import "server-only";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { isActiveAccount } from "../../lib/accountAccessServer";
import { isProfessionalProfileComplete } from "../../lib/accountRegistration";

export async function redirectAuthenticatedEntry() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return;
  const { data: profile } = await supabase.from("profiles")
    .select("first_name,last_name,company,title,linkedin_url")
    .eq("user_id", data.claims.sub).maybeSingle();
  if (await isActiveAccount(data.claims.sub) && isProfessionalProfileComplete(profile))
    redirect("/my-view");
  redirect("/account");
}

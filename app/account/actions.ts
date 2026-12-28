"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { ensureProfile } from "../../lib/supabase/profile";
import { recordWebsiteActivity } from "../../lib/websiteActivityServer";
import { accountAccess, isActiveAccount, legalDocuments } from "../../lib/accountAccessServer";
import { calendarServiceClient } from "../../lib/calendarFeedServer";
import { isProfessionalProfileComplete, validateProfessionalDetails } from "../../lib/accountRegistration";
import { developmentTesterEmails } from "../../lib/developmentRegistration";
import { registrationDocuments } from "../../lib/registrationDocumentsServer";

type AuthResult = { error: string; success: string };

function emailFrom(formData: FormData) {
  const value = formData.get("email");
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function passwordFrom(formData: FormData) {
  const value = formData.get("password");
  return typeof value === "string" && value.length >= 8 ? value : null;
}

function safeWorkspaceReturn(formData: FormData) {
  const value = formData.get("next");
  if (typeof value !== "string") return "/account";
  try {
    const url = new URL(value, "http://localhost");
    if (url.origin !== "http://localhost") return "/account";
    if (url.pathname !== "/discovery" && url.pathname !== "/market-view" && url.pathname !== "/my-view") return "/account";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/account";
  }
}

async function appOrigin() {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  const host = requestHeaders.get("host");
  if (!origin || !host) return null;
  try {
    const url = new URL(origin);
    const local = ["localhost", "127.0.0.1"].includes(url.hostname);
    return url.host === host && (url.protocol === "https:" || (url.protocol === "http:" && local))
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

export async function createAccount(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const legal = await registrationDocuments();
  if (!legal) return { error: "Registration is temporarily unavailable.", success: "" };
  const { details, error: detailsError } = validateProfessionalDetails(formData);
  if (!details) return { error: detailsError || "Check your professional details.", success: "" };
  if (legal.kind === "development-test" && !developmentTesterEmails().includes(details.email))
    return { error: "This email is not authorized for Development account testing.", success: "" };
  if (formData.get("acceptTerms") !== "on" || formData.get("acknowledgePrivacy") !== "on")
    return { error: "Review and accept the Terms and acknowledge the Privacy Policy.", success: "" };
  const email = details.email;
  const password = passwordFrom(formData);
  if (!password) return { error: "Use a password with at least 8 characters.", success: "" };

  const supabase = await createSupabaseServerClient();
  const origin = await appOrigin();
  if (!supabase || !origin) return { error: "Account creation is not configured for this site yet.", success: "" };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) return { error: "We couldn't create your account. Please try again.", success: "" };

  if (data.session) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Email verification is not configured for registration yet.", success: "" };
  }

  if (!data.user || !data.user.identities?.length || data.user.email?.toLowerCase() !== email)
    return { error: "", success: "Check your email for a verification link if an account can be created." };
  const service = calendarServiceClient();
  if (!service) return { error: "Account setup could not finish. Contact support.", success: "" };
  const common = {
    p_user_id: data.user.id, p_email: email,
    p_first_name: details.firstName, p_last_name: details.lastName,
    p_company: details.company, p_title: details.title, p_linkedin_url: details.linkedinUrl,
    p_terms_sha256: legal.termsHash, p_privacy_sha256: legal.privacyHash,
  };
  const { error: setupError } = legal.kind === "development-test"
    ? await service.rpc("complete_development_test_registration", common)
    : await service.rpc("complete_professional_registration", {
      ...common, p_terms_version: legal.termsVersion, p_privacy_version: legal.privacyVersion,
    });
  if (setupError) return { error: "Account setup could not finish. Contact support.", success: "" };
  return { error: "", success: "Check your email for a verification link, then sign in." };
}

export async function signIn(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = emailFrom(formData);
  const password = formData.get("password");
  if (!email || typeof password !== "string" || !password) {
    return { error: "Enter your email and password.", success: "" };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Sign-in is not configured for this site yet.", success: "" };

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const message = error.message.toLowerCase();
    return {
      error: message.includes("email not confirmed")
        ? "Please verify your email before signing in."
        : message.includes("invalid login")
          ? "Email or password is incorrect."
          : "We couldn't sign you in. Please try again.",
      success: "",
    };
  }

  if (!data.user) return { error: "We couldn't verify your account. Please try again.", success: "" };
  const profileError = await ensureProfile(supabase, data.user.id);
  if (profileError) return { error: "Signed in, but profile setup did not finish. Please try again.", success: "" };
  const access = await accountAccess(data.user.id);
  if (access?.status === "suspended") {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "This account is currently unavailable. Contact CCC support.", success: "" };
  }
  after(() => recordWebsiteActivity(data.user!.id, { action: "sign_in" }));
  revalidatePath("/account");
  const { data: profile } = await supabase.from("profiles")
    .select("first_name,last_name,company,title,linkedin_url").eq("user_id", data.user.id).maybeSingle();
  if (!await isActiveAccount(data.user.id) || !isProfessionalProfileComplete(profile))
    redirect("/account");
  redirect(safeWorkspaceReturn(formData));
}

export async function acceptLegalDocuments(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const legal = legalDocuments();
  if (!legal) return { error: "The legal documents are not available yet.", success: "" };
  if (formData.get("acceptTerms") !== "on" || formData.get("acknowledgePrivacy") !== "on")
    return { error: "Accept the Terms and acknowledge the Privacy Policy.", success: "" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = supabase ? await supabase.auth.getUser() : { data: null, error: null };
  if (error || !data?.user?.email_confirmed_at) return { error: "Verify your email first.", success: "" };
  const service = calendarServiceClient();
  if (!service) return { error: "Account setup is unavailable.", success: "" };
  const { data: updated, error: writeError } = await service.rpc("accept_account_documents", {
    p_user_id: data.user.id, p_terms_version: legal.termsVersion,
    p_privacy_version: legal.privacyVersion,
    p_terms_sha256: legal.termsHash, p_privacy_sha256: legal.privacyHash,
  });
  if (writeError || updated !== true) return { error: "Account setup could not finish. Contact support.", success: "" };
  revalidatePath("/account");
  redirect("/account");
}

export async function updateProfessionalProfile(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = supabase ? await supabase.auth.getUser() : { data: null, error: null };
  if (error || !data?.user || !await isActiveAccount(data.user.id))
    return { error: "Your account session is unavailable. Sign in again.", success: "" };
  formData.set("email", data.user.email || "");
  const access = await accountAccess(data.user.id);
  const { details, error: detailsError } = validateProfessionalDetails(formData, !access?.legacy_access);
  if (!details) return { error: detailsError || "Check your profile details.", success: "" };
  const { error: writeError } = await supabase!.from("profiles").update({
    first_name: details.firstName, last_name: details.lastName,
    display_name: `${details.firstName} ${details.lastName}`,
    company: details.company, title: details.title, linkedin_url: details.linkedinUrl,
  }).eq("user_id", data.user.id).select("user_id").single();
  if (writeError) return { error: "Your profile could not be saved.", success: "" };
  revalidatePath("/account");
  if (formData.get("onboarding") === "true") {
    const { data: updated } = await supabase!.from("profiles")
      .select("first_name,last_name,company,title,linkedin_url").eq("user_id", data.user.id).maybeSingle();
    if (!isProfessionalProfileComplete(updated))
      return { error: "Complete all required professional information to continue.", success: "" };
    if (!await isActiveAccount(data.user.id))
      return { error: "Your account still needs access setup. Review the requirement shown above.", success: "" };
    revalidatePath("/my-view");
    redirect("/my-view");
  }
  return { error: "", success: "Profile updated." };
}

export async function requestPasswordReset(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = emailFrom(formData);
  if (!email) return { error: "Enter a valid email address.", success: "" };

  const supabase = await createSupabaseServerClient();
  const origin = await appOrigin();
  if (!supabase || !origin) return { error: "Password reset is not configured for this site yet.", success: "" };

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/account/reset-password`,
  });
  if (error) return { error: "We couldn't send a reset link right now. Please try again.", success: "" };
  return { error: "", success: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_previous: AuthResult, formData: FormData): Promise<AuthResult> {
  const password = passwordFrom(formData);
  const confirmation = formData.get("confirmPassword");
  if (!password) return { error: "Use a password with at least 8 characters.", success: "" };
  if (password !== confirmation) return { error: "Passwords do not match.", success: "" };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "Password reset is not configured for this site yet.", success: "" };
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claimsData?.claims) return { error: "Your reset link has expired. Request a new one.", success: "" };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "We couldn't update your password. Request a new reset link and try again.", success: "" };
  revalidatePath("/account");
  redirect("/account?password=updated");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  revalidatePath("/account");
  redirect("/account/sign-in");
}

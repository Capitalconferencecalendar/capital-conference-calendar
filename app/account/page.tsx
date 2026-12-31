import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { signOut } from "./actions";
import { accountAccess, isActiveAccount, legalDocuments } from "../../lib/accountAccessServer";
import { LegalAcceptanceForm, ProfessionalProfileForm } from "./AccountForms";
import { isProfessionalProfileComplete, requiresLinkedinForEmail } from "../../lib/accountRegistration";
import { profileInitials } from "../../lib/profileInitials";
import AccountMonogram from "../components/AccountMonogram";
import styles from "./AccountPage.module.css";

export const dynamic = "force-dynamic";

function EmailStatus({ verified }: { verified: boolean }) {
  return <span className={styles.status}>
    {verified && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" />
    </svg>}
    {verified ? "Email verified" : "Email not verified"}
  </span>;
}

export default async function AccountPage({ searchParams }: { searchParams?: Promise<{ password?: string; setup?: string }> }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/account/sign-in");
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/account/sign-in");

  const params = await searchParams;
  const email = user.email || "";
  const [{ data: profile }, access, active] = await Promise.all([
    supabase.from("profiles").select("user_id,first_name,last_name,company,title,linkedin_url")
      .eq("user_id", user.id).maybeSingle(),
    accountAccess(user.id),
    isActiveAccount(user.id),
  ]);
  const legal = legalDocuments();
  const profileComplete = isProfessionalProfileComplete(profile);
  const onboarding = active && !profileComplete;
  const needsAcceptance = access?.status === "active" && (!active || (legal &&
    (access.legacy_access || access.terms_version !== legal.termsVersion || access.privacy_version !== legal.privacyVersion)));
  const linkedinRequired = !access?.legacy_access && requiresLinkedinForEmail(email);
  const passwordNotice = params?.password === "updated" ?
    <p role="status" className={styles.success}>Your password has been updated.</p> : null;

  if (active && profile && profileComplete && access?.status === "active" && params?.setup !== "failed") {
    const created = new Date(user.created_at);
    const verified = Boolean(email && user.email_confirmed_at);
    return <section className={styles.page}>
      <div>
        <h1>My Account</h1>
        <p>Manage your professional profile and account security.</p>
      </div>
      {passwordNotice}
      {needsAcceptance && legal && <LegalAcceptanceForm legal={legal} />}
      <div className={styles.columns}>
        <aside className={`${styles.card} ${styles.identity}`}>
          <AccountMonogram size="identity" initials={profileInitials(profile)} />
          <h2>{profile.first_name} {profile.last_name}</h2>
          <p className={styles.company}>{profile.company}</p>
          <p>{profile.title}</p>
          <div className={styles.membership}>
            <EmailStatus verified={verified} />
            {Number.isFinite(created.getTime()) && <span>Member since {created.toLocaleDateString("en-US", {
              month: "long", year: "numeric", timeZone: "UTC",
            })}</span>}
          </div>
          <form action={signOut}><button className={styles.signOut} type="submit">Sign Out</button></form>
        </aside>
        <div className={styles.management}>
          <section className={styles.card}>
            <h2>Professional Profile</h2>
            <p>Manage your professional information.</p>
            <ProfessionalProfileForm key={user.id} profile={profile} linkedinRequired={linkedinRequired} />
          </section>
          <section className={styles.card}>
            <h2>Account &amp; Security</h2>
            <div className={styles.row}>
              <div><h3>Email address</h3><p>{email}</p></div>
              <EmailStatus verified={verified} />
            </div>
            <div className={styles.row}>
              <div><h3>Password</h3><p>Request a secure password reset link by email.</p></div>
              <Link href="/account/forgot-password">Change Password</Link>
            </div>
          </section>
          <section className={`${styles.card} ${styles.legal}`}>
            <h2>Legal &amp; Privacy</h2>
            {[["Terms and Conditions", "/legal/terms"], ["Privacy Policy", "/legal/privacy"]].map(([label, path]) =>
              <Link key={path} className={styles.row} href={path}>
                <span>{label}{!legal && <small>Draft</small>}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m9 5 7 7-7 7" />
                </svg>
              </Link>)}
          </section>
        </div>
      </div>
    </section>;
  }

  return (
    <section style={{ display: "grid", gap: "20px" }}>
      <div style={{ borderBottom: "1px solid rgba(147,197,253,0.2)", paddingBottom: "18px" }}>
        <div style={{ color: "#7dc6ff", fontSize: "11px", fontWeight: 900, textTransform: "uppercase" }}>Account</div>
        <h1 style={{ margin: "7px 0 0", color: "#f8fbff", fontSize: "28px" }}>{onboarding ? "Complete Your Professional Profile" : "Your Account"}</h1>
      </div>
      <div style={{ color: "#dbeafe", fontSize: "14px", overflowWrap: "anywhere" }}>{email}</div>
      {passwordNotice}
      {access?.status === "suspended" ? (
        <p role="alert" style={{ color: "#fca5a5", margin: 0 }}>This account is currently unavailable. Contact CCC support.</p>
      ) : !profile || params?.setup === "failed" ? (
        <p role="alert" style={{ color: "#fca5a5", margin: 0, fontSize: "13px" }}>
          Your account is signed in, but profile setup did not finish. Sign out and sign in again to retry.
        </p>
      ) : null}
      {!access ? <p role="alert" style={{ color: "#fca5a5", margin: 0 }}>Account setup is incomplete. Contact CCC support.</p> : null}
      {needsAcceptance ? (
        legal ? <LegalAcceptanceForm legal={legal} /> : <p role="status" style={{ color: "#fcd34d", margin: 0 }}>The Terms and Privacy Policy are being prepared. Your workspace data remains saved.</p>
      ) : null}
      {active && profile ? <>
        <ProfessionalProfileForm profile={profile} onboarding={onboarding} linkedinRequired={linkedinRequired} />
        <section style={{ display: "grid", gap: 7 }}>
          <h2 style={{ color: "#fff", fontSize: 19, margin: 0 }}>Account security</h2>
          <Link href="/account/forgot-password" style={{ color: "#91c8ff", fontSize: 14 }}>Reset password by email</Link>
        </section>
      </> : null}
      <form action={signOut}>
        <button type="submit" style={{ height: "38px", padding: "0 14px", borderRadius: "6px", border: "1px solid rgba(147,197,253,0.35)", background: "#102c49", color: "#f8fbff", fontWeight: 700, cursor: "pointer" }}>
          Sign Out
        </button>
      </form>
    </section>
  );
}

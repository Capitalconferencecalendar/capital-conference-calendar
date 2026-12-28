"use client";

import { useActionState, useState } from "react";
import styles from "./AccountPage.module.css";
import { acceptLegalDocuments, updateProfessionalProfile } from "./actions";

type Legal = { termsVersion: string; privacyVersion: string; termsUrl: string; privacyUrl: string };
type Profile = { first_name: string | null; last_name: string | null; company: string | null; title: string | null; linkedin_url: string | null };

const label: React.CSSProperties = { display: "grid", gap: 6, color: "#dbeafe", fontSize: 13, fontWeight: 650 };
const button: React.CSSProperties = { minHeight: 42, padding: "0 16px", borderRadius: 6, border: "1px solid rgba(147,197,253,.45)", background: "#2868d9", color: "white", fontWeight: 700, cursor: "pointer" };

export function LegalAcceptanceForm({ legal }: { legal: Legal }) {
  const [state, action, pending] = useActionState(acceptLegalDocuments, { error: "", success: "" });
  return <form action={action} style={{ display: "grid", gap: 12 }}>
    <h2 style={{ margin: 0, color: "#fff", fontSize: 19 }}>Complete account setup</h2>
    <p style={{ margin: 0, color: "#b8cde5", fontSize: 13 }}>Review the current documents before using your workspace.</p>
    <label style={label}><span><input type="checkbox" name="acceptTerms" required /> I have read and agree to the <a href={legal.termsUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#91c8ff" }}>Terms and Conditions</a>.</span></label>
    <label style={label}><span><input type="checkbox" name="acknowledgePrivacy" required /> I acknowledge that I have read the <a href={legal.privacyUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#91c8ff" }}>Privacy Policy</a>.</span></label>
    {state.error ? <p role="alert" style={{ color: "#fca5a5", margin: 0 }}>{state.error}</p> : null}
    {state.success ? <p role="status" style={{ color: "#86efac", margin: 0 }}>{state.success}</p> : null}
    <button type="submit" disabled={pending} style={button}>Continue</button>
  </form>;
}

export function ProfessionalProfileForm({ profile, onboarding = false, linkedinRequired }: {
  profile: Profile; onboarding?: boolean; linkedinRequired: boolean;
}) {
  const [draft, setDraft] = useState<Profile | null>(null);
  const [edited, setEdited] = useState(false);
  const [state, action, pending] = useActionState(async (previous: { error: string; success: string }, data: FormData) => {
    const result = await updateProfessionalProfile(previous, data);
    if (result.success) {
      setDraft(null);
      window.dispatchEvent(new Event("ccc:profile-saved"));
    }
    setEdited(false);
    return result;
  }, { error: "", success: "" });

  function field(key: keyof Profile) {
    return {
      value: (draft ?? profile)[key] || "",
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        setDraft({ ...(draft ?? profile), [key]: event.target.value });
        setEdited(true);
      },
    };
  }

  return <form action={action} className={styles.profile}>
    {onboarding && <>
      <input type="hidden" name="onboarding" value="true" />
      <h2>Professional details</h2>
      <p>Complete your professional information to continue to Capital Conference Database.</p>
    </>}
    <fieldset className={styles.fields} disabled={pending}>
      <label>First name<input name="firstName" autoComplete="given-name" {...field("first_name")} required maxLength={120} /></label>
      <label>Last name<input name="lastName" autoComplete="family-name" {...field("last_name")} required maxLength={120} /></label>
      <label>Company or organization<input name="company" autoComplete="organization" {...field("company")} required maxLength={120} /></label>
      <label>Professional title<input name="title" autoComplete="organization-title" {...field("title")} required maxLength={120} /></label>
      <label className={styles.linkedin}>LinkedIn profile URL
        <input type="url" name="linkedinUrl" {...field("linkedin_url")} required={linkedinRequired}
          maxLength={300} placeholder="https://www.linkedin.com/in/your-name" aria-describedby="linkedin-hint" />
      </label>
      <span id="linkedin-hint" className={styles.hint}>{linkedinRequired
        ? "A professional LinkedIn profile is required when using a personal email address."
        : "Optional for professional email addresses."}</span>
    </fieldset>
    <div className={styles.actions}>
      {!edited && !pending && state.error && <span role="alert">{state.error}</span>}
      {!edited && !pending && state.success && <span role="status" className={styles.success}>{state.success}</span>}
      <button type="submit" disabled={pending}>{onboarding ? "Save and Continue" : "Save Changes"}</button>
    </div>
  </form>;
}

"use client";

import { useActionState } from "react";
import { acceptLegalDocuments, updateProfessionalProfile } from "./actions";

type Legal = { termsVersion: string; privacyVersion: string; termsUrl: string; privacyUrl: string };
type Profile = { first_name: string | null; last_name: string | null; company: string | null; title: string | null; linkedin_url: string | null };

const input: React.CSSProperties = {
  width: "100%", minHeight: 42, padding: "0 11px", boxSizing: "border-box",
  borderRadius: 6, border: "1px solid rgba(147,197,253,.32)",
  background: "#f8fbff", color: "#0f172a", fontSize: 14,
};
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

export function ProfessionalProfileForm({ profile, onboarding = false }: { profile: Profile; onboarding?: boolean }) {
  const [state, action, pending] = useActionState(updateProfessionalProfile, { error: "", success: "" });
  return <form action={action} style={{ display: "grid", gap: 14 }}>
    {onboarding ? <input type="hidden" name="onboarding" value="true" /> : null}
    <h2 style={{ margin: 0, color: "#fff", fontSize: 19 }}>{onboarding ? "Professional details" : "Professional profile"}</h2>
    {onboarding ? <p style={{ margin: 0, color: "#b8cde5", fontSize: 14 }}>Complete your professional information to continue to Capital Conference Database.</p> : null}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
      <label style={label}>First name<input style={input} name="firstName" defaultValue={profile.first_name || ""} required maxLength={120} /></label>
      <label style={label}>Last name<input style={input} name="lastName" defaultValue={profile.last_name || ""} required maxLength={120} /></label>
    </div>
    <label style={label}>Company or organization<input style={input} name="company" defaultValue={profile.company || ""} required maxLength={120} /></label>
    <label style={label}>Professional title<input style={input} name="title" defaultValue={profile.title || ""} required maxLength={120} /></label>
    <label style={label}>LinkedIn profile URL<input style={input} type="url" name="linkedinUrl" defaultValue={profile.linkedin_url || ""} maxLength={300} placeholder="https://www.linkedin.com/in/your-name" /></label>
    {state.error ? <p role="alert" style={{ color: "#fca5a5", margin: 0 }}>{state.error}</p> : null}
    {state.success ? <p role="status" style={{ color: "#86efac", margin: 0 }}>{state.success}</p> : null}
    <button type="submit" disabled={pending} style={button}>{onboarding ? "Save and Continue" : "Save Changes"}</button>
  </form>;
}

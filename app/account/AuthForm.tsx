"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { createAccount, requestPasswordReset, signIn, updatePassword } from "./actions";
import { requiresLinkedinForEmail } from "../../lib/accountRegistration";
import styles from "./account.module.css";

type Mode = "create" | "sign-in" | "forgot-password" | "reset-password";

export const emptyRegistration = {
  firstName: "", lastName: "", company: "", title: "", email: "", linkedinUrl: "",
};
type RegistrationDraft = typeof emptyRegistration;

const fieldStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  height: "44px",
  boxSizing: "border-box",
  padding: "0 12px",
  borderRadius: "6px",
  border: "1px solid rgba(147,197,253,0.3)",
  background: "#f8fbff",
  color: "#0f172a",
  fontSize: "15px",
};

const labelStyle: React.CSSProperties = {
  display: "grid",
  gap: "7px",
  color: "#dbeafe",
  fontSize: "13px",
  fontWeight: 700,
};

export default function AuthForm({
  mode, linkError = false, next, legal, embedded = false, onModeChange, onPendingChange,
  draft = emptyRegistration, setDraft,
}: {
  mode: Mode;
  linkError?: boolean;
  next?: string;
  legal?: { kind: "approved" | "development-test"; termsVersion: string; privacyVersion: string; termsUrl: string; privacyUrl: string } | null;
  embedded?: boolean;
  onModeChange?: (mode: "create" | "sign-in" | "forgot-password") => void;
  onPendingChange?: (pending: boolean) => void;
  draft?: RegistrationDraft;
  setDraft?: React.Dispatch<React.SetStateAction<RegistrationDraft>>;
}) {
  function registrationField(name: keyof RegistrationDraft) {
    return {
      name,
      value: draft[name],
      onChange(event: React.ChangeEvent<HTMLInputElement>) {
        const value = event.currentTarget.value;
        setDraft?.(previous => ({ ...previous, [name]: value }));
      },
    };
  }
  const linkedinRequired = mode === "create" && requiresLinkedinForEmail(draft.email);
  const action = mode === "create" ? createAccount
    : mode === "sign-in" ? signIn
      : mode === "forgot-password" ? requestPasswordReset
        : updatePassword;
  const [state, formAction, pending] = useActionState(action, { error: "", success: "" });
  useEffect(() => {
    onPendingChange?.(pending);
  }, [onPendingChange, pending]);
  useEffect(() => {
    if (mode === "create" && state.success) setDraft?.(emptyRegistration);
  }, [mode, state, setDraft]);
  const title = mode === "create" ? "Create Account"
    : mode === "sign-in" ? "Sign In"
      : mode === "forgot-password" ? "Forgot Password"
        : "Reset Password";

  const registrationClosed = mode === "create" && !legal;

  return (
    <section style={{ display: "grid", gap: embedded ? "16px" : "22px" }}>
      {!embedded ? <div style={{ display: "grid", gap: "7px", borderBottom: "1px solid rgba(147,197,253,0.2)", paddingBottom: "18px" }}>
        <div style={{ color: "#7dc6ff", fontSize: "11px", fontWeight: 900, textTransform: "uppercase" }}>Account</div>
        <h1 style={{ margin: 0, color: "#f8fbff", fontSize: "28px", lineHeight: 1.2 }}>{title}</h1>
      </div> : mode === "forgot-password" ? <div>
        <h1 style={{ margin: 0, color: "#f8fbff", fontSize: "21px", lineHeight: 1.25 }}>Reset Your Password</h1>
        <p style={{ margin: "8px 0 0", color: "#a9bfd8", fontSize: 13, lineHeight: 1.5 }}>Enter your email and we&apos;ll send you a password reset link.</p>
      </div> : <h1 className={styles.srOnly}>{title}</h1>}

      {registrationClosed ? <p role="status" style={{ color: "#fcd34d", margin: 0, fontSize: 13, lineHeight: 1.5 }}>
        Registration will open when the Terms and Privacy Policy are available.
      </p> : null}

      <form action={formAction} style={{ display: "grid", gap: "18px" }}>
        {mode === "sign-in" && next ? <input type="hidden" name="next" value={next} /> : null}
        <fieldset className={styles.fields} disabled={registrationClosed || pending}>
        {mode === "create" ? <>
          <div className={styles.nameGrid}>
            <label style={labelStyle}>First name<input style={fieldStyle} {...registrationField("firstName")} autoComplete="given-name" required maxLength={120} /></label>
            <label style={labelStyle}>Last name<input style={fieldStyle} {...registrationField("lastName")} autoComplete="family-name" required maxLength={120} /></label>
          </div>
          <label style={labelStyle}>Company or organization<input style={fieldStyle} {...registrationField("company")} autoComplete="organization" required maxLength={120} /></label>
          <label style={labelStyle}>Professional title<input style={fieldStyle} {...registrationField("title")} autoComplete="organization-title" required maxLength={120} /></label>
        </> : null}
        {mode !== "reset-password" ? (
          <label style={labelStyle}>
            Email
            <input style={fieldStyle} type="email" {...(mode === "create" ? registrationField("email") : { name: "email" })} autoComplete="email" required maxLength={254} />
          </label>
        ) : null}
        {mode === "create" ? <>
          <p style={{ margin: 0, color: "#a9bfd8", fontSize: 12 }}>A professional email is encouraged. Personal email addresses are welcome with a professional LinkedIn profile.</p>
          <label style={labelStyle}>LinkedIn profile URL <span style={{ fontWeight: 400 }}>{linkedinRequired ? "(required for this email)" : "(optional for professional email)"}</span>
            <input style={fieldStyle} type="url" {...registrationField("linkedinUrl")} placeholder="https://www.linkedin.com/in/your-name" maxLength={300} required={linkedinRequired} />
          </label>
        </> : null}
        {mode !== "forgot-password" ? (
          <label style={labelStyle}>
            {mode === "reset-password" ? "New password" : "Password"}
            <input
              style={fieldStyle}
              type="password"
              name="password"
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              required
              minLength={mode === "sign-in" ? undefined : 8}
            />
          </label>
        ) : null}
        {embedded && mode === "sign-in" ? <button type="button" className={styles.textAction} onClick={() => onModeChange?.("forgot-password")}>Forgot Password?</button> : null}
        {mode === "reset-password" ? (
          <label style={labelStyle}>
            Confirm new password
            <input style={fieldStyle} type="password" name="confirmPassword" autoComplete="new-password" required minLength={8} />
          </label>
        ) : null}
        {mode === "create" && legal ? <div style={{ display: "grid", gap: 10, color: "#dbeafe", fontSize: 13 }}>
          {legal.kind === "development-test" ? <p role="note" style={{ margin: 0, color: "#fcd34d" }}>Development test only. These are unapproved drafts; your acknowledgment is not binding acceptance of final legal documents.</p> : null}
          <label><input type="checkbox" name="acceptTerms" autoComplete="off" required /> {legal.kind === "development-test" ? "I have reviewed the draft " : "I have read and agree to the "}<a href={legal.termsUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#91c8ff" }}>Terms and Conditions</a>{legal.kind === "development-test" ? " for Development testing." : "."}</label>
          <label><input type="checkbox" name="acknowledgePrivacy" autoComplete="off" required /> I acknowledge that I have read the {legal.kind === "development-test" ? "draft " : ""}<a href={legal.privacyUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#91c8ff" }}>Privacy Policy</a>{legal.kind === "development-test" ? " for Development testing." : "."}</label>
        </div> : null}
        {registrationClosed ? <div style={{ display: "grid", gap: 10, color: "#dbeafe", fontSize: 13 }}>
          <label><input type="checkbox" /> Terms and Conditions acceptance</label>
          <label><input type="checkbox" /> Privacy Policy acknowledgment</label>
        </div> : null}
        </fieldset>

        {linkError ? <p role="alert" style={{ margin: 0, color: "#fca5a5", fontSize: "13px" }}>That link is invalid or has expired. Request a new one.</p> : null}
        {state.error ? <p role="alert" style={{ margin: 0, color: "#fca5a5", fontSize: "13px" }}>{state.error}</p> : null}
        {state.success ? <p role="status" style={{ margin: 0, color: "#86efac", fontSize: "13px", lineHeight: 1.5 }}>{state.success}</p> : null}

        <button
          type="submit"
          disabled={pending || registrationClosed}
          style={{
            height: "44px",
            borderRadius: "6px",
            border: "1px solid rgba(147,197,253,0.45)",
            background: "#2868d9",
            color: "#fff",
            fontSize: "14px",
            fontWeight: 800,
            cursor: registrationClosed ? "not-allowed" : pending ? "wait" : "pointer",
            opacity: pending || registrationClosed ? 0.7 : 1,
          }}
        >
          {pending ? "Please wait..." : mode === "create" ? "Create Account"
            : mode === "sign-in" ? "Log In"
              : mode === "forgot-password" ? "Send Reset Link" : "Update Password"}
        </button>
      </form>

      {embedded ? <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", fontSize: "13px" }}>
        {mode === "forgot-password" ? <button type="button" disabled={pending} className={styles.textAction} onClick={() => onModeChange?.("sign-in")}>Back to Log In</button> : null}
        {registrationClosed ? <Link href="/#request-access" style={{ color: "#91c8ff" }}>Request Beta Access</Link> : null}
      </div> : <nav aria-label="Account options" style={{ display: "flex", flexWrap: "wrap", gap: "14px", fontSize: "13px" }}>
        {registrationClosed ? <Link href="/#request-access" style={{ color: "#91c8ff" }}>Request Beta Access</Link> : null}
        {mode !== "sign-in" ? <Link href="/account/sign-in" style={{ color: "#91c8ff" }}>Sign In</Link> : null}
        {mode !== "create" ? <Link href="/account/create" style={{ color: "#91c8ff" }}>Create Account</Link> : null}
        {mode !== "forgot-password" ? <Link href="/account/forgot-password" style={{ color: "#91c8ff" }}>Forgot Password?</Link> : null}
      </nav>}
    </section>
  );
}

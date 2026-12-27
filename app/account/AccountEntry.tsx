"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import logo from "../../public/landing-database-logo-white.png";
import discoveryPreview from "../../public/account-discovery-database.jpg";
import AuthForm, { emptyRegistration } from "./AuthForm";
import styles from "./account.module.css";

type EntryMode = "create" | "sign-in" | "forgot-password";
type LegalDocuments = { kind: "approved" | "development-test"; termsVersion: string; privacyVersion: string; termsUrl: string; privacyUrl: string } | null;

export default function AccountEntry({ initialMode, legal, linkError = false, next }: {
  initialMode: EntryMode;
  legal?: LegalDocuments;
  linkError?: boolean;
  next?: string;
}) {
  const [mode, setMode] = useState<EntryMode>(initialMode);
  // Only professional details outlive the keyed form, never passwords or consent.
  const [draft, setDraft] = useState(emptyRegistration);
  const [submitting, setSubmitting] = useState(false);

  return (
    <div className={`${styles.registration} ccc-unified-account-entry`}>
      <div className={styles.story}>
        <div className={styles.intro}>
          <Link href="/" aria-label="Capital Conference Database home" className={styles.brandLink}>
            <Image className={styles.brand} src={logo} alt="Capital Conference Database" priority unoptimized />
          </Link>
          <p className={styles.eyebrow}>CAPITAL MARKETS CONFERENCE INTELLIGENCE</p>
          <h2>Every capital markets conference in one place</h2>
          <p className={styles.primaryDescription}>Capital Conference Database is a centralized conference intelligence and planning platform built for capital markets professionals.</p>
        </div>
        <div className={styles.extendedCopy}>
          <p>Discover conferences across investment banking, investor relations, public and private markets, institutional investing and industry sectors. Understand where market activity is concentrating, identify relevant opportunities, prioritize conference coverage and integrate events directly into your existing calendar workflow.</p>
          <p className={styles.closingStatement}>Built to turn fragmented conference information into actionable market intelligence.</p>
        </div>
        <figure className={styles.preview}>
          <Image src={discoveryPreview} alt="CCC Discovery Database View showing filters, conference intelligence, approved event cards, Calendar Sync and Control Panel" unoptimized />
          <figcaption>Explore the capital markets conference landscape through CCC&apos;s Discovery platform.</figcaption>
        </figure>
      </div>
      <div className={styles.formArea}>
        <div className={styles.modeSwitch} role="tablist" aria-label="Account access">
          <button type="button" role="tab" disabled={submitting} aria-selected={mode === "create"} className={mode === "create" ? styles.modeActive : undefined} onClick={() => setMode("create")}>Create Account</button>
          <button type="button" role="tab" disabled={submitting} aria-selected={mode !== "create"} className={mode !== "create" ? styles.modeActive : undefined} onClick={() => setMode("sign-in")}>Log In</button>
        </div>
        <div role="tabpanel" className={styles.modePanel}>
          <AuthForm
            key={mode} mode={mode} legal={legal} linkError={mode === "sign-in" && linkError}
            next={next} embedded onModeChange={setMode} onPendingChange={setSubmitting}
            draft={draft} setDraft={setDraft}
          />
        </div>
      </div>
    </div>
  );
}

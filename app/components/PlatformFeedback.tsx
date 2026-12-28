"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { feedbackCategories, feedbackCategoryLabels, type FeedbackCategory, type FeedbackSection } from "../../lib/platformFeedback";
import styles from "./PlatformFeedback.module.css";

export default function PlatformFeedback({ section }: { section: FeedbackSection }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("general_feedback");
  const [message, setMessage] = useState("");
  const [mayContact, setMayContact] = useState(false);
  const [status, setStatus] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const close = () => {
    if (status === "sending") return;
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => messageRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key !== "Tab") return;
      const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), select:not([disabled]), input:not([disabled])'
      ) || [])];
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, status]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError("");
    requestId.current ||= crypto.randomUUID();
    const eventId = section === "account" ? null : new URLSearchParams(window.location.search).get("eventId");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, message, mayContact, section, eventId, requestId: requestId.current }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(typeof body.error === "string" ? body.error : "Feedback could not be submitted. Please try again.");
        setStatus("editing");
        return;
      }
      setStatus("sent");
      setMessage("");
      setMayContact(false);
      requestId.current = null;
    } catch {
      setError("Feedback could not be submitted. Please try again.");
      setStatus("editing");
    }
  };

  const openDialog = () => {
    setStatus("editing");
    setError("");
    setOpen(true);
  };

  return (
    <>
      <button ref={triggerRef} type="button" className={styles.trigger} onClick={openDialog}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3a8.5 8.5 0 0 1 8.5 8.5Z" />
          <path d="M8.5 11.5h8M8.5 14.5h5" />
        </svg>
        Feedback
      </button>
      {open && typeof document !== "undefined" ? createPortal(
        <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="platform-feedback-heading">
            <button type="button" className={styles.close} onClick={close} aria-label="Close feedback" disabled={status === "sending"}>×</button>
            {status === "sent" ? (
              <div className={styles.confirmation}>
                <h2 id="platform-feedback-heading">Thank you</h2>
                <p>Thank you for your feedback. Your input helps us improve Capital Conference Database.</p>
                <button type="button" className={styles.submit} onClick={close}>Return to workspace</button>
              </div>
            ) : (
              <form onSubmit={submit}>
                <h2 id="platform-feedback-heading">Platform Feedback</h2>
                <p className={styles.intro}>Help us improve Capital Conference Database.</p>
                <label className={styles.label} htmlFor="platform-feedback-category">Category</label>
                <select id="platform-feedback-category" className={styles.field} value={category} onChange={(event) => { setCategory(event.target.value as FeedbackCategory); requestId.current = null; }} disabled={status === "sending"}>
                  {feedbackCategories.map((value) => <option key={value} value={value}>{feedbackCategoryLabels[value]}</option>)}
                </select>
                <label className={styles.label} htmlFor="platform-feedback-message">Your feedback</label>
                <textarea ref={messageRef} id="platform-feedback-message" className={styles.textarea} value={message} onChange={(event) => { setMessage(event.target.value); requestId.current = null; }} minLength={10} maxLength={4000} required disabled={status === "sending"} placeholder="Tell us what is working, what isn't, or what would make CCC more useful to you." />
                <label className={styles.contact}>
                  <input type="checkbox" checked={mayContact} onChange={(event) => { setMayContact(event.target.checked); requestId.current = null; }} disabled={status === "sending"} />
                  You may contact me to discuss this feedback.
                </label>
                {error ? <p className={styles.error} role="alert">{error}</p> : null}
                <div className={styles.actions}>
                  <button type="button" className={styles.cancel} onClick={close} disabled={status === "sending"}>Cancel</button>
                  <button type="submit" className={styles.submit} disabled={status === "sending" || message.trim().length < 10}>
                    {status === "sending" ? "Submitting..." : "Submit Feedback"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>, document.body) : null}
    </>
  );
}

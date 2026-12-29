"use client";

import { useContext, useEffect, useRef, useState } from "react";
import {
  feedbackCategories, feedbackCategoryLabels, feedbackDates, feedbackEventId,
  type FeedbackCategory, type FeedbackConference, type FeedbackSection,
} from "../../lib/platformFeedback";
import { FeedbackSelection } from "./FeedbackSelection";
import styles from "./PlatformFeedback.module.css";

const prompts: Record<FeedbackCategory, string> = {
  general_feedback: "Tell us what is working, what isn't, or what would make CCC more useful to you.",
  technical_issue: "Describe what you tried, what happened and what you expected.",
  feature_suggestion: "What would you like CCC to do, and how would it help you?",
  incorrect_conference_information: "Tell us which conference details need to be corrected.",
  missing_conference: "Include the conference name, organizer and official event URL, if available.",
};

export default function PlatformFeedback({ section }: { section: FeedbackSection }) {
  const selection = useContext(FeedbackSelection);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("general_feedback");
  const [message, setMessage] = useState("");
  const [mayContact, setMayContact] = useState(false);
  const [status, setStatus] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState("");
  const [context, setContext] = useState<{ ids: readonly string[]; direct: string | null }>({ ids: [], direct: null });
  const [removed, setRemoved] = useState<string | null>(null);
  const [conference, setConference] = useState<FeedbackConference>();
  const [unavailable, setUnavailable] = useState(false);
  const requestId = useRef<string | null>(null);
  const sending = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const sendingNow = status === "sending";
  const candidate = feedbackEventId(section, category, context.ids, context.direct);
  const eventId = candidate === removed ? null : candidate;
  const attached = eventId && conference?.id === eventId ? conference : null;
  const tooShort = message.trim().length < 10;

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current!;
    dialog.showModal();
    categoryRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [open]);

  useEffect(() => {
    if (status === "sent") doneRef.current?.focus();
  }, [status]);

  useEffect(() => {
    if (!open || status === "sent" || !eventId || attached) return;
    // Direct links and selections outside the loaded page may not have local details.
    const controller = new AbortController();
    fetch("/api/events?scheduleDetails=1&eventId=" + encodeURIComponent(eventId), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const { events } = await response.json();
        const match = events.find((event: FeedbackConference) => event.id === eventId);
        if (!match?.title) throw Error();
        if (!controller.signal.aborted) setConference(match);
      })
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [open, status, eventId, attached]);

  const close = () => {
    if (sending.current) return;
    dialogRef.current?.close();
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const openDialog = () => {
    const ids = selection?.current?.ids ?? [];
    const links = new URLSearchParams(window.location.search).getAll("eventId");
    const direct = links.length === 1 ? links[0] : null;
    const next = feedbackEventId(section, category, ids, direct);
    if (next !== candidate) {
      requestId.current = null;
      setRemoved(null);
    }
    setContext({ ids, direct });
    setConference(next ? selection?.current?.find(next) : undefined);
    setUnavailable(false);
    setStatus("editing");
    setError("");
    setOpen(true);
  };

  const changeCategory = (value: FeedbackCategory) => {
    const id = feedbackEventId(section, value, context.ids, context.direct);
    setConference(id ? selection?.current?.find(id) : undefined);
    setUnavailable(false);
    setCategory(value);
    setError("");
    requestId.current = null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current || tooShort || (eventId && !attached)) return;
    sending.current = true;
    setStatus("sending");
    setError("");
    try {
      requestId.current ||= crypto.randomUUID();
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
      setRemoved(null);
      setCategory("general_feedback");
      setMessage("");
      setMayContact(false);
      requestId.current = null;
    } catch {
      setError("Feedback could not be submitted. Please try again.");
      setStatus("editing");

    } finally {
      sending.current = false;
    }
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
      {open && (
        <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="platform-feedback-heading"
          onCancel={event => { event.preventDefault(); close(); }}
          onClick={event => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
              event.clientY < rect.top || event.clientY > rect.bottom) close();
          }}>
          <button type="button" className={styles.close} onClick={close} aria-label="Close feedback" disabled={sendingNow}>×</button>
          {status === "sent" ? (
            <div className={styles.confirmation}>
              <h2 id="platform-feedback-heading">Feedback received</h2>
              <p>Thank you for helping us improve Capital Conference Database.</p>
              <p>Your feedback has been submitted successfully.</p>
              <div className={styles.actions}>
                <button ref={doneRef} type="button" className={styles.submit} onClick={close}>Done</button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} aria-busy={sendingNow}>
              <h2 id="platform-feedback-heading">Platform Feedback</h2>
              <p className={styles.intro}>Help us improve Capital Conference Database. Share suggestions, report issues or submit conference information corrections.</p>
              <label className={styles.label} htmlFor="platform-feedback-category">Category</label>
              <select ref={categoryRef} id="platform-feedback-category" className={styles.field} value={category}
                onChange={event => changeCategory(event.target.value as FeedbackCategory)} disabled={sendingNow}>
                {feedbackCategories.map(value => <option key={value} value={value}>{feedbackCategoryLabels[value]}</option>)}
              </select>
              <div aria-live="polite">
                {eventId ? (
                  <div className={styles.context}>
                    <div>
                      {attached ? <>
                        <strong>{attached.title}</strong>
                        <span>{[feedbackDates(attached), attached.organizer].filter(Boolean).join(" · ")}</span>
                      </> : unavailable ? "Conference unavailable. Remove it to continue." : "Loading conference…"}
                    </div>
                    <button type="button" disabled={sendingNow} onClick={() => {
                      setRemoved(eventId);
                      requestId.current = null;
                      setError("");
                      categoryRef.current?.focus({ preventScroll: true });
                    }}>Remove</button>
                  </div>
                ) : category === "incorrect_conference_information" ? (
                  <p className={styles.hint}>{context.ids.length > 1 ? "Multiple conferences selected. " : ""}No conference attached. Include its name in your message.</p>
                ) : category === "missing_conference" ? <p className={styles.hint}>Please include the conference name and official event URL, if available.</p> : null}
              </div>
              <label className={styles.label} htmlFor="platform-feedback-message">Message</label>
              <textarea id="platform-feedback-message" className={styles.textarea} value={message}
                onChange={event => { setMessage(event.target.value); requestId.current = null; setError(""); }}
                minLength={10} maxLength={4000} required disabled={sendingNow} placeholder={prompts[category]}
                aria-describedby="feedback-length" aria-invalid={!!message && tooShort} />
              <div className={styles.length} id="feedback-length">
                <span aria-live="polite" className={message && tooShort ? styles.warning : undefined}>
                  {message && tooShort ? "Enter at least 10 characters." : "10 characters minimum"}
                </span>
                <span>{message.length} / 4,000</span>
              </div>
              <label className={styles.contact}>
                <input type="checkbox" checked={mayContact} onChange={event => { setMayContact(event.target.checked); requestId.current = null; }} disabled={sendingNow} />
                You may contact me to discuss this feedback.
              </label>
              {error && <p className={styles.error} role="alert">{error}</p>}
              <div className={styles.actions}>
                <button type="button" className={styles.cancel} onClick={close} disabled={sendingNow}>Cancel</button>
                <button type="submit" className={styles.submit} disabled={sendingNow || tooShort || (!!eventId && !attached)}>
                  {sendingNow ? "Submitting..." : "Submit Feedback"}
                </button>
              </div>
            </form>
          )}
        </dialog>
      )}
    </>
  );
}

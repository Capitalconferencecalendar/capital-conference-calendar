import styles from "./SchedulePlanningMark.module.css";

type PlanningIcon = "person" | "people" | "award" | "presentation" | "handshake";
type PlanningTone = "cyan" | "blue" | "amber" | "purple" | "teal";

export function PlanningGlyph({ icon, abbreviation }: { icon?: PlanningIcon; abbreviation?: string }) {
  if (abbreviation) return <span className={styles.abbreviation} aria-hidden="true">{abbreviation}</span>;
  const paths = {
    person: <><circle cx="12" cy="8" r="3" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    people: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5" /></>,
    award: <><circle cx="12" cy="8" r="5" /><path d="m8.7 12-1.2 9 4.5-2.5 4.5 2.5-1.2-9" /></>,
    presentation: <><path d="M3 4h18v12H3zM8 20l4-4 4 4M8 9h8M8 12h5" /></>,
    handshake: <><path d="m2 12 4-4 4 2 3-2 3 2 2-1 4 4-4 4-2-1-3 2-3-2-2 1z" /><path d="m8 12 4 3m0-3 4 3" /></>,
  } satisfies Record<PlanningIcon, React.ReactNode>;
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[icon || "person"]}</svg>;
}

export function PlanningMark({ label, tone, icon, abbreviation }: { label: string; tone: PlanningTone; icon?: PlanningIcon; abbreviation?: string }) {
  return <span className={`${styles.mark} ${styles[tone]}`} role="img" aria-label={label} title={label} tabIndex={0} data-label={label}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.currentTarget.closest("button")?.click();
      }
    }}><PlanningGlyph icon={icon} abbreviation={abbreviation} /></span>;
}

export function planningTone(tone: PlanningTone) { return styles[tone]; }

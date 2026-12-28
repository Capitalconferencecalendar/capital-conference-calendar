import styles from "./AccountMonogram.module.css";

export default function AccountMonogram({ initials, size = "desktop" }: {
  initials: string | null;
  size?: "desktop" | "mobile" | "identity";
}) {
  return (
    <span aria-hidden="true" className={`${styles.rim} ${styles[size]}`}>
      {initials === null ? null : <span className={styles.face}>{initials}</span>}
    </span>
  );
}

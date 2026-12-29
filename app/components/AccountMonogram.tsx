import { useId } from "react";
import styles from "./AccountMonogram.module.css";

export default function AccountMonogram({ initials, size = "desktop" }: {
  initials: string | null;
  size?: "desktop" | "mobile" | "identity";
}) {
  const id = useId();
  const compact = size !== "identity";
  // Constrain wide pairs and initials that expand when uppercased (e.g. ß).
  const wide = initials?.match(/[MW]/g)?.length ?? 0;
  const fitWidth = wide === 2 || Array.from(initials ?? "").length > 2;
  const scale = wide === 1 && !fitWidth ? 0.82 : 1;

  return (
    <span aria-hidden="true" className={`${styles.rim} ${styles[size]}`}>
      {initials !== null && (
        <svg viewBox="0 0 100 100" width="100%" height="100%" focusable="false">
          <defs>
            <linearGradient id={`${id}-rim`} x1="20%" y1="10%" x2="80%" y2="90%">
              <stop stopColor="#fcfdfe" />
              <stop offset=".46" stopColor="#c0cdd6" />
              <stop offset="1" stopColor="#778996" />
            </linearGradient>
            <linearGradient id={`${id}-face`} x1="22%" y1="8%" x2="78%" y2="92%">
              <stop stopColor="#c3ced7" />
              <stop offset=".46" stopColor="#aabac6" />
              <stop offset="1" stopColor="#8598a7" />
            </linearGradient>
            <linearGradient id={`${id}-lip`} x1="20%" y1="10%" x2="80%" y2="90%">
              <stop stopColor="#506372" />
              <stop offset=".5" stopColor="#899ba8" />
              <stop offset="1" stopColor="#eef4f8" />
            </linearGradient>
            <linearGradient id={`${id}-silver`} x1="35%" y1="15%" x2="65%" y2="84%">
              <stop stopColor="#ffffff" />
              <stop offset=".52" stopColor="#d4dee5" />
              <stop offset="1" stopColor="#b1c1cc" />
            </linearGradient>
            <text id={`${id}-letters`} textAnchor="middle" y="15" fontSize={compact ? 44 : 42}
              textLength={fitWidth ? 68 : undefined} lengthAdjust="spacingAndGlyphs">
              {initials}
            </text>
          </defs>
          <circle cx="50" cy="50" r="49" fill={`url(#${id}-rim)`} className={styles.edge} />
          <circle cx="50" cy="50" r="43.5" fill={`url(#${id}-face)`}
            stroke={`url(#${id}-lip)`} strokeWidth={compact ? 2.4 : 1.6} />
          <g transform={`translate(50 50) scale(${scale} 1)`} strokeLinejoin="round">
            <use href={`#${id}-letters`} x={compact ? 2.4 : 1.6} y={compact ? 3 : 2.1}
              fill="#455664" stroke="#455664" strokeWidth={compact ? 1.9 : 1.2} opacity=".9" />
            <use href={`#${id}-letters`} fill="#697d8c" stroke="#697d8c" strokeWidth={compact ? 2.6 : 1.7} />
            <use href={`#${id}-letters`} x="-.6" y="-.9" fill="#ffffff" stroke="#ffffff" strokeWidth=".65" />
            <use href={`#${id}-letters`} fill={`url(#${id}-silver)`} />
          </g>
        </svg>
      )}
    </span>
  );
}

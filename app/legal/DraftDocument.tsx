import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import AppShell from "../components/AppShell";
import type { PublicTickerEvent } from "../../lib/publicTickerEvents";
import styles from "./LegalDraft.module.css";

type Kind = "terms" | "privacy";

function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|https:\/\/\S+)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("https://")) return <a key={index} href={part} rel="noreferrer">{part}</a>;
    return part;
  });
}

function renderMarkdown(source: string, kind: Kind) {
  const lines = source.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let index = 0;
  let inAccuracySection = false;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    const heading = /^(#{1,4}) (.+)$/.exec(line);
    if (heading) {
      if (inAccuracySection) {
        nodes.push(<p key={`disclaimer-${index}`}>See also the existing <Link href="/legal">conference information disclaimer</Link>.</p>);
        inAccuracySection = false;
      }
      if (kind === "terms" && heading[2] === "9. Conference Information and Accuracy") inAccuracySection = true;
      const level = heading[1].length;
      const content = inline(heading[2]);
      nodes.push(level < 4 ? <h2 key={index}>{content}</h2> : <h3 key={index}>{content}</h3>);
      index++; continue;
    }
    const ordered = /^\d+\. /.test(line);
    const unordered = /^- /.test(line);
    if (ordered || unordered) {
      const start = index;
      const items: React.ReactNode[] = [];
      while (index < lines.length && (ordered ? /^\d+\. /.test(lines[index]) : /^- /.test(lines[index]))) {
        items.push(<li key={index}>{inline(lines[index].replace(ordered ? /^\d+\. / : /^- /, ""))}</li>);
        index++;
        while (index < lines.length && lines[index].trim() && !/^(#{1,4} |\d+\. |- )/.test(lines[index])) {
          items.push(<li key={index}>{inline(lines[index].trim())}</li>);
          index++;
        }
        if (ordered && !lines[index]?.trim() && /^\d+\. /.test(lines[index + 1] || "")) index++;
      }
      nodes.push(ordered ? <ol key={start}>{items}</ol> : <ul key={start}>{items}</ul>);
      continue;
    }
    const start = index;
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^(#{1,4} |\d+\. |- )/.test(lines[index])) {
      paragraph.push(lines[index++]);
    }
    nodes.push(<p key={start}>{paragraph.map((part, partIndex) => <span key={partIndex}>{partIndex > 0 ? (paragraph[partIndex - 1].endsWith("  ") ? <br /> : " ") : null}{inline(part.trim())}</span>)}</p>);
  }
  return nodes;
}

export default function DraftDocument({ kind, tickerEvents }: { kind: Kind; tickerEvents: PublicTickerEvent[] }) {
  const title = kind === "terms" ? "Terms and Conditions" : "Privacy Policy";
  const source = readFileSync(path.join(process.cwd(), "legal", "drafts", `${kind}-v1.0.md`), "utf8");
  const body = source.replace(/^# CAPITAL CONFERENCE DATABASE\s+## (Terms and Conditions|Privacy Policy)\s+/u, "");
  return <AppShell active="legal" simpleAuthHeader tickerEvents={tickerEvents}>
    <main className={styles.page}>
      <Link href="/" className={styles.brand}>Capital Conference Database</Link>
      <div className={styles.intro}>
        <h1>{title}</h1>
        <div>Capdavate, Inc. · Proposed Version 1.0</div>
        <div className={styles.notice}>Draft for legal review. Effective date to be established upon approval. Not yet approved for registration acceptance.</div>
      </div>
      <article className={styles.document}>{renderMarkdown(body, kind)}</article>
    </main>
  </AppShell>;
}

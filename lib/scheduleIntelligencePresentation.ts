import type { DiscoveryEvent } from "./discoveryDataset";

type IntelligenceFields = Pick<DiscoveryEvent,
  "conferenceType" | "investmentFocus" | "industry" | "eventFeatures" | "targetAudience" | "companyParticipants" | "accessModel"
>;

function values(field: string | undefined) {
  return (field || "").split(",").map((value) => value.trim())
    .filter((value) => value && !/^(unknown|not specified|n\/a|none|tbd|pending)$/i.test(value));
}

export function scheduleIntelligenceGroups(event: IntelligenceFields) {
  const seen = new Set<string>();
  const distinct = (candidates: string[], limit: number) => {
    const result: string[] = [];
    for (const value of candidates) {
      const key = value.toLocaleLowerCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(value);
      if (result.length === limit) break;
    }
    return result;
  };

  const character = distinct([
    ...values(event.conferenceType),
    ...values(event.investmentFocus).filter((value) => /^(public|private) markets$/i.test(value)),
    ...values(event.industry).filter((value) => /^multi-sector\s*\/\s*generalist$/i.test(value)),
  ], 3);
  const signals = distinct(values(event.eventFeatures), 4);
  const audienceAccess = distinct([
    ...values(event.targetAudience),
    ...values(event.companyParticipants),
    ...values(event.accessModel),
  ], 4);

  return { character, signals, audienceAccess };
}

export function scheduleIntelligenceDetails(event: IntelligenceFields & Pick<DiscoveryEvent, "cccInsight">) {
  const seen = new Set<string>();
  const unique = (field: string | undefined) => values(field).filter((value) => {
    const key = value.toLocaleLowerCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const character = [
    { label: "Conference Type", values: unique(event.conferenceType) },
    { label: "Industry", values: unique(event.industry) },
    { label: "Investment Focus", values: unique(event.investmentFocus) },
  ].filter((field) => field.values.length);
  const signals = unique(event.eventFeatures);
  const audience = [
    { label: "Target Audience", values: unique(event.targetAudience) },
    { label: "Company Participants", values: unique(event.companyParticipants) },
  ].filter((field) => field.values.length);
  const access = unique(event.accessModel);

  const sourceInsight = event.cccInsight?.trim();
  const genericInsight = !sourceInsight || /^Available event context points to\b/i.test(sourceInsight);
  const format = values(event.conferenceType)[0];
  const focus = values(event.investmentFocus)[0];
  const industry = values(event.industry)[0];
  const features = values(event.eventFeatures).slice(0, 4);
  const participants = values(event.companyParticipants).slice(0, 2);
  const summary: string[] = [];
  if (format || industry || focus) {
    let classification = format ? `This conference is classified as ${format}` : industry ? `This conference has ${industry} industry coverage` : `This conference has an investment focus of ${focus}`;
    if (format && industry) classification += `, with ${industry} industry coverage`;
    if (focus && (format || industry)) classification += `${industry ? " and" : ", with"} an investment focus of ${focus}`;
    summary.push(`${classification}.`);
  }
  if (features.length || participants.length) {
    const evidence = [features.length && `Recorded features include ${features.join(", ")}`, participants.length && `company participant classifications include ${participants.join(", ")}`].filter(Boolean);
    summary.push(`${evidence.join("; ")}.`);
  }
  return { character, signals, audience, access, insight: genericInsight ? summary.join(" ") || null : sourceInsight };
}

type TimelineEvent = Pick<DiscoveryEvent, "id" | "title" | "startDate" | "endDate" | "city" | "state" | "country">;

function utcDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

export function scheduleOverlapTimeline(current: TimelineEvent, overlaps: TimelineEvent[]) {
  const day = 86400000;
  const rows = [current, ...overlaps].flatMap((event) => {
    const start = utcDay(event.startDate);
    if (start === null) return [];
    const parsedEnd = utcDay(event.endDate);
    return [{ event, start, end: parsedEnd !== null && parsedEnd >= start ? parsedEnd : start }];
  });
  if (!rows.length) return null;
  const first = Math.min(...rows.map((row) => row.start));
  const last = Math.max(...rows.map((row) => row.end));
  const count = Math.round((last - first) / day) + 1;
  return {
    days: count <= 31 ? Array.from({ length: count }, (_, index) => new Date(first + index * day).toISOString().slice(0, 10)) : [],
    rows: rows.map((row) => ({ ...row, offset: Math.round((row.start - first) / day), span: Math.round((row.end - row.start) / day) + 1 })),
  };
}

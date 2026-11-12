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

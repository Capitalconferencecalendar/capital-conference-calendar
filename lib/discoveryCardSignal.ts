import type { DiscoveryEvent } from "./discoveryDataset";

function splitCsv(value: string) { return value.split(",").map((item) => item.trim()).filter(Boolean); }

export function describeDiscoveryCardSignal(e: DiscoveryEvent, context: { isHot: boolean; isCluster: boolean; sameCityWeekCount: number; sameThemeWeekCount: number }) {
  const { isHot, isCluster, sameCityWeekCount, sameThemeWeekCount } = context;
  const themeTags = splitCsv(e.industry || "");
            const marketSignal = (() => {
              const conferenceTypes = splitCsv(e.conferenceType || "").map((value) => value.toLowerCase());
              const industries = splitCsv(e.industry || "").map((value) => value.toLowerCase());
              const investmentFocuses = splitCsv(e.investmentFocus || "").map((value) => value.toLowerCase());
              const targetAudiences = splitCsv(e.targetAudience || "").map((value) => value.toLowerCase());
              const companyParticipants = splitCsv(e.companyParticipants || "").map((value) => value.toLowerCase());
              const eventFeatures = splitCsv(e.eventFeatures || "").map((value) => value.toLowerCase());
              const accessModels = splitCsv(e.accessModel || "").map((value) => value.toLowerCase());
              const marketCaps = splitCsv(e.marketCap || "").map((value) => value.toLowerCase());
              const eventFormats = splitCsv(e.format || "").map((value) => value.toLowerCase());

              const hasConferenceType = (...labels: string[]) => conferenceTypes.some((value) => labels.includes(value));
              const hasIndustry = (...patterns: RegExp[]) => industries.some((value) => patterns.some((pattern) => pattern.test(value)));
              const hasInvestmentFocus = (...patterns: RegExp[]) => investmentFocuses.some((value) => patterns.some((pattern) => pattern.test(value)));
              const hasTargetAudience = (...labels: string[]) => targetAudiences.some((value) => labels.includes(value));
              const hasCompanyParticipant = (...labels: string[]) => companyParticipants.some((value) => labels.includes(value));
              const hasEventFeature = (...labels: string[]) => eventFeatures.some((value) => labels.includes(value));
              const hasAccessModel = accessModels.length > 0;
              const hasMarketCap = marketCaps.length > 0;
              const hasIssuerAccessSignal =
                hasConferenceType("issuer access conference", "sell-side / corporate access") ||
                (hasEventFeature("company presentations", "1x1 meetings") && hasCompanyParticipant("public company executives", "public company ir / corporate access"));
              const hasDealSignal =
                hasConferenceType("private markets / deal-making") ||
                hasEventFeature("partnering / deal-making") ||
                (hasEventFeature("1x1 meetings") && hasCompanyParticipant("private company founders / executives", "private / portfolio company management", "project developers / sponsors"));
              const hasAllocatorSignal =
                hasConferenceType("allocator / manager forum") ||
                hasTargetAudience("institutional investors / asset managers", "family offices", "allocators / pensions / endowments");

              if (isHot && isCluster && hasIssuerAccessSignal) return "Issuer access signal inside clustered hot week";
              if (isHot && isCluster) return "Clustered activity inside a hot conference week";
              if (isHot && hasIssuerAccessSignal) return "Issuer access signal elevated this week";
              if (isHot && hasAllocatorSignal) return "Target Audience shows institutional concentration";
              if (isHot && hasIndustry(/health|biotech/)) return "Industry signal concentrated in healthcare";
              if (isCluster && hasDealSignal) return "Deal-making signal clustered by timing and location";
              if (isCluster && hasIssuerAccessSignal) return "Issuer access cluster forming in this market";
              if (isCluster && hasInvestmentFocus(/public/)) return "Investment Focus points to public-market overlap";
              if (isCluster && hasInvestmentFocus(/private/)) return "Investment Focus points to private-market overlap";
              if (isCluster) return "City and timing cluster detected";
              if (hasIssuerAccessSignal) return "Conference Type and Event Features indicate issuer access";
              if (hasDealSignal) return "Event Features indicate deal-making activity";
              if (hasAllocatorSignal) return "Target Audience indicates institutional relevance";
              if (hasIndustry(/health|biotech/)) return "Industry signal concentrated in healthcare";
              if (hasInvestmentFocus(/private/)) return "Investment Focus indicates private-market relevance";
              if (hasInvestmentFocus(/public/)) return "Investment Focus indicates public-market relevance";
              if (hasAccessModel && hasEventFeature("1x1 meetings", "company presentations")) return "Access Model and Event Features indicate structured access";
              if (hasMarketCap) return "Market Cap classification supports coverage targeting";
              if (eventFormats.some((value) => /virtual|hybrid/.test(value))) return "Event Format supports remote or hybrid access";
              if (/canada/i.test(e.country)) return "Cross-border conference lane active";
              if (/west|california|seattle|vancouver|san diego|san francisco|los angeles/i.test(`${e.region} ${e.city} ${e.state}`)) return "West Coast activity remains elevated";
              return "Conference activity remains above baseline";
            })();

            const signalTone = /cross-border|canada/i.test(`${marketSignal} ${e.country}`)
              ? "teal"
              : isCluster
                ? "cluster"
                : isHot
                  ? "hot"
	                    : /institutional|allocator|target audience/i.test(`${marketSignal} ${e.conferenceType} ${e.investmentFocus} ${e.targetAudience}`)
	                    ? "investor"
	                    : /health|biotech/i.test(e.industry || "")
	                      ? "health"
	                      : /private/i.test(e.investmentFocus || "")
                        ? "private"
                        : "default";

            const signalAccent =
              signalTone === "hot"
                ? "rgba(190,136,84,0.8)"
                : signalTone === "cluster"
                  ? "rgba(168,88,106,0.8)"
                  : signalTone === "teal"
                    ? "rgba(72,164,155,0.82)"
                    : signalTone === "health"
                      ? "rgba(86,154,118,0.8)"
                      : signalTone === "private"
                        ? "rgba(137,118,187,0.8)"
                        : signalTone === "investor"
                          ? "rgba(109,149,209,0.82)"
                          : "rgba(108,137,182,0.72)";

            const relatedLine = sameCityWeekCount > 0
              ? `${sameCityWeekCount} overlapping conferences nearby this week`
              : sameThemeWeekCount > 0
	                ? `${sameThemeWeekCount} related ${themeTags[0] || "industry"} events in the same week`
                : "Concentration signal remains elevated in this city window";
            const hasRelatedMarketView = sameCityWeekCount > 0 || sameThemeWeekCount > 0;
  return { marketSignal, signalAccent, relatedLine, hasRelatedMarketView };
}

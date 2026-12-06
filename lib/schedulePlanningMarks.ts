import type { ScheduleParticipation, ScheduleTargetAudience } from "./supabase/useEventSchedule";

export const participationMarks = [
  { key: "isSelfAttending", label: "I'm attending", icon: "person", tone: "cyan" },
  { key: "isTeamAttending", label: "Team attending", icon: "people", tone: "blue" },
  { key: "isSponsoring", label: "Sponsoring", icon: "award", tone: "amber" },
  { key: "isPresenting", label: "Presenting", icon: "presentation", tone: "purple" },
  { key: "isTakingMeetings", label: "Taking meetings", icon: "handshake", tone: "teal" },
] as const satisfies readonly { key: keyof ScheduleParticipation; label: string; icon: string; tone: string }[];

export const audienceMarks = [
  { value: "public_companies", label: "Public Companies", shortLabel: "Public Cos", abbreviation: "PU", tone: "blue" },
  { value: "private_companies", label: "Private Companies", shortLabel: "Private Cos", abbreviation: "PR", tone: "purple" },
  { value: "investors", label: "Investors", shortLabel: "Investors", abbreviation: "IN", tone: "teal" },
  { value: "service_providers", label: "Service Providers", shortLabel: "Service Providers", abbreviation: "SP", tone: "amber" },
] as const satisfies readonly { value: ScheduleTargetAudience; label: string; shortLabel: string; abbreviation: string; tone: string }[];

export function selectedParticipationMarks(entry: ScheduleParticipation | undefined) {
  return participationMarks.filter(({ key }) => Boolean(entry?.[key]));
}

export function selectedAudienceMarks(entry: ScheduleParticipation | undefined) {
  return audienceMarks.filter(({ value }) => entry?.targetAudiences.includes(value));
}

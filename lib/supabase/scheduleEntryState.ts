import type { ScheduleEntry, ScheduleParticipation } from "./useEventSchedule";

export function applyParticipation(entries: ScheduleEntry[], eventId: string, participation: ScheduleParticipation): ScheduleEntry[] {
  return entries.map((entry) => entry.eventId === eventId
    ? { ...entry, ...participation, targetAudiences: [...participation.targetAudiences] }
    : entry);
}

export function settleParticipation(entries: ScheduleEntry[], eventId: string, confirmed: ScheduleEntry | undefined, version: number, latestVersion: number): ScheduleEntry[] {
  return confirmed && version === latestVersion
    ? entries.map((entry) => entry.eventId === eventId ? confirmed : entry)
    : entries;
}

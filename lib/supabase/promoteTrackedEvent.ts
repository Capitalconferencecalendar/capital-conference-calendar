export async function promoteTrackedEvent(
  eventId: string,
  listId: string,
  addToSchedule: (eventIds: string[]) => Promise<boolean>,
  removeFromList: (listId: string, eventIds: string[]) => Promise<boolean>,
): Promise<"moved" | "added-but-tracked"> {
  if (!await addToSchedule([eventId])) throw new Error("Could not add to Schedule.");
  try {
    if (!await removeFromList(listId, [eventId])) return "added-but-tracked";
    return "moved";
  } catch {
    return "added-but-tracked";
  }
}

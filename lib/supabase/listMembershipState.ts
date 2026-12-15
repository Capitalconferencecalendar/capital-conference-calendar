type ListWithEvents = { id: string; eventIds: string[] };

export function removeListEvents<T extends ListWithEvents>(lists: T[], listId: string, eventIds: string[]): T[] {
  const removed = new Set(eventIds);
  return lists.map((list) => list.id === listId
    ? { ...list, eventIds: list.eventIds.filter((id) => !removed.has(id)) }
    : list);
}

export function restoreListEvents<T extends ListWithEvents>(lists: T[], listId: string, originalIds: string[], eventIds: string[]): T[] {
  const restoring = new Set(eventIds);
  return lists.map((list) => {
    if (list.id !== listId) return list;
    const next = [...list.eventIds];
    for (const id of originalIds) {
      if (!restoring.has(id) || next.includes(id)) continue;
      const index = originalIds.indexOf(id);
      const following = originalIds.slice(index + 1).find((candidate) => next.includes(candidate));
      if (following) next.splice(next.indexOf(following), 0, id);
      else {
        const preceding = originalIds.slice(0, index).reverse().find((candidate) => next.includes(candidate));
        next.splice(preceding ? next.indexOf(preceding) + 1 : next.length, 0, id);
      }
    }
    return { ...list, eventIds: next };
  });
}

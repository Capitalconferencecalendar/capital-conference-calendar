export function selectionMembership(selectedIds: string[], memberIds: string[]) {
  const members = new Set(memberIds);
  const selected = [...new Set(selectedIds)];
  return {
    add: selected.filter((id) => !members.has(id)),
    remove: selected.filter((id) => members.has(id)),
  };
}

export function excludeProcessedSelection(selectedIds: string[], processedIds: string[]) {
  const processed = new Set(processedIds);
  return selectedIds.filter((id) => !processed.has(id));
}

export async function processSelectedSequentially(ids: string[], mutate: (id: string) => Promise<boolean>) {
  const processed: string[] = [];
  for (const id of ids) {
    try { if (!await mutate(id)) break; }
    catch { break; }
    processed.push(id);
  }
  return processed;
}

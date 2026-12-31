"use client";

import { useState } from "react";
import type { SavedView, SavedViewFilters } from "./supabase/useSavedViews";

export function savedViewHref(view: Pick<SavedView, "source" | "id">) {
  return `/${view.source}?savedView=${encodeURIComponent(view.id)}`;
}

// Only Load Filter Set establishes provenance. Filter edits replace the loaded
// object; subsequently recreating identical criteria must not reattach the set.
export function useLoadedCalendarView(
  views: SavedView[], filters: SavedViewFilters, mode: SavedView["filterMode"],
  eligible: boolean, search = "", from = "", to = "",
) {
  const [loaded, setLoaded] = useState<SavedView | null>(null);
  const active = loaded && eligible && loaded.filters === filters && loaded.filterMode === mode &&
    loaded.searchQuery === search && loaded.fromDate === from && loaded.toDate === to &&
    views.some(view => view.id === loaded.id);
  if (loaded && !active) setLoaded(null);
  return [active ? loaded.id : undefined, setLoaded] as const;
}

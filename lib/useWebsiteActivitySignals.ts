"use client";

import { useEffect, useRef } from "react";
import { trackWebsiteActivity } from "./websiteActivityClient";
import type { FilterCategory } from "./websiteActivity";

export function useWebsiteActivitySignals({ ready, search, filterSignature, category }: {
  ready: boolean; search: string; filterSignature: string; category: FilterCategory;
}) {
  const previous = useRef<{ search: string; filterSignature: string } | null>(null);
  useEffect(() => {
    if (!ready) { previous.current = null; return; }
    const current = { search, filterSignature };
    const prior = previous.current;
    if (!prior) { previous.current = current; return; }
    const searchChanged = prior.search !== search && Boolean(search.trim());
    const filterChanged = prior.filterSignature !== filterSignature;
    if (!searchChanged && !filterChanged) return;
    const timer = window.setTimeout(() => {
      previous.current = current;
      if (searchChanged) trackWebsiteActivity("search_used");
      if (filterChanged) trackWebsiteActivity("filter_used", { category });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [ready, search, filterSignature, category]);
}

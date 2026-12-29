"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { FeedbackConference } from "../../lib/platformFeedback";

type Selection = {
  ids: readonly string[];
  find: (id: string) => FeedbackConference | undefined;
};

// Read the page's selection only when opening Feedback, without mirroring it in header state.
export const FeedbackSelection = createContext<RefObject<Selection | null> | null>(null);

export function FeedbackSelectionProvider({ children }: { children: ReactNode }) {
  const selection = useRef<Selection | null>(null);
  return <FeedbackSelection.Provider value={selection}>{children}</FeedbackSelection.Provider>;
}

export function useFeedbackSelection(ids: Selection["ids"], find: Selection["find"]) {
  const selection = useContext(FeedbackSelection);
  useLayoutEffect(() => {
    if (!selection) return;
    selection.current = { ids, find };
    return () => { selection.current = null; };
  }, [selection, ids, find]);
}

"use client";

import type { SupabaseClient, User } from "@supabase/supabase-js";

export const WORKSPACE_FOCUS_FRESHNESS_MS = 60_000;

const listeners = new Set<() => void>();
let lastFocusRefresh = Date.now();
let pendingUser: Promise<{ user: User | null; error: boolean }> | null = null;

function onFocus() {
  const now = Date.now();
  if (now - lastFocusRefresh < WORKSPACE_FOCUS_FRESHNESS_MS) return;
  lastFocusRefresh = now;
  listeners.forEach((listener) => listener());
}

export function subscribeWorkspaceFocus(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("focus", onFocus);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("focus", onFocus);
  };
}

export function resetWorkspaceFocusFreshness() {
  lastFocusRefresh = 0;
}

export function invalidateWorkspaceAuth() {
  pendingUser = null;
  lastFocusRefresh = Date.now();
}

// Share only a concurrent verification request, never a cached identity.
export function getVerifiedWorkspaceUser(supabase: SupabaseClient) {
  if (!pendingUser) {
    const request = supabase.auth.getUser().then(({ data, error }) => ({
      user: error ? null : data.user,
      error: Boolean(error),
    })).catch(() => ({ user: null, error: true }));
    pendingUser = request;
    void request.then(() => {
      if (pendingUser === request) pendingUser = null;
    });
  }
  return pendingUser;
}

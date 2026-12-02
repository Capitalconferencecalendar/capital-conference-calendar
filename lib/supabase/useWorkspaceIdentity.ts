"use client";

import { useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "./browser";
import type { WorkspaceIdentity } from "./workspacePreferences";
import { getVerifiedWorkspaceUser, invalidateWorkspaceAuth, subscribeWorkspaceFocus } from "./workspaceRefresh";

export function useWorkspaceIdentity() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [identity, setIdentity] = useState<WorkspaceIdentity | null>(null);

  useEffect(() => {
    if (!supabase) {
      setIdentity("anonymous");
      return;
    }
    let active = true;
    let version = 0;
    let verifiedUserId: string | null = null;
    const resolve = async () => {
      const current = ++version;
      const { user, error } = await getVerifiedWorkspaceUser(supabase);
      if (active && current === version) {
        verifiedUserId = !error && user ? user.id : null;
        setIdentity(verifiedUserId || "anonymous");
      }
    };
    void resolve();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        invalidateWorkspaceAuth();
        version += 1;
        verifiedUserId = null;
        setIdentity("anonymous");
      } else if (event === "SIGNED_IN" && verifiedUserId !== (session?.user.id || null)) {
        invalidateWorkspaceAuth();
        verifiedUserId = null;
        setIdentity((current) => current === session?.user.id ? current : null);
        window.setTimeout(() => { if (active) void resolve(); }, 0);
      }
    });
    const unsubscribeFocus = subscribeWorkspaceFocus(() => { void resolve(); });
    return () => {
      active = false;
      subscription.unsubscribe();
      unsubscribeFocus();
    };
  }, [supabase]);

  return identity;
}

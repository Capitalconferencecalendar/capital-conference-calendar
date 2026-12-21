"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "./browser";
import { removeListEvents, restoreListEvents } from "./listMembershipState";
import { getVerifiedWorkspaceUser, invalidateWorkspaceAuth, subscribeWorkspaceFocus } from "./workspaceRefresh";
import { trackWebsiteActivity } from "../websiteActivityClient";

export type MyList = { id: string; name: string; eventIds: string[]; createdAt: string };
type ListsStatus = "loading" | "anonymous" | "ready" | "error";

export function useMyLists() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [lists, setLists] = useState<MyList[]>([]);
  const [status, setStatus] = useState<ListsStatus>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removalBusy, setRemovalBusy] = useState(0);
  const readVersion = useRef(0);
  const owner = useRef<string | null>(null);
  const authEpoch = useRef(0);
  const listsRef = useRef<MyList[]>([]);
  const removalCount = useRef(0);
  const refreshAfterRemovals = useRef(false);
  const removalQueues = useRef(new Map<string, Promise<void>>());
  const publishLists = useCallback((next: MyList[]) => {
    listsRef.current = next;
    setLists(next);
  }, []);

  const refreshLists = useCallback(async (background = false) => {
    if (!supabase) {
      publishLists([]);
      setStatus("error");
      setError("Lists is unavailable right now.");
      return false;
    }
    if (removalCount.current) {
      refreshAfterRemovals.current = true;
      return true;
    }
    const version = ++readVersion.current;
    if (!background) setStatus("loading");
    setError("");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (version !== readVersion.current) return false;
    if (sessionError) {
      if (!background) { publishLists([]); setStatus("error"); }
      setError("Could not check your account session. Try again.");
      return false;
    }
    if (!sessionData.session) {
      owner.current = null;
      publishLists([]);
      setStatus("anonymous");
      return false;
    }
    const { user, error: userError } = await getVerifiedWorkspaceUser(supabase);
    if (version !== readVersion.current) return false;
    if (userError || !user) {
      owner.current = null;
      publishLists([]);
      setStatus("anonymous");
      return false;
    }
    const { data: listRows, error: listError } = await supabase.from("lists")
      .select("id,name,created_at").eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (version !== readVersion.current) return false;
    if (listError) {
      if (!background) { publishLists([]); setStatus("error"); }
      setError("Could not load Lists. Try again.");
      return false;
    }
    const ids = (listRows || []).map((row) => row.id);
    const { data: eventRows, error: eventsError } = ids.length
      ? await supabase.from("list_events").select("list_id,event_id").in("list_id", ids)
      : { data: [], error: null };
    if (version !== readVersion.current) return false;
    if (eventsError) {
      if (!background) { publishLists([]); setStatus("error"); }
      setError("Could not load events in Lists. Try again.");
      return false;
    }
    const eventsByList = new Map<string, string[]>();
    for (const row of eventRows || []) {
      const values = eventsByList.get(row.list_id) || [];
      values.push(row.event_id);
      eventsByList.set(row.list_id, values);
    }
    owner.current = user.id;
    publishLists((listRows || []).map((row) => ({
      id: row.id, name: row.name, createdAt: row.created_at,
      eventIds: eventsByList.get(row.id) || [],
    })));
    setStatus("ready");
    return true;
  }, [publishLists, supabase]);

  useEffect(() => {
    void refreshLists();
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const accountChanged = event === "SIGNED_IN" && owner.current !== (session?.user.id || null);
      if (accountChanged || event === "SIGNED_OUT") {
        invalidateWorkspaceAuth();
        readVersion.current += 1;
        authEpoch.current += 1;
        owner.current = null;
        publishLists([]);
        setStatus(event === "SIGNED_OUT" ? "anonymous" : "loading");
        if (accountChanged) window.setTimeout(() => { void refreshLists(); }, 0);
      }
    });
    const unsubscribeFocus = subscribeWorkspaceFocus(() => { void refreshLists(true); });
    return () => {
      subscription.unsubscribe();
      unsubscribeFocus();
    };
  }, [publishLists, refreshLists, supabase]);

  const currentUserId = useCallback(async () => {
    if (!supabase) throw new Error("Lists is unavailable right now.");
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError || !data.user) {
      const next = window.location.pathname === "/discovery" || window.location.pathname === "/market-view"
        ? `${window.location.pathname}${window.location.search}` : "/discovery";
      window.location.assign(`/account/sign-in?next=${encodeURIComponent(next)}`);
      return null;
    }
    return data.user.id;
  }, [supabase]);

  const createList = useCallback(async (name: string, eventIds: string[] = []) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return null;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 120) throw new Error("Enter a list name of 1 to 120 characters.");
    setBusy(true);
    try {
      const { data, error: createError } = await supabase.from("lists")
        .insert({ user_id: userId, name: trimmed }).select("id").single();
      if (createError || !data) throw new Error("Could not create the list. Try again.");
      const uniqueIds = [...new Set(eventIds.filter(Boolean))];
      if (uniqueIds.length) {
        const { error: addError } = await supabase.from("list_events")
          .insert(uniqueIds.map((eventId) => ({ list_id: data.id, event_id: eventId })));
        if (addError) {
          await supabase.from("lists").delete().eq("id", data.id).eq("user_id", userId);
          throw new Error("Could not save the selected events. Try again.");
        }
      }
      trackWebsiteActivity("list_create", { listId: data.id });
      uniqueIds.forEach((eventId) => trackWebsiteActivity("list_membership_add", { listId: data.id, eventId }));
      if (!await refreshLists()) throw new Error("List saved, but could not refresh Lists. Try again.");
      return data.id as string;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshLists, supabase]);

  const renameList = useCallback(async (listId: string, name: string) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 120) throw new Error("Enter a list name of 1 to 120 characters.");
    setBusy(true);
    try {
      const { data, error: writeError } = await supabase.from("lists")
        .update({ name: trimmed }).eq("id", listId).eq("user_id", userId).select("id").maybeSingle();
      if (writeError || !data) throw new Error("Could not rename the list. Try again.");
      if (!await refreshLists()) throw new Error("List renamed, but could not refresh Lists. Try again.");
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshLists, supabase]);

  const deleteList = useCallback(async (listId: string) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    setBusy(true);
    try {
      const first = await supabase.rpc("delete_list_with_calendar_feeds", {
        p_list_id: listId, p_revoke_active: false,
      });
      let deleted = first.data === true;
      if (first.error?.code === "P0001") {
        const confirmed = window.confirm("This list has an active calendar subscription. Deleting it will revoke the feed, so existing subscriptions will stop updating. Continue?");
        if (!confirmed) return false;
        const confirmedDelete = await supabase.rpc("delete_list_with_calendar_feeds", {
          p_list_id: listId, p_revoke_active: true,
        });
        if (confirmedDelete.error) throw new Error("Could not delete the list and revoke its calendar feed. Try again.");
        deleted = confirmedDelete.data === true;
      } else if (first.error) {
        throw new Error("Could not delete the list. Try again.");
      }
      if (!deleted) throw new Error("This list is unavailable.");
      trackWebsiteActivity("list_delete", { listId });
      if (!await refreshLists()) throw new Error("List deleted, but could not refresh Lists. Try again.");
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshLists, supabase]);

  const addEventsToList = useCallback(async (listId: string, eventIds: string[]) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    const uniqueIds = [...new Set(eventIds.filter(Boolean))];
    if (!uniqueIds.length) return true;
    setBusy(true);
    try {
      const { data: owner, error: ownerError } = await supabase.from("lists")
        .select("id").eq("id", listId).eq("user_id", userId).maybeSingle();
      if (ownerError || !owner) throw new Error("This list is unavailable.");
      const { data, error: writeError } = await supabase.from("list_events").upsert(
        uniqueIds.map((eventId) => ({ list_id: listId, event_id: eventId })),
        { onConflict: "list_id,event_id", ignoreDuplicates: true }
      ).select("event_id");
      if (writeError) throw new Error("Could not add events to the list. Try again.");
      data?.forEach((row) => trackWebsiteActivity("list_membership_add", { listId, eventId: row.event_id }));
      if (!await refreshLists()) throw new Error("Events saved, but could not refresh Lists. Try again.");
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshLists, supabase]);

  const removeEventsFromList = useCallback(async (listId: string, eventIds: string[]) => {
    const uniqueIds = [...new Set(eventIds.filter(Boolean))];
    if (!uniqueIds.length) return true;
    const current = listsRef.current.find((list) => list.id === listId);
    if (!current || !owner.current || !supabase) return false;
    const affected = uniqueIds.filter((id) => current.eventIds.includes(id));
    if (!affected.length) return true;
    const originalIds = [...current.eventIds];
    const account = owner.current;
    const epoch = authEpoch.current;
    readVersion.current += 1;
    publishLists(removeListEvents(listsRef.current, listId, affected));
    removalCount.current += 1;
    setRemovalBusy(removalCount.current);
    const previous = removalQueues.current.get(listId) || Promise.resolve();
    const write = previous.catch(() => {}).then(async () => {
      const userId = await currentUserId();
      if (!userId || userId !== account) throw new Error("Your account changed. Try again.");
      const { data: listOwner, error: ownerError } = await supabase.from("lists")
        .select("id").eq("id", listId).eq("user_id", userId).maybeSingle();
      if (ownerError || !listOwner) throw new Error("This list is unavailable.");
      const { data, error: writeError } = await supabase.from("list_events")
        .delete().eq("list_id", listId).in("event_id", affected).select("event_id");
      if (writeError) throw new Error("Could not remove events from the list. Try again.");
      data?.forEach((row) => trackWebsiteActivity("list_membership_remove", { listId, eventId: row.event_id }));
    });
    removalQueues.current.set(listId, write);
    try {
      await write;
      return true;
    } catch (error) {
      if (authEpoch.current === epoch && owner.current === account) {
        publishLists(restoreListEvents(listsRef.current, listId, originalIds, affected));
      }
      throw error;
    } finally {
      readVersion.current += 1;
      removalCount.current -= 1;
      setRemovalBusy(removalCount.current);
      if (removalQueues.current.get(listId) === write) removalQueues.current.delete(listId);
      if (!removalCount.current && refreshAfterRemovals.current) {
        refreshAfterRemovals.current = false;
        void refreshLists(true);
      }
    }
  }, [currentUserId, publishLists, refreshLists, supabase]);

  const getListEventIds = useCallback((listId: string) => lists.find((list) => list.id === listId)?.eventIds || [], [lists]);

  return { lists, status, error, busy: busy || removalBusy > 0, refreshLists, createList, renameList, deleteList, addEventsToList, removeEventsFromList, getListEventIds };
}

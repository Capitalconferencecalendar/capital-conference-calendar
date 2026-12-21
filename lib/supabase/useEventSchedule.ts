"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "./browser";
import { applyParticipation, settleParticipation } from "./scheduleEntryState";
import { getVerifiedWorkspaceUser, invalidateWorkspaceAuth, subscribeWorkspaceFocus } from "./workspaceRefresh";
import { trackWebsiteActivity } from "../websiteActivityClient";

type ScheduleStatus = "loading" | "anonymous" | "ready" | "error";

export type ScheduleTargetAudience = "public_companies" | "private_companies" | "investors" | "service_providers";
export type ScheduleParticipation = {
  isSelfAttending: boolean;
  isTeamAttending: boolean;
  isSponsoring: boolean;
  isPresenting: boolean;
  isTakingMeetings: boolean;
  targetAudiences: ScheduleTargetAudience[];
};
export type ScheduleEntry = ScheduleParticipation & { eventId: string };

const emptyParticipation: ScheduleParticipation = {
  isSelfAttending: false, isTeamAttending: false, isSponsoring: false, isPresenting: false, isTakingMeetings: false, targetAudiences: [],
};

function participationColumns(value: ScheduleParticipation) {
  return {
    attendance_scope: value.isSelfAttending === value.isTeamAttending ? null : value.isSelfAttending ? "self" : "team",
    is_self_attending: value.isSelfAttending,
    is_team_attending: value.isTeamAttending,
    is_sponsoring: value.isSponsoring,
    is_presenting: value.isPresenting,
    is_taking_meetings: value.isTakingMeetings,
    target_audiences: value.targetAudiences,
  };
}

type ScheduleRow = {
  event_id: string;
  is_self_attending: boolean;
  is_team_attending: boolean;
  is_sponsoring: boolean;
  is_presenting: boolean;
  is_taking_meetings: boolean;
  target_audiences: ScheduleTargetAudience[];
};

const scheduleColumns = "event_id,is_self_attending,is_team_attending,is_sponsoring,is_presenting,is_taking_meetings,target_audiences";

function toEntry(row: ScheduleRow): ScheduleEntry {
  return {
    eventId: row.event_id,
    isSelfAttending: row.is_self_attending,
    isTeamAttending: row.is_team_attending,
    isSponsoring: row.is_sponsoring,
    isPresenting: row.is_presenting,
    isTakingMeetings: row.is_taking_meetings,
    targetAudiences: row.target_audiences,
  };
}

export function useEventSchedule() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [status, setStatus] = useState<ScheduleStatus>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [readRevision, setReadRevision] = useState(0);
  const readVersion = useRef(0);
  const owner = useRef<string | null>(null);
  const ownerVersion = useRef(0);
  const pendingCount = useRef(0);
  const confirmedEntries = useRef(new Map<string, ScheduleEntry>());
  const editVersions = useRef(new Map<string, number>());
  const writeQueues = useRef(new Map<string, Promise<unknown>>());

  const beginWrite = useCallback(() => {
    pendingCount.current += 1;
    setBusy(true);
  }, []);

  const endWrite = useCallback((version: number) => {
    if (version !== ownerVersion.current) return;
    pendingCount.current = Math.max(0, pendingCount.current - 1);
    setBusy(pendingCount.current > 0);
  }, []);

  const refreshSchedule = useCallback(async (background = false) => {
    if (pendingCount.current) return;
    const version = ++readVersion.current;
    if (!supabase) {
      setStatus("error");
      setError("Schedule is unavailable right now.");
      return;
    }
    if (!background) setStatus("loading");
    setError("");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (version !== readVersion.current) return;
    if (sessionError) {
      if (!background) setStatus("error");
      setError("Could not check your account session. Try again.");
      return;
    }
    if (!sessionData.session) {
      owner.current = null;
      confirmedEntries.current.clear();
      setEventIds([]);
      setEntries([]);
      setStatus("anonymous");
      return;
    }
    const { user, error: userError } = await getVerifiedWorkspaceUser(supabase);
    if (version !== readVersion.current) return;
    if (userError || !user) {
      owner.current = null;
      confirmedEntries.current.clear();
      setEventIds([]);
      setEntries([]);
      setStatus("anonymous");
      return;
    }
    const { data, error: readError } = await supabase
      .from("user_schedule")
      .select(scheduleColumns)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (version !== readVersion.current) return;
    if (readError) {
      if (!background) setStatus("error");
      setError("Could not load Schedule. Try again.");
      return;
    }
    owner.current = user.id;
    const nextEntries = (data || []).map((row) => toEntry(row as ScheduleRow));
    confirmedEntries.current = new Map(nextEntries.map((entry) => [entry.eventId, entry]));
    setEventIds(nextEntries.map((entry) => entry.eventId));
    setEntries(nextEntries);
    setStatus("ready");
    setReadRevision((value) => value + 1);
  }, [supabase]);

  useEffect(() => {
    void refreshSchedule();
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const accountChanged = event === "SIGNED_IN" && owner.current !== (session?.user.id || null);
      if (accountChanged || event === "SIGNED_OUT") invalidateWorkspaceAuth();
      if (accountChanged) {
        readVersion.current += 1;
        ownerVersion.current += 1;
        owner.current = null;
        confirmedEntries.current.clear();
        editVersions.current.clear();
        writeQueues.current.clear();
        pendingCount.current = 0;
        setBusy(false);
        setEventIds([]);
        setEntries([]);
        setStatus("loading");
      }
      if (event === "SIGNED_OUT") {
        readVersion.current += 1;
        ownerVersion.current += 1;
        owner.current = null;
        confirmedEntries.current.clear();
        editVersions.current.clear();
        writeQueues.current.clear();
        pendingCount.current = 0;
        setBusy(false);
        setEventIds([]);
        setEntries([]);
        setStatus("anonymous");
      }
      if (accountChanged) {
        window.setTimeout(() => { void refreshSchedule(); }, 0);
      }
    });
    const unsubscribeFocus = subscribeWorkspaceFocus(() => { void refreshSchedule(true); });
    return () => {
      subscription.unsubscribe();
      unsubscribeFocus();
    };
  }, [refreshSchedule, supabase]);

  const currentUserId = useCallback(async () => {
    if (!supabase) throw new Error("Schedule is unavailable right now.");
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError || !data.user) {
      const next = window.location.pathname === "/discovery" || window.location.pathname === "/market-view"
        ? `${window.location.pathname}${window.location.search}`
        : "/discovery";
      window.location.assign(`/account/sign-in?next=${encodeURIComponent(next)}`);
      return null;
    }
    return data.user.id;
  }, [supabase]);

  const addToSchedule = useCallback(async (ids: string[], participation: ScheduleParticipation = emptyParticipation) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (!uniqueIds.length) return true;
    const version = ownerVersion.current;
    readVersion.current += 1;
    if (owner.current === userId) setStatus("ready");
    beginWrite();
    const reloadAfterWrite = owner.current !== userId;
    try {
      const { data, error: writeError } = await supabase.from("user_schedule").upsert(
        uniqueIds.map((eventId) => ({ user_id: userId, event_id: eventId, ...participationColumns(participation) })),
        { onConflict: "user_id,event_id", ignoreDuplicates: true }
      ).select(scheduleColumns);
      if (writeError) throw writeError;
      data?.forEach((row) => trackWebsiteActivity("schedule_add", { eventId: row.event_id }));
      if (version === ownerVersion.current && owner.current === userId && data?.length) {
        const inserted = data.map((row) => toEntry(row as ScheduleRow));
        inserted.forEach((entry) => confirmedEntries.current.set(entry.eventId, entry));
        setEventIds((previous) => [...previous, ...inserted.map((entry) => entry.eventId).filter((id) => !previous.includes(id))]);
        setEntries((previous) => [...previous, ...inserted.filter((entry) => !previous.some((old) => old.eventId === entry.eventId))]);
      }
      return true;
    } finally {
      endWrite(version);
      if (reloadAfterWrite && version === ownerVersion.current) void refreshSchedule();
    }
  }, [beginWrite, currentUserId, endWrite, refreshSchedule, supabase]);

  const setParticipation = useCallback(async (eventId: string, participation: ScheduleParticipation) => {
    if (!supabase || !owner.current) return false;
    const expectedOwner = owner.current;
    const version = ownerVersion.current;
    const editVersion = (editVersions.current.get(eventId) || 0) + 1;
    editVersions.current.set(eventId, editVersion);
    readVersion.current += 1;
    setStatus("ready");
    setEntries((previous) => applyParticipation(previous, eventId, participation));
    beginWrite();
    const previousWrite = writeQueues.current.get(eventId) || Promise.resolve();
    const write = previousWrite.catch(() => {}).then(async () => {
      if (version !== ownerVersion.current || owner.current !== expectedOwner) return false;
      const userId = await currentUserId();
      if (!userId || version !== ownerVersion.current || owner.current !== userId) {
        throw new Error("Could not verify your account session. Try again.");
      }
      const { data, error: writeError } = await supabase.from("user_schedule")
        .update(participationColumns(participation))
        .eq("user_id", userId).eq("event_id", eventId).select(scheduleColumns).maybeSingle();
      if (writeError || !data) throw new Error("Could not save participation. Try again.");
      if (version === ownerVersion.current && owner.current === userId) {
        const confirmed = toEntry(data as ScheduleRow);
        confirmedEntries.current.set(eventId, confirmed);
        if (editVersions.current.get(eventId) === editVersion) {
          setEntries((previous) => settleParticipation(previous, eventId, confirmed, editVersion, editVersions.current.get(eventId) || 0));
        }
      }
      return true;
    }).catch((error) => {
      if (version === ownerVersion.current && editVersions.current.get(eventId) === editVersion) {
        const confirmed = confirmedEntries.current.get(eventId);
        if (confirmed) setEntries((previous) => settleParticipation(previous, eventId, confirmed, editVersion, editVersions.current.get(eventId) || 0));
      }
      throw error;
    }).finally(() => {
      if (writeQueues.current.get(eventId) === write) writeQueues.current.delete(eventId);
      endWrite(version);
    });
    writeQueues.current.set(eventId, write);
    return write;
  }, [beginWrite, currentUserId, endWrite, supabase]);

  const removeFromSchedule = useCallback(async (eventId: string) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    const version = ownerVersion.current;
    readVersion.current += 1;
    if (owner.current === userId) setStatus("ready");
    beginWrite();
    const reloadAfterWrite = owner.current !== userId;
    try {
      const { data, error: writeError } = await supabase.from("user_schedule")
        .delete().eq("user_id", userId).eq("event_id", eventId).select("event_id");
      if (writeError) throw writeError;
      data?.forEach((row) => trackWebsiteActivity("schedule_remove", { eventId: row.event_id }));
      if (version === ownerVersion.current && owner.current === userId && data?.length) {
        confirmedEntries.current.delete(eventId);
        editVersions.current.delete(eventId);
        setEventIds((previous) => previous.filter((id) => id !== eventId));
        setEntries((previous) => previous.filter((entry) => entry.eventId !== eventId));
      }
      return true;
    } finally {
      endWrite(version);
      if (reloadAfterWrite && version === ownerVersion.current) void refreshSchedule();
    }
  }, [beginWrite, currentUserId, endWrite, refreshSchedule, supabase]);

  const clearSchedule = useCallback(async () => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    const version = ownerVersion.current;
    readVersion.current += 1;
    if (owner.current === userId) setStatus("ready");
    beginWrite();
    const reloadAfterWrite = owner.current !== userId;
    try {
      await Promise.allSettled([...writeQueues.current.values()]);
      if (version !== ownerVersion.current) return false;
      const { data, error: writeError } = await supabase.from("user_schedule")
        .delete().eq("user_id", userId).select("event_id");
      if (writeError) throw writeError;
      data?.forEach((row) => trackWebsiteActivity("schedule_remove", { eventId: row.event_id }));
      if (version === ownerVersion.current && owner.current === userId) {
        confirmedEntries.current.clear();
        editVersions.current.clear();
        setEventIds([]);
        setEntries([]);
      }
      return true;
    } finally {
      endWrite(version);
      if (reloadAfterWrite && version === ownerVersion.current) void refreshSchedule();
    }
  }, [beginWrite, currentUserId, endWrite, refreshSchedule, supabase]);

  return { eventIds, entries, status, error, busy, readRevision, refreshSchedule, addToSchedule, setParticipation, removeFromSchedule, clearSchedule };
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "./browser";

type ScheduleStatus = "loading" | "anonymous" | "ready" | "error";

export type AttendanceScope = "self" | "team" | null;
export type ScheduleTargetAudience = "public_companies" | "private_companies" | "investors" | "service_providers";
export type ScheduleParticipation = {
  attendanceScope: AttendanceScope;
  isSponsoring: boolean;
  isPresenting: boolean;
  isTakingMeetings: boolean;
  targetAudiences: ScheduleTargetAudience[];
};
export type ScheduleEntry = ScheduleParticipation & { eventId: string };

const emptyParticipation: ScheduleParticipation = {
  attendanceScope: null, isSponsoring: false, isPresenting: false, isTakingMeetings: false, targetAudiences: [],
};

function participationColumns(value: ScheduleParticipation) {
  return {
    attendance_scope: value.attendanceScope,
    is_sponsoring: value.isSponsoring,
    is_presenting: value.isPresenting,
    is_taking_meetings: value.isTakingMeetings,
    target_audiences: value.targetAudiences,
  };
}

export function useEventSchedule() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [status, setStatus] = useState<ScheduleStatus>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const readVersion = useRef(0);

  const refreshSchedule = useCallback(async () => {
    const version = ++readVersion.current;
    if (!supabase) {
      setStatus("error");
      setError("My Event Schedule is unavailable right now.");
      return;
    }
    setStatus("loading");
    setError("");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (version !== readVersion.current) return;
    if (sessionError) {
      setStatus("error");
      setError("Could not check your account session. Try again.");
      return;
    }
    if (!sessionData.session) {
      setEventIds([]);
      setEntries([]);
      setStatus("anonymous");
      return;
    }
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (version !== readVersion.current) return;
    if (userError || !userData.user) {
      setEventIds([]);
      setEntries([]);
      setStatus("anonymous");
      return;
    }
    const { data, error: readError } = await supabase
      .from("user_schedule")
      .select("event_id,attendance_scope,is_sponsoring,is_presenting,is_taking_meetings,target_audiences")
      .eq("user_id", userData.user.id)
      .order("created_at", { ascending: true });
    if (version !== readVersion.current) return;
    if (readError) {
      setStatus("error");
      setError("Could not load My Event Schedule. Try again.");
      return;
    }
    setEventIds((data || []).map((row) => row.event_id));
    setEntries((data || []).map((row) => ({
      eventId: row.event_id,
      attendanceScope: row.attendance_scope as AttendanceScope,
      isSponsoring: row.is_sponsoring,
      isPresenting: row.is_presenting,
      isTakingMeetings: row.is_taking_meetings,
      targetAudiences: row.target_audiences as ScheduleTargetAudience[],
    })));
    setStatus("ready");
  }, [supabase]);

  useEffect(() => {
    void refreshSchedule();
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        readVersion.current += 1;
        setEventIds([]);
        setEntries([]);
        setStatus("loading");
      }
      if (event === "SIGNED_OUT") {
        readVersion.current += 1;
        setEventIds([]);
        setEntries([]);
        setStatus("anonymous");
      }
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        window.setTimeout(() => { void refreshSchedule(); }, 0);
      }
    });
    const onFocus = () => { void refreshSchedule(); };
    window.addEventListener("focus", onFocus);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshSchedule, supabase]);

  const currentUserId = useCallback(async () => {
    if (!supabase) throw new Error("My Event Schedule is unavailable right now.");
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
    setBusy(true);
    try {
      const { error: writeError } = await supabase.from("user_schedule").upsert(
        uniqueIds.map((eventId) => ({ user_id: userId, event_id: eventId, ...participationColumns(participation) })),
        { onConflict: "user_id,event_id", ignoreDuplicates: true }
      );
      if (writeError) throw writeError;
      await refreshSchedule();
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshSchedule, supabase]);

  const setParticipation = useCallback(async (eventId: string, participation: ScheduleParticipation) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    setBusy(true);
    try {
      const { data, error: writeError } = await supabase.from("user_schedule")
        .update(participationColumns(participation))
        .eq("user_id", userId).eq("event_id", eventId).select("event_id").maybeSingle();
      if (writeError || !data) throw new Error("Could not save participation. Try again.");
      await refreshSchedule();
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshSchedule, supabase]);

  const removeFromSchedule = useCallback(async (eventId: string) => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    setBusy(true);
    try {
      const { error: writeError } = await supabase.from("user_schedule")
        .delete().eq("user_id", userId).eq("event_id", eventId);
      if (writeError) throw writeError;
      await refreshSchedule();
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshSchedule, supabase]);

  const clearSchedule = useCallback(async () => {
    const userId = await currentUserId();
    if (!userId || !supabase) return false;
    setBusy(true);
    try {
      const { error: writeError } = await supabase.from("user_schedule")
        .delete().eq("user_id", userId);
      if (writeError) throw writeError;
      await refreshSchedule();
      return true;
    } finally {
      setBusy(false);
    }
  }, [currentUserId, refreshSchedule, supabase]);

  return { eventIds, entries, status, error, busy, refreshSchedule, addToSchedule, setParticipation, removeFromSchedule, clearSchedule };
}

import type { DiscoveryEvent } from "./discoveryDataset";
import type { ConcentrationItem } from "../app/components/ConcentrationStrip";
import { describeDiscoveryCardSignal } from "./discoveryCardSignal";

function unique(values: string[]) { return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b)); }
function splitCsv(value: string) { return value.split(",").map((item) => item.trim()).filter(Boolean); }
export function getWeekStart(dateStr: string) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d.toISOString().slice(0, 10);
}

  export function buildWeeks(source: DiscoveryEvent[]) {
    const map = new Map<string, DiscoveryEvent[]>();
    source.forEach((e) => {
      const key = getWeekStart(e.startDate);
      map.set(key, [...(map.get(key) || []), e]);
    });

    return Array.from(map.entries())
      .map(([weekStart, list]) => ({
        weekStart,
        weekEnd: new Date(new Date(`${weekStart}T00:00:00`).getTime() + 6 * 86400000).toISOString().slice(0, 10),
        count: list.length,
        cities: unique(list.map((e) => [e.city, e.state].filter(Boolean).join(", ")))
          .slice(0, 3)
          .map((label) => ({ label, count: list.filter((e) => [e.city, e.state].filter(Boolean).join(", ") === label).length })),
        topTheme:
          unique(
            list
              .flatMap((e) => splitCsv(e.sectorThemes))
              .filter(Boolean)
          )[0] || "",
        events: list.slice(0, 3).map((e) => ({ id: e.id, title: e.title, startDate: e.startDate, city: e.city, state: e.state })),
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.weekStart.localeCompare(b.weekStart);
      });
  }

  export function buildCityClusters(source: DiscoveryEvent[]) {
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const endUtc = todayUtc + 120 * 86400000;

    const byCity = new Map<string, DiscoveryEvent[]>();
    source.forEach((e) => {
      const t = new Date(`${e.startDate}T00:00:00Z`).getTime();
      if (Number.isNaN(t) || t < todayUtc || t > endUtc) return;
      const cityLabel = [e.city, e.state].filter(Boolean).join(", ").trim();
      if (!cityLabel) return;
      byCity.set(cityLabel, [...(byCity.get(cityLabel) || []), e]);
    });

    const clusters: ConcentrationItem[] = [];

    byCity.forEach((cityEvents, cityLabel) => {
      const sorted = [...cityEvents].sort((a, b) => a.startDate.localeCompare(b.startDate));
      const candidates: { start: number; end: number }[] = [];

      for (let i = 0; i < sorted.length; i += 1) {
        const anchorTime = new Date(`${sorted[i].startDate}T00:00:00Z`).getTime();
        const start = anchorTime - 2 * 86400000;
        const end = anchorTime + 2 * 86400000;
        const countInWindow = sorted.filter((e) => {
          const t = new Date(`${e.startDate}T00:00:00Z`).getTime();
          return t >= start && t <= end;
        }).length;
        if (countInWindow >= 3) candidates.push({ start, end });
      }

      if (!candidates.length) return;

      candidates.sort((a, b) => a.start - b.start);
      const merged: { start: number; end: number }[] = [];
      candidates.forEach((c) => {
        const last = merged[merged.length - 1];
        if (!last || c.start > last.end) {
          merged.push({ ...c });
        } else {
          last.end = Math.max(last.end, c.end);
        }
      });

      merged.forEach((window) => {
        const members = sorted.filter((e) => {
          const t = new Date(`${e.startDate}T00:00:00Z`).getTime();
          return t >= window.start && t <= window.end;
        });
        if (members.length < 3) return;
        const organizersRanked = Array.from(
          members.reduce((m, e) => {
            const k = e.organizer || "";
            if (!k) return m;
            m.set(k, (m.get(k) || 0) + 1);
            return m;
          }, new Map<string, number>())
        ).sort((a, b) => b[1] - a[1]);
        const topTheme =
          unique(members.flatMap((e) => splitCsv(e.sectorThemes)).filter(Boolean))[0] || "";
        const weekStart = new Date(window.start).toISOString().slice(0, 10);
        const weekEnd = new Date(window.end).toISOString().slice(0, 10);

        clusters.push({
          type: "cluster",
          label: cityLabel,
          weekStart,
          weekEnd,
          count: members.length,
          cities: [{ label: cityLabel, count: members.length }],
          topTheme,
          topOrganizer: organizersRanked[0]?.[0] || "",
          events: members.slice(0, 3).map((e) => ({
            id: e.id,
            title: e.title,
            startDate: e.startDate,
            city: e.city,
            state: e.state,
          })),
        });
      });
    });

    return clusters.sort((a, b) => {
      if (a.weekStart !== b.weekStart) return a.weekStart.localeCompare(b.weekStart);
      return b.count - a.count;
    });
  }

  export function buildHotWeeksByMonth(source: DiscoveryEvent[]) {
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

    const futureEvents = source.filter((e) => {
      const t = new Date(`${e.startDate}T00:00:00Z`).getTime();
      return !Number.isNaN(t) && t >= todayUtc;
    });

    const weekRows = buildWeeks(futureEvents);
    const monthToBestWeek = new Map<string, (typeof weekRows)[number]>();

    weekRows.forEach((w) => {
      const month = w.weekStart.slice(0, 7);
      const current = monthToBestWeek.get(month);
      if (!current) {
        monthToBestWeek.set(month, w);
        return;
      }
      if (w.count > current.count) {
        monthToBestWeek.set(month, w);
        return;
      }
      if (w.count === current.count && w.weekStart < current.weekStart) {
        monthToBestWeek.set(month, w);
      }
    });

    const qualifying = Array.from(monthToBestWeek.values())
      .filter((w) => w.count >= 8)
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
    return qualifying.slice(0, 3);
  }

export function buildRelatedEventCounts(source: DiscoveryEvent[]) {
    const cityWeekCounts = new Map<string, number>();
    const themeWeekEventIds = new Map<string, Set<string>>();
    const eventKeys = new Map<string, { cityWeekKey: string; themeWeekKeys: string[] }>();

    source.forEach((event) => {
      const week = getWeekStart(event.startDate);
      const cityLabel = [event.city, event.state].filter(Boolean).join(", ");
      const cityWeekKey = cityLabel && week ? `${cityLabel}||${week}` : "";
      const themeWeekKeys = splitCsv(event.industry || "").map((theme) => `${week}||${theme}`);

      if (cityWeekKey) cityWeekCounts.set(cityWeekKey, (cityWeekCounts.get(cityWeekKey) || 0) + 1);
      themeWeekKeys.forEach((key) => {
        const ids = themeWeekEventIds.get(key) || new Set<string>();
        ids.add(event.id);
        themeWeekEventIds.set(key, ids);
      });
      eventKeys.set(event.id, { cityWeekKey, themeWeekKeys });
    });

    return new Map(
      source.map((event) => {
        const keys = eventKeys.get(event.id);
        if (!keys) return [event.id, { sameCityWeekCount: 0, sameThemeWeekCount: 0 }] as const;
        const themeIds = new Set<string>();
        keys.themeWeekKeys.forEach((key) => {
          themeWeekEventIds.get(key)?.forEach((id) => {
            if (id !== event.id) themeIds.add(id);
          });
        });
        return [
          event.id,
          {
            sameCityWeekCount: Math.max(0, (cityWeekCounts.get(keys.cityWeekKey) || 0) - 1),
            sameThemeWeekCount: themeIds.size,
          },
        ] as const;
      })
    );
}

export type DiscoveryCardMarketContext = {
  isHot: boolean; isCluster: boolean; isFeatured: boolean; weekStart: string;
  matchedHotWeek?: { weekStart: string; weekEnd: string };
  matchedCluster?: { label: string; weekStart: string; weekEnd: string };
  visibleBadges: { label: string; tone: "hot" | "cluster" | "theme" }[];
  sameCityWeekCount: number; sameThemeWeekCount: number;
  marketSignal: string; signalAccent: string; relatedLine: string; hasRelatedMarketView: boolean;
};

export function buildDiscoveryCardMarketContext(source: DiscoveryEvent[], ids: string[]): Record<string, DiscoveryCardMarketContext> {
  const requested = new Set(ids);
  const hotWeeks = buildHotWeeksByMonth(source);
  const hotWeekKeys = new Set(hotWeeks.map((week) => week.weekStart));
  const clusters = buildCityClusters(source);
  const relatedCounts = buildRelatedEventCounts(source);
  const organizerCounts = new Map<string, number>();
  source.forEach((event) => {
    if (event.organizer) organizerCounts.set(event.organizer, (organizerCounts.get(event.organizer) || 0) + 1);
  });

  return Object.fromEntries(source.filter((event) => requested.has(event.id)).map((event) => {
    const weekStart = getWeekStart(event.startDate);
    const isHot = hotWeekKeys.has(weekStart);
    const cityLabel = [event.city, event.state].filter(Boolean).join(", ");
    const eventTime = new Date(`${event.startDate}T00:00:00Z`).getTime();
    const matchedCluster = clusters.find((cluster) => cluster.type === "cluster" && cluster.label === cityLabel &&
      eventTime >= new Date(`${cluster.weekStart}T00:00:00Z`).getTime() &&
      eventTime <= new Date(`${cluster.weekEnd}T23:59:59Z`).getTime());
    const isCluster = Boolean(matchedCluster);
    const matchedHotWeek = hotWeeks.find((week) => week.weekStart === weekStart);
    const related = relatedCounts.get(event.id) || { sameCityWeekCount: 0, sameThemeWeekCount: 0 };
    const signal = describeDiscoveryCardSignal(event, { isHot, isCluster, ...related });
    const visibleBadges: { label: string; tone: "hot" | "cluster" | "theme" }[] = [];
    if (isHot) visibleBadges.push({ label: "HOT WEEK", tone: "hot" });
    if (isCluster) visibleBadges.push({ label: "CLUSTER", tone: "cluster" });
    if (visibleBadges.length < 2 && /canada/i.test(event.country)) visibleBadges.push({ label: "CANADA", tone: "theme" });
    const region = event.region.trim();
    if (visibleBadges.length < 2 && region) visibleBadges.push({ label: region.toUpperCase(), tone: "theme" });
    const isFeatured = isHot || isCluster || /investor|allocator/i.test(`${event.conferenceType} ${event.investmentFocus} ${event.targetAudience}`) || (organizerCounts.get(event.organizer) || 0) >= 3;
    return [event.id, { isHot, isCluster, isFeatured, weekStart, matchedHotWeek, matchedCluster: matchedCluster ? { label: matchedCluster.label, weekStart: matchedCluster.weekStart, weekEnd: matchedCluster.weekEnd } : undefined, visibleBadges: visibleBadges.slice(0, 2), ...related, ...signal }];
  }));
}

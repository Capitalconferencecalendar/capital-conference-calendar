import assert from "node:assert/strict";
import test from "node:test";
import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { savedViewHref, useLoadedCalendarView } from "../lib/useLoadedCalendarView.ts";
import { parseDiscoveryFilters, savedCalendarParams } from "../lib/calendarFilterContract.ts";
import { buildFilteredCalendar } from "../lib/calendarIcs.ts";
import { filterEvents } from "../lib/eventFilters.ts";
import { resolveCalendarSource } from "../lib/filteredCalendarSource.ts";

const filters = { dateRange: "all", state: ["MA"] };
const view = { id: "set-a", filters, filterMode: "and", searchQuery: "", fromDate: "", toDate: "" };

test("older associated feeds use current saved criteria, never their old query", async () => {
  const feed = { feed_id: "feed", feed_name: "Original", filters: { queryString: "state=CA" } };
  const saved = { id: view.id, user_id: "owner", name: "Renamed", filters, filter_mode: "and" };
  const row = { user_id: "owner", saved_view_id: saved.id, saved_views: saved };
  for (const fields of [feed.filters, { savedViewId: saved.id }]) {
    const current = { ...feed, filters: fields };
    const source = await resolveCalendarSource(current, async () => row);
    assert.equal(source.name, saved.name);
    assert.equal(source.params.toString(), "state=MA");
    assert.equal(source.linkedFeedId, feed.feed_id);
    for (const missing of [null, { ...row, saved_views: null }, { ...row, user_id: "other" }, { ...row, saved_view_id: "other" }]) {
      assert.equal(await resolveCalendarSource(current, async () => missing), null);
    }
    await assert.rejects(resolveCalendarSource(current, async () => { throw Error("offline"); }), /offline/);
  }
  const independent = { ...row, saved_view_id: null, saved_views: null };
  assert.equal((await resolveCalendarSource(feed, async () => independent)).params.toString(), "state=CA");
  assert.equal(await resolveCalendarSource({ ...feed, filters: { savedViewId: saved.id } }, async () => independent), null);
  const snapshot = { ...feed, filters: { ...feed.filters, savedViewId: null } };
  assert.equal((await resolveCalendarSource(snapshot, assert.fail)).params.toString(), "state=CA");
});

// Exercise the real hook across renders without a browser, a database or user credentials.
function checkAssociations(steps, expected) {
  function Probe() {
    const [index, advance] = useState(0);
    const { load, current = filters, eligible = true, search, views = [view] } = steps[index];
    const [id, select] = useLoadedCalendarView(views, current, "and", eligible, search);
    assert.equal(id, expected[index]);
    if (load) select(load);
    if (index + 1 < steps.length) advance(index + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
}

test("Workspace hands off exact IDs to both sources; matching criteria alone never attach", () => {
  for (const source of ["discovery", "market-view"]) {
    const set = { ...view, source };
    assert.equal(savedViewHref(set), `/${source}?savedView=set-a`);
    for (const change of [{ current: { ...filters } }, { search: "edited" }, { eligible: false }, { views: [] }]) {
      checkAssociations(
        [{ load: set }, {}, { views: [{ ...set, name: "Renamed" }] }, change, {}],
        [undefined, set.id, set.id, undefined, undefined],
      );
    }
  }
});

test("saved criteria follow edits while snapshot results and linked calendar identity stay stable", () => {
  const today = new Date("2027-01-01T00:00:00Z");
  const events = ["MA", "CA"].map(state => ({ id: "rec" + state, title: state, state, startDate: "2027-01-04" }));
  const saved = { filters, filter_mode: "and", from_date: "2027-01-02", to_date: "2027-01-31" };
  const snapshot = savedCalendarParams(saved);
  const exportSet = () => {
    const query = parseDiscoveryFilters(savedCalendarParams(saved), true);
    return buildFilteredCalendar(filterEvents(events, query, today), query, "Test", today, undefined, "stable-feed");
  };
  const before = exportSet();
  assert.match(before, /UID:recMA@/);
  saved.filters = { ...filters, state: ["CA"] };
  const after = exportSet();
  assert.match(after, /UID:recCA@/);
  assert.doesNotMatch(after, /UID:recMA@/);
  assert.equal(before.match(/X-WR-RELCALID:.+/)[0], after.match(/X-WR-RELCALID:.+/)[0]);
  assert.deepEqual(filterEvents(events, parseDiscoveryFilters(snapshot, true), today), [events[0]]);
  assert.throws(() => savedCalendarParams({ ...saved, filters: { state: "CA" } }));
});

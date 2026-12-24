const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_PERIOD,
  sgtDateKey,
  getWeekendKeys,
  addOneMonthKey,
  matchesPeriod,
  getEventTypes,
  matchesEventTypes,
  matchesSearch,
  shouldShowFilterPill,
  resolveInitialTheme,
} = require("../site/app.js");

test("default theme is light in both app.js and index.html", () => {
  assert.equal(resolveInitialTheme(null), "light");
  assert.equal(resolveInitialTheme(undefined), "light");
  assert.equal(resolveInitialTheme("light"), "light");
  assert.equal(resolveInitialTheme("dark"), "dark");
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  assert.match(html, /<html\b[^>]*data-theme="light"/);
});

test("default view is today in both app.js and index.html", () => {
  assert.equal(DEFAULT_PERIOD, "today");
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  assert.match(html, /data-period="today"\s+aria-pressed="true"/);
  assert.match(html, /data-period="upcoming"\s+aria-pressed="false"/);
});

test("addOneMonthKey handles month rollovers and shorter months", () => {
  assert.equal(addOneMonthKey("2026-12-21"), "2027-01-21");
  assert.equal(addOneMonthKey("2027-01-31"), "2027-02-28");
  assert.equal(addOneMonthKey("2028-01-31"), "2028-02-29");
  assert.equal(addOneMonthKey("2027-03-31"), "2027-04-30");
  assert.equal(addOneMonthKey("2027-05-10"), "2027-06-10");
});

test("matchesPeriod restricts upcoming to today through one month ahead in SGT", () => {
  const now = new Date("2026-12-21T10:00:00+08:00");
  const todayKey = sgtDateKey(now.toISOString());
  const bounds = {
    todayKey,
    weekendKeys: getWeekendKeys(now),
    upcomingEndKey: addOneMonthKey(todayKey),
  };

  const yesterday = { start: "2026-12-20T20:00:00+08:00" };
  const today = { start: "2026-12-21T19:30:00+08:00" };
  const onBoundary = { start: "2027-01-21T21:00:00+08:00" };
  const allDayOnBoundary = { start: "2027-01-21", all_day: true };
  const afterBoundary = { start: "2027-01-22T09:00:00+08:00" };
  const allDayAfterBoundary = { start: "2027-01-22", all_day: true };

  assert.equal(matchesPeriod(yesterday, "upcoming", bounds), false);
  assert.equal(matchesPeriod(today, "upcoming", bounds), true);
  assert.equal(matchesPeriod(onBoundary, "upcoming", bounds), true);
  assert.equal(matchesPeriod(allDayOnBoundary, "upcoming", bounds), true);
  assert.equal(matchesPeriod(afterBoundary, "upcoming", bounds), false);
  assert.equal(matchesPeriod(allDayAfterBoundary, "upcoming", bounds), false);
});

test("matchesPeriod preserves today and weekend filtering", () => {
  const now = new Date("2026-12-21T10:00:00+08:00"); // Monday
  const todayKey = sgtDateKey(now.toISOString());
  const bounds = {
    todayKey,
    weekendKeys: getWeekendKeys(now),
    upcomingEndKey: addOneMonthKey(todayKey),
  };

  assert.equal(matchesPeriod({ start: "2026-12-21T18:00:00+08:00" }, "today", bounds), true);
  assert.equal(matchesPeriod({ start: "2026-12-22T18:00:00+08:00" }, "today", bounds), false);
  assert.equal(matchesPeriod({ start: "2026-12-26T07:30:00+08:00" }, "weekend", bounds), true);
  assert.equal(matchesPeriod({ start: "2026-12-27T20:00:00+08:00" }, "weekend", bounds), true);
  assert.equal(matchesPeriod({ start: "2026-12-28T20:00:00+08:00" }, "weekend", bounds), false);
});

test("shouldShowFilterPill hides unselected zero-count pills and keeps selected ones", () => {
  assert.equal(shouldShowFilterPill(0, false), false);
  assert.equal(shouldShowFilterPill(6, false), true);
  assert.equal(shouldShowFilterPill(0, true), true);
  assert.equal(shouldShowFilterPill(3, true), true);
});

test("getEventTypes derives deduplicated sorted types dynamically from events", () => {
  const events = [
    { source_id: "filmhouse", event_type: "Screenings" },
    { source_id: "projector", event_type: "Screenings" },
    { source_id: "sso", event_type: "Concerts" },
    { source_id: "parkrun", event_type: "Run" },
    { source_id: "esplanade", event_type: "Talks" },
    { source_id: "unknown", event_type: "" },
    { source_id: "missing" },
  ];
  assert.deepEqual(getEventTypes(events), ["Concerts", "Run", "Screenings", "Talks"]);
});

test("matchesEventTypes allows all when empty and filters by event_type when selected", () => {
  const concert = { event_type: "Concerts", source_id: "sso" };
  const screening = { event_type: "Screenings", source_id: "filmhouse" };
  const run = { event_type: "Run", source_id: "parkrun" };

  assert.equal(matchesEventTypes(concert, new Set()), true);
  assert.equal(matchesEventTypes(screening, new Set()), true);

  const selected = new Set(["Concerts", "Run"]);
  assert.equal(matchesEventTypes(concert, selected), true);
  assert.equal(matchesEventTypes(run, selected), true);
  assert.equal(matchesEventTypes(screening, selected), false);
});

test("matchesSearch matches title, location, description, source_name, and event_type", () => {
  const ev = {
    title: "Look Back",
    location: "Filmhouse, Golden Mile Tower",
    description: "Animated drama",
    source_name: "Filmhouse",
    event_type: "Screenings",
  };
  assert.equal(matchesSearch(ev, ""), true);
  assert.equal(matchesSearch(ev, "screenings"), true);
  assert.equal(matchesSearch(ev, "golden mile"), true);
  assert.equal(matchesSearch(ev, "filmhouse"), true);
  assert.equal(matchesSearch(ev, "concerts"), false);
});

test("index.html renders event type filter group instead of venue filter group", () => {
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  assert.match(html, /id="type-filters"[^>]*aria-label="Event types"/);
  assert.doesNotMatch(html, /id="source-filters"/);
});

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
  shouldShowSourcePill,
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

test("shouldShowSourcePill hides unselected zero-count pills and keeps selected ones", () => {
  assert.equal(shouldShowSourcePill(0, false), false);
  assert.equal(shouldShowSourcePill(6, false), true);
  assert.equal(shouldShowSourcePill(0, true), true);
  assert.equal(shouldShowSourcePill(3, true), true);
});

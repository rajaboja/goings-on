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
  createEventCard,
  openModal,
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

test("modal omits source badge and places title in modal header", () => {
  const html = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  assert.doesNotMatch(html, /id="modal-source"/);
  assert.doesNotMatch(html, /<kbd\b/);
  assert.match(html, /<dialog id="event-modal">[\s\S]*<header>[\s\S]*id="modal-title"[\s\S]*<\/header>/);
});

test("createEventCard renders title, date, and location without a source badge", () => {
  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    children: [],
    listeners: {},
    append(...nodes) {
      this.children.push(...nodes);
    },
    appendChild(node) {
      this.children.push(node);
      return node;
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
  });

  const prevDoc = global.document;
  global.document = { createElement: makeEl };
  try {
    let clicked = null;
    const ev = {
      title: "Sibelius Violin Concerto",
      start: "2027-01-08T19:30:00+08:00",
      end: "2027-01-08T21:30:00+08:00",
      location: "Esplanade Concert Hall",
      source_name: "Singapore Symphony Orchestra",
      source_short_name: "SSO",
    };

    const card = createEventCard(ev, (selected) => {
      clicked = selected;
    });

    assert.deepEqual(
      card.children.map((c) => [c.tagName, c.className]),
      [
        ["H3", "card-title"],
        ["P", "card-date"],
        ["SMALL", "card-location"],
      ]
    );
    assert.equal(card.children[0].textContent, "Sibelius Violin Concerto");
    assert.equal(card.children[2].textContent, "Esplanade Concert Hall");
    card.listeners.click();
    assert.equal(clicked, ev);
  } finally {
    global.document = prevDoc;
  }
});

test("openModal populates event details without requiring modal-source", () => {
  let shown = false;
  const elements = {
    "event-modal": {
      showModal() {
        shown = true;
      },
    },
    "modal-title": { textContent: "" },
    "modal-when": { textContent: "" },
    "modal-location-row": { hidden: false },
    "modal-location": { textContent: "" },
    "modal-description": { textContent: "", hidden: false },
    "modal-link": { href: "", hidden: false },
  };

  const prevDoc = global.document;
  global.document = {
    getElementById(id) {
      return elements[id] || null;
    },
  };
  try {
    openModal({
      title: "Fjord",
      start: "2026-12-24T16:30:00+08:00",
      end: "2026-12-24T18:56:00+08:00",
      location: "Filmhouse, Golden Mile Tower",
      description: "Drama",
      url: "https://filmhouse.sg/book/1",
      source_name: "Filmhouse",
    });

    assert.equal(shown, true);
    assert.equal(elements["modal-title"].textContent, "Fjord");
    assert.equal(elements["modal-location"].textContent, "Filmhouse, Golden Mile Tower");
    assert.equal(elements["modal-description"].textContent, "Drama");
    assert.equal(elements["modal-link"].href, "https://filmhouse.sg/book/1");
  } finally {
    global.document = prevDoc;
  }
});

test("style.css removes unused card-label rule", () => {
  const css = fs.readFileSync(path.join(__dirname, "../site/style.css"), "utf8");
  assert.doesNotMatch(css, /\.card-label\b/);
});

test("style.css aligns grid cards to the top of each row", () => {
  const css = fs.readFileSync(path.join(__dirname, "../site/style.css"), "utf8");
  assert.match(css, /\.card-grid\s*\{[^}]*align-items:\s*start/);
});

test("style.css keeps tab and icon button backgrounds transparent and contrast text on hover and focus", () => {
  const css = fs.readFileSync(path.join(__dirname, "../site/style.css"), "utf8");
  assert.match(css, /button\.icon-btn\s*\{[^}]*--pico-primary-hover-background:\s*transparent/);
  assert.match(css, /button\.tab\s*\{[^}]*--pico-primary-hover-background:\s*transparent/);
  assert.match(css, /button\.icon-btn:is\(:hover,\s*:active,\s*:focus\)\s*\{[^}]*color:\s*var\(--pico-contrast\)/);
});

test("style.css relies on flex gap instead of extra right margin on tabs", () => {
  const css = fs.readFileSync(path.join(__dirname, "../site/style.css"), "utf8");
  assert.match(css, /button\.tab\s*\{[^}]*margin:\s*0;/);
});

test("style.css avoids cramped max-height clipping on modal description", () => {
  const css = fs.readFileSync(path.join(__dirname, "../site/style.css"), "utf8");
  assert.doesNotMatch(css, /\.modal-description\s*\{[^}]*max-height:\s*280px/);
});

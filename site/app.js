const SGT_TZ = "Asia/Singapore";
const DEFAULT_PERIOD = "today";

function sgtDateKey(iso) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: SGT_TZ,
  }).format(new Date(iso));
}

function getWeekendKeys(nowDate) {
  const todayKey = sgtDateKey(nowDate.toISOString());
  const noon = new Date(`${todayKey}T12:00:00+08:00`);
  const dow = noon.getUTCDay();
  const daysToSat = dow === 0 ? -1 : 6 - dow;
  const sat = new Date(noon.getTime() + daysToSat * 86400000);
  const sun = new Date(sat.getTime() + 86400000);
  return new Set([sgtDateKey(sat.toISOString()), sgtDateKey(sun.toISOString())]);
}

function addOneMonthKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetYear = m === 12 ? y + 1 : y;
  const targetMonth = m === 12 ? 1 : m + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function matchesPeriod(ev, period, bounds) {
  const key = sgtDateKey(ev.start);
  if (period === "today") return key === bounds.todayKey;
  if (period === "weekend") return bounds.weekendKeys.has(key);
  return key >= bounds.todayKey && key <= bounds.upcomingEndKey;
}

function getEventTypes(events) {
  const types = new Set();
  for (const ev of events) {
    const t = (ev.event_type || "").trim();
    if (t) types.add(t);
  }
  return Array.from(types).sort((a, b) => a.localeCompare(b));
}

function matchesEventTypes(ev, selectedTypes) {
  if (selectedTypes.size === 0) return true;
  return selectedTypes.has((ev.event_type || "").trim());
}

function matchesSearch(ev, query) {
  if (!query) return true;
  const haystack = `${ev.title || ""} ${ev.location || ""} ${ev.description || ""} ${ev.source_name || ""} ${ev.event_type || ""}`.toLowerCase();
  return haystack.includes(query);
}

function shouldShowFilterPill(count, isSelected) {
  return count > 0 || isSelected;
}

function formatFullTime(ev) {
  const datePart = new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: SGT_TZ,
  }).format(new Date(ev.all_day ? `${ev.start}T12:00:00+08:00` : ev.start));

  if (ev.all_day) return `${datePart} (All day)`;

  const timeFmt = new Intl.DateTimeFormat("en-SG", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: SGT_TZ,
  });
  const startText = timeFmt.format(new Date(ev.start));
  if (ev.end) {
    return `${datePart}, ${startText} – ${timeFmt.format(new Date(ev.end))}`;
  }
  return `${datePart}, ${startText}`;
}

const MOON_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const SUN_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';

function resolveInitialTheme(saved) {
  return saved === "dark" ? "dark" : "light";
}

function initThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  const root = document.documentElement;
  let theme = resolveInitialTheme(localStorage.getItem("theme"));

  const apply = (next) => {
    theme = next;
    root.dataset.theme = next;
    btn.innerHTML = next === "dark" ? SUN_ICON : MOON_ICON;
    const label = next === "dark" ? "Switch to light mode" : "Switch to dark mode";
    btn.setAttribute("aria-label", label);
    btn.title = label;
  };

  apply(theme);
  btn.addEventListener("click", () => {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    apply(next);
  });
}

function openModal(ev) {
  const modal = document.getElementById("event-modal");
  document.getElementById("modal-source").textContent = ev.source_name;
  document.getElementById("modal-title").textContent = ev.title;
  document.getElementById("modal-when").textContent = `${formatFullTime(ev)} SGT`;

  const locRow = document.getElementById("modal-location-row");
  if (ev.location) {
    locRow.hidden = false;
    document.getElementById("modal-location").textContent = ev.location;
  } else {
    locRow.hidden = true;
  }

  const desc = document.getElementById("modal-description");
  desc.textContent = ev.description || "";
  desc.hidden = !ev.description;

  const link = document.getElementById("modal-link");
  if (ev.url) {
    link.href = ev.url;
    link.hidden = false;
  } else {
    link.hidden = true;
  }

  modal.showModal();
}

async function init() {
  initThemeToggle();

  const listEl = document.getElementById("event-list");
  const filterGroup = document.getElementById("type-filters");
  const searchInput = document.getElementById("search-input");
  const tabs = Array.from(document.querySelectorAll(".tab[data-period]"));
  const modal = document.getElementById("event-modal");

  document.getElementById("modal-close").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.close();
  });

  let payload;
  try {
    const resp = await fetch("data/events.json", { cache: "no-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    payload = await resp.json();
  } catch (err) {
    const box = document.createElement("article");
    box.textContent = `Could not load events (${err.message}).`;
    listEl.appendChild(box);
    return;
  }

  const now = new Date();
  const todayKey = sgtDateKey(now.toISOString());
  const periodBounds = {
    todayKey,
    weekendKeys: getWeekendKeys(now),
    upcomingEndKey: addOneMonthKey(todayKey),
  };

  const eventTypes = getEventTypes(payload.events);
  const selectedTypes = new Set();
  const typeButtons = new Map();
  let activePeriod = DEFAULT_PERIOD;
  let searchQuery = "";

  function matchesBaseFilters(ev) {
    return matchesEventTypes(ev, selectedTypes) && matchesSearch(ev, searchQuery);
  }

  function setPeriod(period) {
    activePeriod = period;
    for (const tab of tabs) {
      tab.setAttribute("aria-pressed", String(tab.dataset.period === period));
    }
    render();
  }

  function render() {
    const base = payload.events.filter(matchesBaseFilters);

    for (const period of ["today", "weekend", "upcoming"]) {
      const count = base.filter((ev) => matchesPeriod(ev, period, periodBounds)).length;
      const el = document.querySelector(`[data-count="${period}"]`);
      if (el) el.textContent = `(${count})`;
    }

    const inPeriod = payload.events.filter(
      (ev) => matchesSearch(ev, searchQuery) && matchesPeriod(ev, activePeriod, periodBounds)
    );
    let visiblePills = 0;
    for (const type of eventTypes) {
      const btn = typeButtons.get(type);
      if (!btn) continue;
      const count = inPeriod.filter((ev) => (ev.event_type || "").trim() === type).length;
      const show = shouldShowFilterPill(count, selectedTypes.has(type));
      btn.hidden = !show;
      btn.textContent = `${type} (${count})`;
      if (show) visiblePills += 1;
    }
    filterGroup.hidden = visiblePills === 0;

    const visible = base.filter((ev) => matchesPeriod(ev, activePeriod, periodBounds));
    listEl.innerHTML = "";

    if (visible.length === 0) {
      const box = document.createElement("article");
      const msg = document.createElement("p");
      msg.textContent =
        activePeriod === "today"
          ? "No events listed for today."
          : activePeriod === "weekend"
            ? "No events listed for this weekend."
            : "No events match the current filter.";
      box.appendChild(msg);

      const upcomingCount = base.filter((ev) =>
        matchesPeriod(ev, "upcoming", periodBounds)
      ).length;
      if (activePeriod !== "upcoming" && upcomingCount > 0) {
        const showBtn = document.createElement("button");
        showBtn.type = "button";
        showBtn.className = "contrast";
        showBtn.textContent = `Show all ${upcomingCount} upcoming events`;
        showBtn.addEventListener("click", () => setPeriod("upcoming"));
        box.appendChild(showBtn);
      }

      listEl.appendChild(box);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";

    for (const ev of visible) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "card";
      card.addEventListener("click", () => openModal(ev));

      const label = document.createElement("kbd");
      label.className = "card-label";
      label.textContent = ev.source_short_name || ev.source_name;

      const title = document.createElement("h3");
      title.className = "card-title";
      title.textContent = ev.title;

      const date = document.createElement("p");
      date.className = "card-date";
      date.textContent = formatFullTime(ev);

      card.append(label, title, date);

      if (ev.location) {
        const loc = document.createElement("small");
        loc.className = "card-location";
        loc.textContent = ev.location;
        card.appendChild(loc);
      }

      grid.appendChild(card);
    }

    listEl.appendChild(grid);
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => setPeriod(tab.dataset.period));
  }

  for (const type of eventTypes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill outline secondary";
    btn.setAttribute("aria-pressed", "false");
    btn.textContent = type;
    btn.addEventListener("click", () => {
      if (selectedTypes.has(type)) {
        selectedTypes.delete(type);
        btn.setAttribute("aria-pressed", "false");
        btn.className = "pill outline secondary";
      } else {
        selectedTypes.add(type);
        btn.setAttribute("aria-pressed", "true");
        btn.className = "pill contrast";
      }
      render();
    });
    typeButtons.set(type, btn);
    filterGroup.appendChild(btn);
  }

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    render();
  });

  render();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", init);
}

if (typeof module !== "undefined") {
  module.exports = {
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
  };
}

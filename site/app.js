const SGT_TZ = "Asia/Singapore";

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
  const listEl = document.getElementById("event-list");
  const filterGroup = document.getElementById("source-filters");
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
    const box = document.createElement("div");
    box.className = "empty-state";
    box.textContent = `Could not load events (${err.message}).`;
    listEl.appendChild(box);
    return;
  }

  const now = new Date();
  const todayKey = sgtDateKey(now.toISOString());
  const weekendKeys = getWeekendKeys(now);

  const selectedSources = new Set();
  const sourceButtons = new Map();
  let activePeriod = "upcoming";
  let searchQuery = "";

  function matchesSearch(ev) {
    if (!searchQuery) return true;
    const haystack = `${ev.title} ${ev.location} ${ev.description} ${ev.source_name}`.toLowerCase();
    return haystack.includes(searchQuery);
  }

  function matchesBaseFilters(ev) {
    if (selectedSources.size > 0 && !selectedSources.has(ev.source_id)) return false;
    return matchesSearch(ev);
  }

  function matchesPeriod(ev, period) {
    const key = sgtDateKey(ev.start);
    if (period === "today") return key === todayKey;
    if (period === "weekend") return weekendKeys.has(key);
    return true;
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
      const count = base.filter((ev) => matchesPeriod(ev, period)).length;
      const el = document.querySelector(`[data-count="${period}"]`);
      if (el) el.textContent = `(${count})`;
    }

    const inPeriod = payload.events.filter(
      (ev) => matchesSearch(ev) && matchesPeriod(ev, activePeriod)
    );
    for (const src of payload.sources) {
      const btn = sourceButtons.get(src.id);
      if (!btn) continue;
      const count = inPeriod.filter((ev) => ev.source_id === src.id).length;
      btn.textContent = `${src.short_name || src.name} (${count})`;
    }

    const visible = base.filter((ev) => matchesPeriod(ev, activePeriod));
    listEl.innerHTML = "";

    if (visible.length === 0) {
      const box = document.createElement("div");
      box.className = "empty-state";
      const msg = document.createElement("p");
      msg.textContent =
        activePeriod === "today"
          ? "No events listed for today."
          : activePeriod === "weekend"
            ? "No events listed for this weekend."
            : "No events match the current filter.";
      box.appendChild(msg);

      if (activePeriod !== "upcoming" && base.length > 0) {
        const showBtn = document.createElement("button");
        showBtn.type = "button";
        showBtn.textContent = `Show all ${base.length} upcoming events`;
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

      const label = document.createElement("span");
      label.className = "card-label";
      label.textContent = ev.source_short_name || ev.source_name;

      const title = document.createElement("h2");
      title.className = "card-title";
      title.textContent = ev.title;

      const date = document.createElement("p");
      date.className = "card-date";
      date.textContent = formatFullTime(ev);

      card.append(label, title, date);

      if (ev.location) {
        const loc = document.createElement("p");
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

  for (const src of payload.sources) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill";
    btn.setAttribute("aria-pressed", "false");
    btn.textContent = `${src.short_name || src.name} (${src.event_count})`;
    btn.addEventListener("click", () => {
      if (selectedSources.has(src.id)) {
        selectedSources.delete(src.id);
        btn.setAttribute("aria-pressed", "false");
      } else {
        selectedSources.add(src.id);
        btn.setAttribute("aria-pressed", "true");
      }
      render();
    });
    sourceButtons.set(src.id, btn);
    filterGroup.appendChild(btn);
  }

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    render();
  });

  render();
}

document.addEventListener("DOMContentLoaded", init);

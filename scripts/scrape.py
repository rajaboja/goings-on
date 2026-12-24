from __future__ import annotations

import argparse
import json
import ssl
import urllib.request
from datetime import date, datetime
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo

from icalendar import Calendar, Event as ICalEvent

from scripts.adapters.filmhouse import parse_filmhouse_events
from scripts.adapters.ical import parse_ical_events
from scripts.adapters.weekly import parse_weekly_events

USER_AGENT = "sg-events-calendar/0.1 (+https://github.com)"


def fetch_text(url: str, timeout: int = 20) -> str:
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read().decode("utf-8", errors="replace")


ADAPTERS: dict[str, Callable[..., list[dict[str, Any]]]] = {
    "filmhouse": parse_filmhouse_events,
    "ical": parse_ical_events,
    "weekly": parse_weekly_events,
}


def build_ics(events: list[dict[str, Any]], cal_name: str = "Singapore Events") -> bytes:
    cal = Calendar()
    cal.add("prodid", "-//sg-events//Singapore Events Calendar//EN")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", cal_name)
    cal.add("x-wr-timezone", "Asia/Singapore")

    for ev in events:
        vevent = ICalEvent()
        vevent.add("uid", f"{ev['id']}@sg-events")
        vevent.add("summary", ev["title"])

        if ev.get("all_day"):
            vevent.add("dtstart", date.fromisoformat(ev["start"]))
            if ev.get("end"):
                vevent.add("dtend", date.fromisoformat(ev["end"]))
        else:
            vevent.add("dtstart", datetime.fromisoformat(ev["start"]))
            if ev.get("end"):
                vevent.add("dtend", datetime.fromisoformat(ev["end"]))

        if ev.get("location"):
            vevent.add("location", ev["location"])
        if ev.get("url"):
            vevent.add("url", ev["url"])
        if ev.get("description"):
            vevent.add("description", ev["description"])

        cal.add_component(vevent)

    return cal.to_ical()


def run_scrape(
    config: dict[str, Any],
    *,
    window_days: int | None = None,
    now: datetime | None = None,
    fetcher: Callable[[str], str] = fetch_text,
) -> dict[str, Any]:
    tz = ZoneInfo(config.get("timezone", "Asia/Singapore"))
    current = (now or datetime.now(tz)).astimezone(tz)
    days = window_days if window_days is not None else int(config.get("default_window_days", 60))

    all_events: list[dict[str, Any]] = []
    source_statuses: list[dict[str, Any]] = []

    for source in config.get("sources", []):
        source_type = source.get("type")
        adapter = ADAPTERS.get(source_type)
        entry = {
            "id": source["id"],
            "name": source["name"],
            "short_name": source.get("short_name", source["name"]),
            "event_type": source.get("event_type", ""),
            "homepage": source.get("homepage", ""),
            "color": source.get("color", "#2563eb"),
            "status": "ok",
            "event_count": 0,
        }
        if adapter is None:
            entry["status"] = "error"
            entry["error"] = f"Unknown adapter type: {source_type}"
            source_statuses.append(entry)
            continue

        source_days = (
            int(source["window_days"])
            if window_days is None and source.get("window_days") is not None
            else days
        )
        try:
            raw = fetcher(source["url"]) if source.get("url") else ""
            parsed = adapter(raw, source, now=current, window_days=source_days, tz=tz)
            all_events.extend(parsed)
            entry["event_count"] = len(parsed)
        except Exception as exc:
            entry["status"] = "error"
            entry["error"] = str(exc)

        source_statuses.append(entry)

    all_events.sort(key=lambda e: (e["start"], e["title"]))

    return {
        "last_updated": current.isoformat(),
        "timezone": tz.key,
        "window_days": days,
        "sources": source_statuses,
        "events": all_events,
    }


def write_outputs(payload: dict[str, Any], out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "events.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (out_dir / "all.ics").write_bytes(build_ics(payload["events"]))


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape Singapore event sources.")
    parser.add_argument("--config", type=Path, default=Path("sources.json"))
    parser.add_argument("--out", type=Path, default=Path("site/data"))
    parser.add_argument("--days", type=int, default=None, help="Rolling window in days")
    args = parser.parse_args()

    config = json.loads(args.config.read_text(encoding="utf-8"))
    payload = run_scrape(config, window_days=args.days)
    write_outputs(payload, args.out)

    print(
        f"Wrote {len(payload['events'])} events (next {payload['window_days']} days) "
        f"to {args.out / 'events.json'} and {args.out / 'all.ics'}"
    )
    for src in payload["sources"]:
        detail = f"{src['event_count']} events" if src["status"] == "ok" else f"ERROR: {src.get('error')}"
        print(f"  - {src['id']}: {detail}")


if __name__ == "__main__":
    main()

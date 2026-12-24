from __future__ import annotations

import hashlib
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

DEFAULT_TZ = ZoneInfo("Asia/Singapore")

WEEKDAYS = {
    "monday": 0,
    "tuesday": 1,
    "wednesday": 2,
    "thursday": 3,
    "friday": 4,
    "saturday": 5,
    "sunday": 6,
}


def parse_weekly_events(
    _raw: str,
    source: dict[str, Any],
    *,
    now: datetime | None = None,
    window_days: int = 60,
    tz: ZoneInfo = DEFAULT_TZ,
) -> list[dict[str, Any]]:
    current = (now or datetime.now(tz)).astimezone(tz)
    window_end = current + timedelta(days=window_days)

    target_dow = WEEKDAYS[str(source["weekday"]).strip().lower()]
    hour, minute = (int(p) for p in str(source["start_time"]).split(":", 1))
    duration = timedelta(minutes=int(source.get("duration_minutes", 60)))
    max_occurrences = int(source.get("occurrences", 1))

    days_ahead = (target_dow - current.weekday()) % 7
    candidate_date = current.date() + timedelta(days=days_ahead)
    start_dt = datetime(
        candidate_date.year, candidate_date.month, candidate_date.day, hour, minute, tzinfo=tz
    )
    if start_dt + duration < current:
        start_dt += timedelta(days=7)

    title = source.get("title") or source["name"]
    url = source.get("event_url") or source.get("homepage", "")
    location = source.get("location", "")
    description = source.get("description", "")

    events: list[dict[str, Any]] = []
    for _ in range(max_occurrences):
        if start_dt > window_end:
            break
        end_dt = start_dt + duration
        start_str = start_dt.isoformat()
        digest = hashlib.sha1(f"{source['id']}|{start_str}|{title}".encode("utf-8")).hexdigest()
        events.append(
            {
                "id": f"{source['id']}-{digest[:12]}",
                "title": title,
                "start": start_str,
                "end": end_dt.isoformat(),
                "all_day": False,
                "location": location,
                "description": description,
                "url": url,
                "source_id": source["id"],
                "source_name": source["name"],
                "source_short_name": source.get("short_name", source["name"]),
                "event_type": source.get("event_type", ""),
                "color": source.get("color", "#111111"),
            }
        )
        start_dt += timedelta(days=7)

    return events

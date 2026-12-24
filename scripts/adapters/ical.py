from __future__ import annotations

import hashlib
import html
import re
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from icalendar import Calendar

DEFAULT_TZ = ZoneInfo("Asia/Singapore")


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    text = html.unescape(str(value)).replace("\\n", "\n").replace("\r\n", "\n").strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text


def _normalize_dt(raw: Any, tz: ZoneInfo) -> tuple[str, datetime, bool]:
    if isinstance(raw, datetime):
        dt = raw.replace(tzinfo=tz) if raw.tzinfo is None else raw.astimezone(tz)
        return dt.isoformat(), dt, False
    if isinstance(raw, date):
        dt = datetime(raw.year, raw.month, raw.day, tzinfo=tz)
        return raw.isoformat(), dt, True
    raise ValueError(f"Unsupported iCal date value: {raw!r}")


def _event_id(source_id: str, start: str, title: str) -> str:
    digest = hashlib.sha1(f"{source_id}|{start}|{title}".encode("utf-8")).hexdigest()
    return f"{source_id}-{digest[:12]}"


def parse_ical_events(
    ics_text: str | bytes,
    source: dict[str, Any],
    *,
    now: datetime | None = None,
    window_days: int = 60,
    tz: ZoneInfo = DEFAULT_TZ,
) -> list[dict[str, Any]]:
    cal = Calendar.from_ical(ics_text)
    window_start = (now or datetime.now(tz)).astimezone(tz)
    window_end = window_start + timedelta(days=window_days)

    events: list[dict[str, Any]] = []
    for component in cal.walk():
        if component.name != "VEVENT":
            continue
        dtstart_prop = component.get("DTSTART")
        if dtstart_prop is None:
            continue

        start_str, start_dt, all_day = _normalize_dt(dtstart_prop.dt, tz)

        end_str: str | None = None
        end_dt: datetime | None = None
        dtend_prop = component.get("DTEND")
        if dtend_prop is not None:
            end_str, end_dt, _ = _normalize_dt(dtend_prop.dt, tz)

        effective_end = end_dt or start_dt
        if effective_end < window_start or start_dt > window_end:
            continue

        title = _clean_text(component.get("SUMMARY")) or "Untitled Event"
        url = _clean_text(component.get("URL")) or source.get("homepage", "")
        location = _clean_text(component.get("LOCATION"))
        description = _clean_text(component.get("DESCRIPTION"))

        events.append(
            {
                "id": _event_id(source["id"], start_str, title),
                "title": title,
                "start": start_str,
                "end": end_str,
                "all_day": all_day,
                "location": location,
                "description": description,
                "url": url,
                "source_id": source["id"],
                "source_name": source["name"],
                "source_short_name": source.get("short_name", source["name"]),
                "event_type": source.get("event_type", ""),
                "color": source.get("color", "#2563eb"),
            }
        )

    events.sort(key=lambda e: (e["start"], e["title"]))
    return events

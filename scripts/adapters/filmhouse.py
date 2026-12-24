from __future__ import annotations

import hashlib
import html
import re
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup, Tag

DEFAULT_TZ = ZoneInfo("Asia/Singapore")

MONTHS = {
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sep": 9,
    "sept": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
}

HEADING_DATE_RE = re.compile(
    r"(?:[A-Za-z]+\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)",
    re.IGNORECASE,
)
TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})\s*(am|pm)$", re.IGNORECASE)
RUNTIME_RE = re.compile(r"^(\d+)\s*mins?$", re.IGNORECASE)


def _clean_text(value: str | None) -> str:
    if not value:
        return ""
    text = html.unescape(value).replace("\xa0", " ").replace("\r\n", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines).strip()
    return re.sub(r"\n{3,}", "\n\n", cleaned)


def _parse_heading_date(heading: str, reference_date: date) -> date | None:
    match = HEADING_DATE_RE.search(_clean_text(heading))
    if not match:
        return None
    day = int(match.group(1))
    month = MONTHS.get(match.group(2).lower())
    if month is None:
        return None

    candidates: list[date] = []
    for year in (reference_date.year - 1, reference_date.year, reference_date.year + 1):
        try:
            candidates.append(date(year, month, day))
        except ValueError:
            continue
    if not candidates:
        return None
    return min(candidates, key=lambda d: abs((d - reference_date).days))


def _parse_time(time_text: str) -> tuple[int, int] | None:
    match = TIME_RE.match(_clean_text(time_text))
    if not match:
        return None
    hour = int(match.group(1))
    minute = int(match.group(2))
    period = match.group(3).lower()
    if period == "am":
        hour = 0 if hour == 12 else hour
    else:
        hour = 12 if hour == 12 else hour + 12
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return None
    return hour, minute


def _extract_runtime_minutes(card: Tag) -> int | None:
    for span in card.select(".running-time span"):
        match = RUNTIME_RE.match(_clean_text(span.get_text()))
        if match:
            return int(match.group(1))
    return None


def _extract_description(card: Tag) -> str:
    sections: list[str] = []

    meta_lines: list[str] = []
    rt_parts = [
        cleaned
        for span in card.select(".running-time span")
        if (cleaned := _clean_text(span.get_text()))
    ]
    if rt_parts:
        meta_lines.append(" · ".join(rt_parts))

    info_parts = [
        cleaned
        for span in card.select(".film-info span")
        if (cleaned := _clean_text(span.get_text()))
    ]
    meta_lines.extend(info_parts)

    if meta_lines:
        sections.append("\n".join(meta_lines))

    formatted = card.select_one(".jacro-formatted-text")
    if formatted is not None:
        leaf_paragraphs = [p for p in formatted.find_all("p") if not p.find("p")]
        if leaf_paragraphs:
            for p in leaf_paragraphs:
                text = _clean_text(p.get_text(" ", strip=True))
                if text:
                    sections.append(text)
        else:
            text = _clean_text(formatted.get_text(" ", strip=True))
            if text:
                sections.append(text)

    return "\n\n".join(sections)


def _event_id(source_id: str, start: str, title: str) -> str:
    digest = hashlib.sha1(f"{source_id}|{start}|{title}".encode("utf-8")).hexdigest()
    return f"{source_id}-{digest[:12]}"


def parse_filmhouse_events(
    html_text: str,
    source: dict[str, Any],
    *,
    now: datetime | None = None,
    window_days: int = 60,
    tz: ZoneInfo = DEFAULT_TZ,
) -> list[dict[str, Any]]:
    window_start = (now or datetime.now(tz)).astimezone(tz)
    window_end = window_start + timedelta(days=window_days)

    soup = BeautifulSoup(html_text, "html.parser")
    location = source.get("location", "Filmhouse, Golden Mile Tower")
    homepage = source.get("homepage", "")
    source_id = source["id"]
    source_name = source["name"]
    source_short_name = source.get("short_name", source_name)
    event_type = source.get("event_type", "")
    color = source.get("color", "#111111")

    events: list[dict[str, Any]] = []

    for card in soup.select(".film_list-outer"):
        title_el = card.select_one("a.liveeventtitle")
        if title_el is None:
            continue
        base_title = _clean_text(title_el.get_text())
        if not base_title:
            continue

        film_url = (title_el.get("href") or "").strip()
        runtime_mins = _extract_runtime_minutes(card)
        description = _extract_description(card)

        perf_list = card.select_one("ul.performance-list-items")
        if perf_list is None:
            continue

        current_date: date | None = None
        for child in perf_list.children:
            if not isinstance(child, Tag):
                continue
            classes = child.get("class") or []
            if child.name == "div" and "heading" in classes:
                current_date = _parse_heading_date(child.get_text(), window_start.date())
                continue
            if child.name != "li" or current_date is None:
                continue

            time_el = child.select_one(".time")
            if time_el is None:
                continue
            parsed_time = _parse_time(time_el.get_text())
            if parsed_time is None:
                continue

            hour, minute = parsed_time
            start_dt = datetime(
                current_date.year,
                current_date.month,
                current_date.day,
                hour,
                minute,
                tzinfo=tz,
            )
            if start_dt < window_start or start_dt > window_end:
                continue

            start_str = start_dt.isoformat()
            end_str = (
                (start_dt + timedelta(minutes=runtime_mins)).isoformat()
                if runtime_mins is not None
                else None
            )

            tags = [
                cleaned
                for tag_el in child.select(".movietag .tag")
                if (cleaned := _clean_text(tag_el.get_text()))
            ]

            link = child.find("a")
            booking_url = ""
            if link is not None:
                booking_url = (link.get("href") or "").strip()
                link_classes = link.get("class") or []
                hover_el = link.select_one(".hover")
                hover_text = _clean_text(hover_el.get_text()) if hover_el else ""
                if (
                    "soldfilm_book_button" in link_classes
                    or (not booking_url and hover_text.lower() == "sold out")
                ) and "Sold Out" not in tags:
                    tags.append("Sold Out")

            url = booking_url or film_url or homepage
            title = f"{base_title} [{', '.join(tags)}]" if tags else base_title

            events.append(
                {
                    "id": _event_id(source_id, start_str, title),
                    "title": title,
                    "start": start_str,
                    "end": end_str,
                    "all_day": False,
                    "location": location,
                    "description": description,
                    "url": url,
                    "source_id": source_id,
                    "source_name": source_name,
                    "source_short_name": source_short_name,
                    "event_type": event_type,
                    "color": color,
                }
            )

    events.sort(key=lambda e: (e["start"], e["title"]))
    return events

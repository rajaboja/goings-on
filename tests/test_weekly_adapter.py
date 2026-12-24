from datetime import datetime
from zoneinfo import ZoneInfo

from scripts.adapters.weekly import parse_weekly_events
from scripts.scrape import run_scrape

SGT = ZoneInfo("Asia/Singapore")

PARKRUN_SOURCE = {
    "id": "parkrun",
    "name": "parkrun Singapore",
    "short_name": "parkrun",
    "type": "weekly",
    "event_type": "Run",
    "title": "parkrun Singapore (5k)",
    "weekday": "saturday",
    "start_time": "07:30",
    "duration_minutes": 60,
    "occurrences": 1,
    "location": "6 parks across Singapore",
    "homepage": "https://www.parkrun.sg/",
    "description": "Free weekly 5k community run/walk across 6 locations.",
    "color": "#111111",
}


def test_parse_weekly_generates_next_saturday():
    now = datetime(2026, 12, 20, 10, 0, tzinfo=SGT)  # Sunday
    events = parse_weekly_events("", PARKRUN_SOURCE, now=now, window_days=60)

    assert len(events) == 1
    ev = events[0]
    assert ev["title"] == "parkrun Singapore (5k)"
    assert ev["start"] == "2026-12-26T07:30:00+08:00"
    assert ev["end"] == "2026-12-26T08:30:00+08:00"
    assert ev["all_day"] is False
    assert ev["location"] == "6 parks across Singapore"
    assert ev["url"] == "https://www.parkrun.sg/"
    assert ev["source_id"] == "parkrun"
    assert ev["event_type"] == "Run"


def test_parse_weekly_on_same_weekday_before_and_after_event():
    sat_early = datetime(2026, 12, 26, 6, 30, tzinfo=SGT)
    early = parse_weekly_events("", PARKRUN_SOURCE, now=sat_early, window_days=60)
    assert early[0]["start"] == "2026-12-26T07:30:00+08:00"

    sat_after = datetime(2026, 12, 26, 9, 0, tzinfo=SGT)
    after = parse_weekly_events("", PARKRUN_SOURCE, now=sat_after, window_days=60)
    assert after[0]["start"] == "2027-01-02T07:30:00+08:00"


def test_run_scrape_dispatches_weekly_without_fetching_network():
    config = {
        "default_window_days": 60,
        "timezone": "Asia/Singapore",
        "sources": [PARKRUN_SOURCE],
    }

    def fail_if_called(_url: str) -> str:
        raise AssertionError("weekly source should not fetch a URL")

    now = datetime(2026, 12, 20, 10, 0, tzinfo=SGT)
    payload = run_scrape(config, now=now, fetcher=fail_if_called)

    assert payload["sources"][0]["status"] == "ok"
    assert payload["sources"][0]["event_count"] == 1
    assert payload["events"][0]["start"] == "2026-12-26T07:30:00+08:00"

import json
from datetime import datetime
from zoneinfo import ZoneInfo

from icalendar import Calendar

from scripts.adapters.ical import parse_ical_events
from scripts.scrape import build_ics, run_scrape, write_outputs

SGT = ZoneInfo("Asia/Singapore")

SAMPLE_ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:Singapore Symphony Orchestra
BEGIN:VEVENT
SUMMARY:Past Concert
DTSTART:20261201T113000Z
DTEND:20261201T133000Z
LOCATION:Esplanade Concert Hall
URL:https://www.sso.org.sg/whats-on/past
DESCRIPTION:Already happened.
END:VEVENT
BEGIN:VEVENT
SUMMARY:SSO New Year Concert
DTSTART:20270108T113000Z
DTEND:20270108T133000Z
LOCATION:Esplanade Concert Hall
URL:https://www.sso.org.sg/whats-on/new-year-2027
DESCRIPTION;CHARSET=UTF-8:Festive gala evening.\\n\\nFeaturing violin soloist.
END:VEVENT
BEGIN:VEVENT
SUMMARY:Open House Day
DTSTART;VALUE=DATE:20270115
DTEND;VALUE=DATE:20270116
LOCATION:Victoria Concert Hall
URL:https://www.sso.org.sg/whats-on/open-house
END:VEVENT
BEGIN:VEVENT
SUMMARY:Far Future Ball
DTSTART:20270515T103000Z
DTEND:20270515T155900Z
LOCATION:The Ritz-Carlton, Millenia Singapore
URL:https://www.sso.org.sg/whats-on/symphony-ball-2027
DESCRIPTION:Outside the 60-day window.
END:VEVENT
END:VCALENDAR
"""

SOURCE = {
    "id": "sso",
    "name": "Singapore Symphony Orchestra",
    "short_name": "SSO",
    "type": "ical",
    "event_type": "Concerts",
    "url": "https://www.sso.org.sg/api/ics",
    "homepage": "https://www.sso.org.sg/whats-on",
    "color": "#9b2226",
}


def test_parse_ical_filters_rolling_window_and_converts_to_sgt():
    now = datetime(2026, 12, 20, 0, 0, tzinfo=SGT)
    events = parse_ical_events(SAMPLE_ICS, SOURCE, now=now, window_days=60)

    assert [e["title"] for e in events] == ["SSO New Year Concert", "Open House Day"]

    concert = events[0]
    assert concert["start"] == "2027-01-08T19:30:00+08:00"
    assert concert["end"] == "2027-01-08T21:30:00+08:00"
    assert concert["all_day"] is False
    assert concert["location"] == "Esplanade Concert Hall"
    assert concert["url"] == "https://www.sso.org.sg/whats-on/new-year-2027"
    assert concert["source_id"] == "sso"
    assert concert["source_name"] == "Singapore Symphony Orchestra"
    assert concert["event_type"] == "Concerts"
    assert concert["color"] == "#9b2226"
    assert "Festive gala evening." in concert["description"]
    assert concert["id"]

    open_house = events[1]
    assert open_house["start"] == "2027-01-15"
    assert open_house["end"] == "2027-01-16"
    assert open_house["all_day"] is True


def test_parse_ical_sorts_chronologically_and_handles_missing_dtend():
    ics = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
SUMMARY:Later Event
DTSTART:20270120T120000Z
END:VEVENT
BEGIN:VEVENT
SUMMARY:Earlier Event
DTSTART:20270105T110000Z
END:VEVENT
END:VCALENDAR
"""
    now = datetime(2026, 12, 20, 0, 0, tzinfo=SGT)
    events = parse_ical_events(ics, SOURCE, now=now, window_days=60)

    assert [e["title"] for e in events] == ["Earlier Event", "Later Event"]
    assert events[0]["end"] is None
    assert events[0]["url"] == SOURCE["homepage"]


def test_parse_ical_unescapes_html_entities():
    ics = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
SUMMARY:Scriabin&#039;s Poem &amp; Friends
DTSTART:20270108T113000Z
DESCRIPTION:Le Poème de l&#039;extase &amp; more.
END:VEVENT
END:VCALENDAR
"""
    now = datetime(2026, 12, 20, 0, 0, tzinfo=SGT)
    events = parse_ical_events(ics, SOURCE, now=now, window_days=60)

    assert events[0]["title"] == "Scriabin's Poem & Friends"
    assert events[0]["description"] == "Le Poème de l'extase & more."


def test_build_ics_round_trips_valid_icalendar():
    now = datetime(2026, 12, 20, 0, 0, tzinfo=SGT)
    events = parse_ical_events(SAMPLE_ICS, SOURCE, now=now, window_days=60)

    ics_bytes = build_ics(events)
    cal = Calendar.from_ical(ics_bytes)
    vevents = [c for c in cal.walk() if c.name == "VEVENT"]

    assert len(vevents) == 2
    assert str(vevents[0].get("SUMMARY")) == "SSO New Year Concert"
    assert str(vevents[0].get("LOCATION")) == "Esplanade Concert Hall"
    assert str(vevents[0].get("URL")) == "https://www.sso.org.sg/whats-on/new-year-2027"
    assert str(vevents[1].get("SUMMARY")) == "Open House Day"


def test_run_scrape_writes_outputs_and_isolates_source_errors(tmp_path):
    config = {
        "default_window_days": 60,
        "timezone": "Asia/Singapore",
        "sources": [
            SOURCE,
            {
                "id": "broken",
                "name": "Broken Venue",
                "short_name": "BRK",
                "type": "ical",
                "url": "https://example.invalid/events.ics",
                "homepage": "https://example.invalid",
                "color": "#333333",
            },
        ],
    }

    def fake_fetch(url: str) -> str:
        if "sso.org.sg" in url:
            return SAMPLE_ICS
        raise RuntimeError("network timeout")

    now = datetime(2026, 12, 20, 9, 0, tzinfo=SGT)
    payload = run_scrape(config, window_days=60, now=now, fetcher=fake_fetch)
    write_outputs(payload, tmp_path)

    events_json = json.loads((tmp_path / "events.json").read_text(encoding="utf-8"))
    assert events_json["window_days"] == 60
    assert len(events_json["events"]) == 2

    statuses = {s["id"]: s for s in events_json["sources"]}
    assert statuses["sso"]["status"] == "ok"
    assert statuses["sso"]["event_count"] == 2
    assert statuses["sso"]["event_type"] == "Concerts"
    assert statuses["broken"]["status"] == "error"
    assert statuses["broken"]["event_type"] == ""
    assert "network timeout" in statuses["broken"]["error"]

    all_ics = (tmp_path / "all.ics").read_bytes()
    cal = Calendar.from_ical(all_ics)
    assert len([c for c in cal.walk() if c.name == "VEVENT"]) == 2

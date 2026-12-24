from datetime import datetime
from zoneinfo import ZoneInfo

from icalendar import Calendar

from scripts.adapters.filmhouse import parse_filmhouse_events
from scripts.scrape import build_ics, run_scrape

SGT = ZoneInfo("Asia/Singapore")

FILMHOUSE_SOURCE = {
    "id": "filmhouse",
    "name": "Filmhouse",
    "short_name": "Filmhouse",
    "type": "filmhouse",
    "event_type": "Screenings",
    "url": "https://filmhouse.sg/films/",
    "homepage": "https://filmhouse.sg/films/",
    "location": "Filmhouse, Golden Mile Tower",
    "color": "#111111",
}

SAMPLE_HTML = """
<div class="jacro-events">
  <div class="jacrofilm-list">
    <div class="jacro-event movie-tabs row 4k">
      <div class="col-md-12 col-xs-12">
        <div class="film_list-outer">
          <div class="jacrofilm-list-content">
            <a class="liveeventtitle" href="https://filmhouse.sg/film/227/look-back">Look Back</a>
            <div class="running-time">
              <span>2026</span>
              <span>100mins</span>
              <span>(PG)</span>
              <span>Drama</span>
            </div>
            <div class="film-info">
              <span>Directed by Hirokazu Kore-eda</span>
              <span>Starring Natsuki Deguchi, Aju Makita</span>
            </div>
            <div class="jacro-formatted-text">
              <p><p>In a quiet town, Fujino draws manga strips.&nbsp;</p>
              <p>Adapted from Tatsuki Fujimoto&rsquo;s one-shot &amp; shot on 35mm.&nbsp;</p></p>
            </div>
          </div>
          <div class="performance-list-items-outer">
            <ul class="performance-list-items">
              <div class="heading">Saturday 19th December</div>
              <li class="">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2200" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">8:00 pm</span>
                </a>
                <div class="movietag"></div>
              </li>
              <div class="heading">Monday 21st December</div>
              <li class="">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2210" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">12:00 pm</span>
                </a>
                <div class="movietag"></div>
              </li>
              <div class="heading">Friday 25th December</div>
              <li class="4k">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2258" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">4:30 pm</span>
                </a>
                <div class="movietag">
                  <span class="tag 4k">4K</span>
                </div>
              </li>
              <li class="35mm live-q-a">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2259" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">8:00 pm</span>
                </a>
                <div class="movietag">
                  <span class="tag 35mm">35mm</span>
                  <span class="tag live-q-a">Live Q&amp;A</span>
                </div>
              </li>
              <div class="heading">Saturday 2nd January</div>
              <li class="">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2301" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">7:15 pm</span>
                </a>
                <div class="movietag"></div>
              </li>
              <div class="heading">Saturday 6th March</div>
              <li class="">
                <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2400" class="film_book_button">
                  <span class="hover">Book</span>
                  <span class="time">5:00 pm</span>
                </a>
                <div class="movietag"></div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>

    <div class="jacro-event movie-tabs row">
      <div class="col-md-12 col-xs-12">
        <div class="film_list-outer">
          <div class="jacrofilm-list-content">
            <a class="liveeventtitle" href="https://filmhouse.sg/film/250/amours">L&#039;Amour &amp;   Chaos</a>
            <div class="running-time">
              <span>(NC16)</span>
            </div>
            <div class="jacro-formatted-text">
              <p>A   restored&nbsp;classic &amp; rare screening.</p>
            </div>
          </div>
          <div class="performance-list-items-outer">
            <ul class="performance-list-items">
              <div class="heading">Sunday 27th December</div>
              <li class="">
                <a class="soldfilm_book_button">
                  <span class="hover">Sold Out</span>
                  <span class="time">8:30 pm</span>
                </a>
                <div class="movietag"></div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
"""


def test_parse_filmhouse_extracts_fields_tags_and_sgt_timestamps():
    now = datetime(2026, 12, 21, 14, 0, tzinfo=SGT)
    events = parse_filmhouse_events(SAMPLE_HTML, FILMHOUSE_SOURCE, now=now, window_days=60)

    assert len(events) == 4

    ev = events[0]
    assert ev["title"] == "Look Back [4K]"
    assert ev["start"] == "2026-12-25T16:30:00+08:00"
    assert ev["end"] == "2026-12-25T18:10:00+08:00"
    assert ev["all_day"] is False
    assert ev["location"] == "Filmhouse, Golden Mile Tower"
    assert ev["url"] == "https://filmhouse.sg/filmhouse-singapore/booknow/2258"
    assert ev["source_id"] == "filmhouse"
    assert ev["source_name"] == "Filmhouse"
    assert ev["source_short_name"] == "Filmhouse"
    assert ev["event_type"] == "Screenings"
    assert ev["color"] == "#111111"
    assert ev["id"].startswith("filmhouse-")
    assert "Directed by Hirokazu Kore-eda" in ev["description"]
    assert "In a quiet town, Fujino draws manga strips." in ev["description"]

    ev2 = events[1]
    assert ev2["title"] == "Look Back [35mm, Live Q&A]"
    assert ev2["start"] == "2026-12-25T20:00:00+08:00"
    assert ev2["url"] == "https://filmhouse.sg/filmhouse-singapore/booknow/2259"


def test_parse_filmhouse_handles_year_rollover_and_rolling_window():
    now = datetime(2026, 12, 21, 14, 0, tzinfo=SGT)
    events = parse_filmhouse_events(SAMPLE_HTML, FILMHOUSE_SOURCE, now=now, window_days=60)

    starts = [e["start"] for e in events]
    assert starts == [
        "2026-12-25T16:30:00+08:00",
        "2026-12-25T20:00:00+08:00",
        "2026-12-27T20:30:00+08:00",
        "2027-01-02T19:15:00+08:00",
    ]
    # Dec 19 (past), Dec 21 12:00 pm (earlier today), and Mar 6 (>60d) are excluded
    assert all("2026-12-19" not in s for s in starts)
    assert all("2026-12-21" not in s for s in starts)
    assert all("2027-03-06" not in s for s in starts)


def test_parse_filmhouse_unescapes_entities_cleans_whitespace_and_handles_sold_out():
    now = datetime(2026, 12, 21, 14, 0, tzinfo=SGT)
    events = parse_filmhouse_events(SAMPLE_HTML, FILMHOUSE_SOURCE, now=now, window_days=60)

    look_back = events[0]
    assert "\xa0" not in look_back["description"]
    assert "Tatsuki Fujimoto’s one-shot & shot on 35mm." in look_back["description"]
    assert look_back["description"].count("In a quiet town") == 1

    sold_out = events[2]
    assert sold_out["title"] == "L'Amour & Chaos [Sold Out]"
    assert sold_out["end"] is None
    assert sold_out["url"] == "https://filmhouse.sg/film/250/amours"
    assert "A restored classic & rare screening." in sold_out["description"]
    assert "\xa0" not in sold_out["description"]


def test_parse_filmhouse_handles_year_rollover_past_december_in_early_january():
    html = """
    <div class="film_list-outer">
      <a class="liveeventtitle" href="https://filmhouse.sg/film/1/test">New Year Film</a>
      <ul class="performance-list-items">
        <div class="heading">Wednesday 30th December</div>
        <li>
          <a href="https://filmhouse.sg/filmhouse-singapore/booknow/1" class="film_book_button">
            <span class="time">7:00 pm</span>
          </a>
        </li>
        <div class="heading">Sunday 3rd January</div>
        <li>
          <a href="https://filmhouse.sg/filmhouse-singapore/booknow/2" class="film_book_button">
            <span class="time">2:00 pm</span>
          </a>
        </li>
      </ul>
    </div>
    """
    now = datetime(2027, 1, 2, 10, 0, tzinfo=SGT)
    events = parse_filmhouse_events(html, FILMHOUSE_SOURCE, now=now, window_days=60)

    assert len(events) == 1
    assert events[0]["start"] == "2027-01-03T14:00:00+08:00"


def test_run_scrape_dispatches_filmhouse_and_builds_ics():
    config = {
        "default_window_days": 60,
        "timezone": "Asia/Singapore",
        "sources": [FILMHOUSE_SOURCE],
    }

    now = datetime(2026, 12, 21, 14, 0, tzinfo=SGT)
    payload = run_scrape(config, now=now, fetcher=lambda _url: SAMPLE_HTML)

    assert payload["sources"][0]["status"] == "ok"
    assert payload["sources"][0]["event_count"] == 4
    assert len(payload["events"]) == 4

    cal = Calendar.from_ical(build_ics(payload["events"]))
    vevents = [c for c in cal.walk() if c.name == "VEVENT"]
    assert len(vevents) == 4
    assert str(vevents[0].get("SUMMARY")) == "Look Back [4K]"
    assert str(vevents[0].get("LOCATION")) == "Filmhouse, Golden Mile Tower"


def test_run_scrape_honors_per_source_window_days():
    config = {
        "default_window_days": 60,
        "timezone": "Asia/Singapore",
        "sources": [{**FILMHOUSE_SOURCE, "window_days": 7}],
    }

    now = datetime(2026, 12, 21, 14, 0, tzinfo=SGT)
    payload = run_scrape(config, now=now, fetcher=lambda _url: SAMPLE_HTML)

    assert payload["window_days"] == 60
    assert payload["sources"][0]["event_count"] == 3
    assert [e["start"] for e in payload["events"]] == [
        "2026-12-25T16:30:00+08:00",
        "2026-12-25T20:00:00+08:00",
        "2026-12-27T20:30:00+08:00",
    ]

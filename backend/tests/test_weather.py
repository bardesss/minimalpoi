"""Per-day route weather: the toggle, day grouping, parsing, failure modes and
the cache."""
from datetime import date, timedelta

import httpx
import pytest

from app import weather as wx
from app.models import RouteNode, RouteNodeKind
from app.routing.days import group_nodes_by_day


@pytest.fixture(autouse=True)
def _clean_cache():
    wx.clear_cache()
    yield
    wx.clear_cache()


def _admin(client, *, weather=True):
    client.post("/api/auth/setup", json={"username": "admin", "password": "pw123456"})
    client.patch("/api/settings", json={"routes_enabled": True, "weather_enabled": weather})


def _route_with_stay(client, *, nights=2, start=None, lat=52.3676, lng=4.9041):
    """A route whose single stay covers `nights` nights from `start`."""
    start = start or date.today()
    rid = client.post("/api/routes", json={
        "name": "Trip", "start_date": start.isoformat(),
    }).json()["id"]
    client.post(f"/api/routes/{rid}/nodes", json={
        "kind": "stay", "name": "Hotel", "lat": lat, "lng": lng, "nights": nights,
    })
    return rid


def _route_with_nodes(client, start, nodes):
    """A route whose nodes are added in list order, so the itinerary reads the
    same way the request bodies do."""
    rid = client.post("/api/routes", json={
        "name": "Trip", "start_date": start.isoformat(),
    }).json()["id"]
    for node in nodes:
        client.post(f"/api/routes/{rid}/nodes", json=node)
    return rid


def _daily(days, *, code=61, tmax=19.4, tmin=11.2, precip=3.1, prob=70):
    return {
        "daily": {
            "time": [d.isoformat() for d in days],
            "weather_code": [code] * len(days),
            "temperature_2m_max": [tmax] * len(days),
            "temperature_2m_min": [tmin] * len(days),
            "precipitation_sum": [precip] * len(days),
            "precipitation_probability_max": [prob] * len(days),
        }
    }


class _Recorder:
    """A stand-in AsyncClient that records request params and replies from a
    handler, so a test can count outbound calls and inspect the URL."""

    def __init__(self, handler):
        self.handler = handler
        self.calls: list[dict] = []

    async def get(self, url, params=None, **_kw):
        self.calls.append({"url": url, "params": params or {}})
        return self.handler(len(self.calls) - 1, params or {})

    async def aclose(self):
        return None


def _by_latitude(codes):
    """A handler that answers every requested date, with the weather code the
    requested latitude maps to, so a test can tell which point a day came
    from."""

    def handler(_i, params):
        start = date.fromisoformat(params["start_date"])
        end = date.fromisoformat(params["end_date"])
        days = [start + timedelta(days=n) for n in range((end - start).days + 1)]
        return _json_response(_daily(days, code=codes[params["latitude"]]))

    return handler


def _json_response(payload, status=200):
    return httpx.Response(status, json=payload, request=httpx.Request("GET", wx.OPEN_METEO_URL))


def _patch_client(monkeypatch, recorder):
    monkeypatch.setattr(wx.httpx, "AsyncClient", lambda *a, **kw: recorder)
    # The router opens its own client and hands it to wx.forecast.
    from app.routers import routes as routes_router
    monkeypatch.setattr(routes_router.httpx, "AsyncClient", lambda *a, **kw: recorder)


# --- the toggle ------------------------------------------------------------

def test_weather_404_when_toggle_off(client):
    _admin(client, weather=False)
    rid = _route_with_stay(client)
    assert client.get(f"/api/routes/{rid}/weather").status_code == 404


def test_weather_404_when_routes_disabled(client):
    client.post("/api/auth/setup", json={"username": "admin", "password": "pw123456"})
    client.patch("/api/settings", json={"weather_enabled": True})
    assert client.get("/api/routes/1/weather").status_code == 404


def test_weather_toggle_defaults_off_and_round_trips(client):
    client.post("/api/auth/setup", json={"username": "admin", "password": "pw123456"})
    assert client.get("/api/settings").json()["weather_enabled"] is False
    assert client.get("/api/settings/map").json()["weather_enabled"] is False
    assert client.patch("/api/settings", json={"weather_enabled": True}).json()["weather_enabled"] is True
    assert client.get("/api/settings/map").json()["weather_enabled"] is True


# --- parsing ---------------------------------------------------------------

def test_mocked_response_parses_into_day_forecasts(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = _route_with_stay(client, nights=2, start=start)
    nights = [start, start + timedelta(days=1)]
    rec = _Recorder(lambda _i, _p: _json_response(_daily(nights)))
    _patch_client(monkeypatch, rec)

    body = client.get(f"/api/routes/{rid}/weather").json()
    assert [d["date"] for d in body["days"]] == [d.isoformat() for d in nights]
    first = body["days"][0]
    assert first["code"] == 61
    assert first["temp_max_c"] == 19.4
    assert first["temp_min_c"] == 11.2
    assert first["precip_mm"] == 3.1
    assert first["precip_prob"] == 70


def test_nulls_in_upstream_arrays_survive_as_none(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = _route_with_stay(client, nights=1, start=start)
    payload = _daily([start])
    payload["daily"]["temperature_2m_min"] = [None]
    payload["daily"]["precipitation_probability_max"] = [None]
    _patch_client(monkeypatch, _Recorder(lambda _i, _p: _json_response(payload)))

    day = client.get(f"/api/routes/{rid}/weather").json()["days"][0]
    assert day["temp_min_c"] is None
    assert day["precip_prob"] is None
    assert day["temp_max_c"] == 19.4


def test_trip_beyond_the_horizon_yields_no_days(client, monkeypatch):
    _admin(client)
    far = date.today() + timedelta(days=wx.FORECAST_HORIZON_DAYS + 30)
    rid_far = _route_with_stay(client, nights=3, start=far)
    rec = _Recorder(lambda _i, _p: _json_response(_daily([date.today()])))
    _patch_client(monkeypatch, rec)

    assert client.get(f"/api/routes/{rid_far}/weather").json()["days"] == []
    assert rec.calls == []          # nothing outbound at all


# --- failure modes ---------------------------------------------------------

def test_upstream_500_yields_200_with_no_days(client, monkeypatch):
    _admin(client)
    rid = _route_with_stay(client, nights=1)
    _patch_client(monkeypatch, _Recorder(lambda _i, _p: _json_response({"error": True}, status=500)))

    resp = client.get(f"/api/routes/{rid}/weather")
    assert resp.status_code == 200
    assert resp.json()["days"] == []


def test_upstream_timeout_yields_200_with_no_days(client, monkeypatch):
    _admin(client)
    rid = _route_with_stay(client, nights=1)

    def boom(_i, _p):
        raise httpx.ReadTimeout("too slow", request=httpx.Request("GET", wx.OPEN_METEO_URL))

    _patch_client(monkeypatch, _Recorder(boom))

    resp = client.get(f"/api/routes/{rid}/weather")
    assert resp.status_code == 200
    assert resp.json()["days"] == []


def test_unparseable_body_yields_200_with_no_days(client, monkeypatch):
    _admin(client)
    rid = _route_with_stay(client, nights=1)
    bad = httpx.Response(200, content=b"not json",
                         request=httpx.Request("GET", wx.OPEN_METEO_URL))
    _patch_client(monkeypatch, _Recorder(lambda _i, _p: bad))

    resp = client.get(f"/api/routes/{rid}/weather")
    assert resp.status_code == 200
    assert resp.json()["days"] == []


# --- outbound request shape and caching ------------------------------------

def test_outbound_url_carries_two_decimal_coordinates(client, monkeypatch):
    _admin(client)
    start = date.today()
    # 5 decimals in, 2 out.
    rid = _route_with_stay(client, nights=1, start=start, lat=52.36749, lng=4.90412)
    rec = _Recorder(lambda _i, _p: _json_response(_daily([start])))
    _patch_client(monkeypatch, rec)

    client.get(f"/api/routes/{rid}/weather")
    assert len(rec.calls) == 1
    params = rec.calls[0]["params"]
    assert rec.calls[0]["url"] == wx.OPEN_METEO_URL
    assert params["latitude"] == 52.37
    assert params["longitude"] == 4.9
    assert params["timezone"] == "auto"
    assert params["start_date"] == start.isoformat()
    # The arrival day and the departure morning are both days of the trip, and
    # both are spent at the only node there is, so one call covers the pair.
    assert params["end_date"] == (start + timedelta(days=1)).isoformat()
    assert params["daily"] == (
        "weather_code,temperature_2m_max,temperature_2m_min,"
        "precipitation_sum,precipitation_probability_max"
    )


def test_two_calls_inside_ttl_issue_one_outbound_request(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = _route_with_stay(client, nights=2, start=start)
    rec = _Recorder(lambda _i, _p: _json_response(_daily([start, start + timedelta(days=1)])))
    _patch_client(monkeypatch, rec)

    first = client.get(f"/api/routes/{rid}/weather").json()
    second = client.get(f"/api/routes/{rid}/weather").json()
    assert first == second
    assert len(rec.calls) == 1


def test_cache_entry_expires_after_the_ttl(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = _route_with_stay(client, nights=1, start=start)
    rec = _Recorder(lambda _i, _p: _json_response(_daily([start])))
    _patch_client(monkeypatch, rec)

    clock = [1000.0]
    monkeypatch.setattr(wx.time, "monotonic", lambda: clock[0])

    client.get(f"/api/routes/{rid}/weather")
    clock[0] += wx.CACHE_TTL_SECONDS + 1
    client.get(f"/api/routes/{rid}/weather")
    assert len(rec.calls) == 2


def test_cache_is_capped(monkeypatch):
    monkeypatch.setattr(wx.time, "monotonic", lambda: 500.0)
    for i in range(wx.CACHE_MAX_ENTRIES + 40):
        wx._cache[(float(i), 0.0, "2026-07-01", "2026-07-02")] = (900.0 + i, [])
        wx._prune(500.0)
    assert len(wx._cache) <= wx.CACHE_MAX_ENTRIES


def test_separate_stays_each_get_their_own_lookup(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = client.post("/api/routes", json={
        "name": "Two stops", "start_date": start.isoformat(),
    }).json()["id"]
    client.post(f"/api/routes/{rid}/nodes", json={
        "kind": "stay", "name": "A", "lat": 52.37, "lng": 4.90, "nights": 1,
    })
    client.post(f"/api/routes/{rid}/nodes", json={
        "kind": "stay", "name": "B", "lat": 48.86, "lng": 2.35, "nights": 1,
    })

    def handler(i, params):
        return _json_response(_daily([date.fromisoformat(params["start_date"])],
                                     code=0 if i == 0 else 95))

    rec = _Recorder(handler)
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    assert len(rec.calls) == 2
    assert {c["params"]["latitude"] for c in rec.calls} == {52.37, 48.86}
    # The handler answers one day per call, so one day per stay, in date order.
    assert [d["date"] for d in days] == [start.isoformat(),
                                         (start + timedelta(days=1)).isoformat()]


# --- a day is forecast where it is spent -----------------------------------

def test_day_with_no_covering_stay_gets_its_first_stops_forecast(client, monkeypatch):
    _admin(client)
    start = date.today()
    # A day trip: one stop and no stay, so no night covers the day. The
    # per-stay version had nothing to forecast here and returned no days.
    rid = _route_with_nodes(client, start, [
        {"kind": "stop", "name": "Gorge", "lat": 44.1211, "lng": 5.1844},
    ])
    rec = _Recorder(_by_latitude({44.12: 3}))
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    assert [(d["date"], d["code"]) for d in days] == [(start.isoformat(), 3)]
    assert [c["params"]["latitude"] for c in rec.calls] == [44.12]


def test_zero_night_stay_is_forecast_on_the_day_it_is_visited(client, monkeypatch):
    _admin(client)
    start = date.today()
    # A lunch stop booked as a stay: a day of the trip that no night covers.
    rid = _route_with_stay(client, nights=0, start=start, lat=52.37, lng=4.90)
    rec = _Recorder(_by_latitude({52.37: 0}))
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    assert [d["date"] for d in days] == [start.isoformat()]
    assert len(rec.calls) == 1


def test_driving_day_reports_its_own_stop_not_last_nights_stay(client, monkeypatch):
    _admin(client)
    start = date.today()
    rid = _route_with_nodes(client, start, [
        {"kind": "stay", "name": "Amsterdam", "lat": 52.37, "lng": 4.90, "nights": 1},
        {"kind": "stop", "name": "Reims", "lat": 49.26, "lng": 4.03},
        {"kind": "stay", "name": "Paris", "lat": 48.86, "lng": 2.35, "nights": 1},
    ])
    rec = _Recorder(_by_latitude({52.37: 1, 49.26: 2, 48.86: 3}))
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    # Day 2 is spent driving to Paris by way of Reims, and reports Reims: not
    # the Amsterdam bed it woke in (what the per-stay version reported) and not
    # the Paris one it ends in. Day 3 is the last morning, spent in Paris.
    assert [(d["date"], d["code"]) for d in days] == [
        (start.isoformat(), 1),
        ((start + timedelta(days=1)).isoformat(), 2),
        ((start + timedelta(days=2)).isoformat(), 3),
    ]
    assert len(rec.calls) == 3


def test_consecutive_days_at_one_rounded_point_share_one_request(client, monkeypatch):
    _admin(client)
    start = date.today()
    # Two stays a few hundred metres apart: different coordinates, one point
    # once rounded, so the three days they span cost a single call.
    rid = _route_with_nodes(client, start, [
        {"kind": "stay", "name": "Hotel", "lat": 52.3671, "lng": 4.9041, "nights": 1},
        {"kind": "stay", "name": "Guest house", "lat": 52.3673, "lng": 4.9042, "nights": 1},
    ])
    rec = _Recorder(_by_latitude({52.37: 61}))
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    assert len(rec.calls) == 1
    assert rec.calls[0]["params"]["start_date"] == start.isoformat()
    assert rec.calls[0]["params"]["end_date"] == (start + timedelta(days=2)).isoformat()
    assert [d["date"] for d in days] == [
        (start + timedelta(days=n)).isoformat() for n in range(3)
    ]


def test_a_day_revisited_later_rides_along_on_the_same_request(client, monkeypatch):
    _admin(client)
    start = date.today()
    # Out and back: day 1 and day 3 share a point, day 2 does not. The shared
    # point is fetched once, over a span that also covers the day in between.
    rid = _route_with_nodes(client, start, [
        {"kind": "stay", "name": "Base", "lat": 46.52, "lng": 6.63, "nights": 1},
        {"kind": "stay", "name": "Away", "lat": 45.19, "lng": 5.72, "nights": 1},
        {"kind": "stop", "name": "Base again", "lat": 46.52, "lng": 6.63, "day_offset": 1},
    ])
    rec = _Recorder(_by_latitude({46.52: 1, 45.19: 2}))
    _patch_client(monkeypatch, rec)

    days = client.get(f"/api/routes/{rid}/weather").json()["days"]
    assert len(rec.calls) == 2
    base = next(c for c in rec.calls if c["params"]["latitude"] == 46.52)["params"]
    assert (base["start_date"], base["end_date"]) == (
        start.isoformat(), (start + timedelta(days=2)).isoformat())
    assert [(d["date"], d["code"]) for d in days] == [
        (start.isoformat(), 1),
        ((start + timedelta(days=1)).isoformat(), 2),
        ((start + timedelta(days=2)).isoformat(), 1),
    ]


# --- day grouping (pure) ---------------------------------------------------

def _node(kind, name, *, nights=None, day_offset=None, lat=0.0, lng=0.0):
    return RouteNode(route_id=1, position=1.0, kind=kind, name=name,
                     nights=nights, day_offset=day_offset, lat=lat, lng=lng)


def test_day_groups_match_the_frontend_fixture():
    """The itinerary of frontend/src/lib/routeDays.test.ts, grouped by the
    Python port: same days, same nodes per day (names transliterated to ASCII).
    If the two definitions of a day drift apart, this is what fails."""
    nodes = [
        _node(RouteNodeKind.STAY, "Aalborg", nights=1),
        _node(RouteNodeKind.STAY, "Skottevik", nights=1),
        _node(RouteNodeKind.STOP, "Fennefossen"),
        _node(RouteNodeKind.STOP, "Reiarsfossen"),
        _node(RouteNodeKind.STAY, "Silver Garden", nights=1),
        _node(RouteNodeKind.STOP, "Latefossen"),
        _node(RouteNodeKind.STOP, "Bondhusvatnet"),
    ]
    groups = group_nodes_by_day(nodes, date(2026, 7, 14))

    assert [g.day.isoformat() for g in groups] == [
        "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"]
    assert [[n.name for n in g.nodes] for g in groups] == [
        ["Aalborg"],
        ["Skottevik"],
        ["Fennefossen", "Reiarsfossen", "Silver Garden"],
        ["Latefossen", "Bondhusvatnet"],
    ]
    # The travel day is forecast at the first stop driven to, not at either bed.
    assert [g.nodes[0].name for g in groups] == [
        "Aalborg", "Skottevik", "Fennefossen", "Latefossen"]


def test_quiet_middle_day_falls_back_to_the_stay_it_belongs_to():
    stay = _node(RouteNodeKind.STAY, "Hotel", nights=3, lat=52.37, lng=4.9)
    groups = group_nodes_by_day([stay], date(2026, 7, 14))

    assert [g.day.day for g in groups] == [14, 15, 16, 17]
    assert groups[0].nodes == [stay]
    # The middle days and the departure morning carry no node of their own.
    assert [g.nodes for g in groups[1:]] == [[], [], []]
    assert all(g.point() == (52.37, 4.9) for g in groups)


def test_a_stops_day_offset_places_it_and_is_clamped_to_the_span():
    stay = _node(RouteNodeKind.STAY, "Hotel", nights=2)
    inside = _node(RouteNodeKind.STOP, "Museum", day_offset=1)
    beyond = _node(RouteNodeKind.STOP, "Market", day_offset=9)
    travel = _node(RouteNodeKind.STOP, "Pass", day_offset=None)
    groups = group_nodes_by_day([stay, inside, beyond, travel], date(2026, 7, 14))

    assert [[n.name for n in g.nodes] for g in groups] == [
        ["Hotel"], ["Museum"], ["Market", "Pass"]]


def test_a_route_with_no_nodes_has_no_days():
    assert group_nodes_by_day([], date(2026, 7, 14)) == []


# --- clamping (pure) -------------------------------------------------------

def test_clamp_span_narrows_to_the_forecast_window():
    today = date(2026, 7, 14)
    horizon = today + timedelta(days=wx.FORECAST_HORIZON_DAYS)
    # Fully inside.
    assert wx.clamp_span(today, today + timedelta(days=2), today) == (today, today + timedelta(days=2))
    # Starts in the past: clamped up to today, so a trip under way still works.
    assert wx.clamp_span(today - timedelta(days=5), today + timedelta(days=1), today) == (
        today, today + timedelta(days=1))
    # Runs past the horizon: clamped down.
    assert wx.clamp_span(today, today + timedelta(days=90), today) == (today, horizon)
    # Entirely in the past, and entirely beyond the horizon.
    assert wx.clamp_span(today - timedelta(days=9), today - timedelta(days=2), today) is None
    assert wx.clamp_span(horizon + timedelta(days=1), horizon + timedelta(days=4), today) is None

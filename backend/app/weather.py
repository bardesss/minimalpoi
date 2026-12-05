"""Per-day forecasts for route days, proxied through the backend.

Open-Meteo needs no key and no account, which is the only reason weather is in
a project whose README promises no external services are required. Three
deliberate choices:

* The browser never talks to Open-Meteo. A direct call would leak every viewer's
  IP to a third party and give us nowhere to cache; the proxy keeps both on the
  server.
* Outbound coordinates are rounded to COORD_PRECISION decimals (~1 km), far
  finer than a daily forecast needs and a good deal less than a stay's exact
  position.
* Every failure is swallowed into an empty result. Weather is decoration on an
  itinerary, so a forecast that times out must never break the render.

The cache is a plain in-process dict. Redis would be the very external service
the project refuses, and a single container with one worker is the deployment
this is built for.
"""
import time
from dataclasses import dataclass
from datetime import date, timedelta

import httpx

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

DAILY_FIELDS = (
    "weather_code,temperature_2m_max,temperature_2m_min,"
    "precipitation_sum,precipitation_probability_max"
)

# Open-Meteo's free forecast reaches 16 days out. Past that we return nothing
# rather than a guess: a trip planned in March must not render a confident
# looking July forecast.
FORECAST_HORIZON_DAYS = 16

# ~1 km. Fine enough for a daily forecast, coarse enough that a stay's exact
# address does not leave the server.
COORD_PRECISION = 2

CACHE_TTL_SECONDS = 3600.0
CACHE_MAX_ENTRIES = 256


@dataclass(frozen=True)
class Day:
    """One forecast day, as parsed from Open-Meteo."""
    date: date
    code: int
    temp_max_c: float | None
    temp_min_c: float | None
    precip_mm: float | None
    precip_prob: int | None


# key -> (expires_at_monotonic, days)
_cache: dict[tuple[float, float, str, str], tuple[float, list[Day]]] = {}


def clear_cache() -> None:
    """Drop every cached span. For tests, and for a settings change that should
    not serve forecasts fetched under the old configuration."""
    _cache.clear()


def _prune(now: float) -> None:
    for key in [k for k, (expires, _) in _cache.items() if expires <= now]:
        _cache.pop(key, None)
    # Oldest-expiry first, so the entries closest to falling out go first.
    while len(_cache) >= CACHE_MAX_ENTRIES:
        oldest = min(_cache, key=lambda k: _cache[k][0])
        _cache.pop(oldest, None)


def round_point(lat: float, lng: float) -> tuple[float, float]:
    """The coordinate as it will leave the server. The one definition of that
    rounding: a caller that groups days by location has to group them by the
    same rounded point `forecast` would request, or two days a single call
    already covers turn into two calls."""
    return (round(lat, COORD_PRECISION), round(lng, COORD_PRECISION))


def clamp_span(start: date, end: date, today: date | None = None) -> tuple[date, date] | None:
    """Narrow [start, end] to the days Open-Meteo's free forecast covers, or
    None when none of it is in range.

    Clamping rather than rejecting is what lets a trip already under way show
    the rest of its days, and a long stay show its first sixteen. Past days are
    dropped: the API would serve them, but a trip's history is not a forecast."""
    today = today or date.today()
    lo = max(start, today)
    hi = min(end, today + timedelta(days=FORECAST_HORIZON_DAYS))
    return (lo, hi) if lo <= hi else None


def _parse(payload: object) -> list[Day]:
    """Pull the daily arrays out of an Open-Meteo response.

    Anything missing or misshapen yields fewer days rather than an exception:
    the arrays are parallel, so a short one simply ends the zip. A day without a
    weather code is dropped, since the code is what the UI renders."""
    if not isinstance(payload, dict):
        return []
    daily = payload.get("daily")
    if not isinstance(daily, dict):
        return []
    times = daily.get("time") or []
    codes = daily.get("weather_code") or []
    maxs = daily.get("temperature_2m_max") or []
    mins = daily.get("temperature_2m_min") or []
    precips = daily.get("precipitation_sum") or []
    probs = daily.get("precipitation_probability_max") or []

    def at(seq: object, i: int) -> object:
        if isinstance(seq, list) and i < len(seq):
            return seq[i]
        return None

    out: list[Day] = []
    for i, stamp in enumerate(times):
        code = at(codes, i)
        if code is None:
            continue
        try:
            day = date.fromisoformat(str(stamp))
            parsed_code = int(code)
        except (TypeError, ValueError):
            continue
        out.append(Day(
            date=day,
            code=parsed_code,
            temp_max_c=_as_float(at(maxs, i)),
            temp_min_c=_as_float(at(mins, i)),
            precip_mm=_as_float(at(precips, i)),
            precip_prob=_as_int(at(probs, i)),
        ))
    return out


def _as_float(value: object) -> float | None:
    try:
        return None if value is None else float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _as_int(value: object) -> int | None:
    try:
        return None if value is None else int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


async def forecast(
    lat: float,
    lng: float,
    start: date,
    end: date,
    *,
    client: httpx.AsyncClient | None = None,
) -> list[Day]:
    """Daily forecast for one point over [start, end], inclusive.

    Returns [] on any upstream failure, on an unparseable body, and for a span
    that starts beyond the forecast horizon."""
    if end < start:
        return []
    lat_r, lng_r = round_point(lat, lng)
    key = (lat_r, lng_r, start.isoformat(), end.isoformat())

    now = time.monotonic()
    hit = _cache.get(key)
    if hit and hit[0] > now:
        return list(hit[1])

    owns = client is None
    client = client or httpx.AsyncClient(timeout=10.0)
    try:
        resp = await client.get(OPEN_METEO_URL, params={
            "latitude": lat_r,
            "longitude": lng_r,
            "daily": DAILY_FIELDS,
            "timezone": "auto",
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
        })
        resp.raise_for_status()
        data = resp.json()
    except (httpx.HTTPError, ValueError):
        return []
    finally:
        if owns:
            await client.aclose()

    days = _parse(data)
    _prune(now)
    _cache[key] = (now + CACHE_TTL_SECONDS, days)
    return list(days)

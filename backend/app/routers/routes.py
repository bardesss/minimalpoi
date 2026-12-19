import asyncio
import json
import queue as _queue
import secrets
import time
from collections.abc import Iterable
from datetime import date
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from .. import attachments as att
from .. import db
from .. import weather as wx
from ..deps import CurrentUser, CurrentUserNoSession, SessionDep, _authenticate, is_team_member
from ..models import (
    POI,
    NodeRole,
    Role,
    Route,
    RouteAttachment,
    RouteLeg,
    RouteNode,
    RouteNodeKind,
    RouteShare,
    Team,
    User,
    get_or_create_settings,
    utcnow,
)
from ..patching import apply_patch, required_fields
from ..ratelimit import GOOGLE_LIMIT, UPLOAD_LIMIT, WEATHER_LIMIT, WRITE_LIMIT, limiter, user_or_ip
from ..routes_export import route_to_geojson, route_to_gpx, route_to_kml
from ..routing.days import group_nodes_by_day
from ..routing.events import RouteEventHub, route_hub
from ..routing.service import derive, legs_for, ordered_nodes, recompute_legs
from ..schemas import (
    DayForecast,
    RouteAttachmentRead,
    RouteCreate,
    RouteDetail,
    RouteLegRead,
    RouteNodeCreate,
    RouteNodeRead,
    RouteNodeUpdate,
    RouteSummary,
    RouteUpdate,
    RouteWeather,
    ShareInfo,
    ShareSettingsUpdate,
)
from ..security import hash_password

router = APIRouter(prefix="/api/routes", tags=["routes"])


def require_routes_enabled(session: SessionDep) -> None:
    if not get_or_create_settings(session).routes_enabled:
        raise HTTPException(status_code=404, detail="Not found")


Gate = Depends(require_routes_enabled)


def require_routes_enabled_no_session() -> None:
    """Gate for long-lived responses (SSE): checks in its own short session so
    no pooled connection is held for the life of the stream."""
    with Session(db.engine) as session:
        require_routes_enabled(session)


GateNoSession = Depends(require_routes_enabled_no_session)


def _username(session, user_id: int) -> str:
    u = session.get(User, user_id)
    return u.username if u else "(deleted)"


def _stop_count(nodes) -> int:
    return sum(1 for n in nodes if n.role is None)


def _summary(session, route: Route, *, user_names=None, team_names=None) -> RouteSummary:
    # user_names/team_names let a listing preload every name in one query each;
    # None keeps the single-route path resolving them per call.
    nodes = ordered_nodes(session, route.id)
    d = derive(nodes, legs_for(session, route.id), route.start_date)
    if user_names is not None:
        owner = user_names.get(route.created_by, "(deleted)")
    else:
        owner = _username(session, route.created_by)
    if team_names is not None:
        team = team_names.get(route.team_id)
    else:
        team = _team_name(session, route.team_id)
    return RouteSummary(
        id=route.id, name=route.name, start_date=route.start_date,
        end_date=route.end_date, round_trip=route.round_trip, scheduled_end_date=d["end_date"],
        node_count=len(nodes), stop_count=_stop_count(nodes), created_by=route.created_by,
        owner_username=owner,
        team_id=route.team_id, team_name=team,
    )


def _detail(session, route: Route, user: User, request: Request | None = None) -> RouteDetail:
    nodes = ordered_nodes(session, route.id)
    legs = legs_for(session, route.id)
    d = derive(nodes, legs, route.start_date)
    node_reads = []
    for n in nodes:
        extra = d["stays"].get(n.id, {})
        node_reads.append(RouteNodeRead(
            id=n.id, kind=n.kind, role=n.role, position=n.position, nights=n.nights, notes=n.notes,
            poi_id=n.poi_id, name=n.name, lat=n.lat, lng=n.lng, day_offset=n.day_offset, **extra,
        ))
    # Attachments (tickets/confirmations) can carry personal data, so they are
    # scoped to the route's team — visible only to the owner, its team, and
    # admins — unlike the otherwise shared route metadata.
    can_edit = _can_edit_route(session, route, user)
    attachments = session.exec(
        select(RouteAttachment).where(RouteAttachment.route_id == route.id).order_by(RouteAttachment.uploaded_at)
    ).all() if can_edit else []
    share = _share_of(session, route.id) if can_edit else None
    return RouteDetail(
        id=route.id, name=route.name, start_date=route.start_date,
        end_date=route.end_date, round_trip=route.round_trip, scheduled_end_date=d["end_date"],
        node_count=len(nodes), stop_count=_stop_count(nodes), created_by=route.created_by,
        owner_username=_username(session, route.created_by),
        team_id=route.team_id, team_name=_team_name(session, route.team_id),
        can_edit=can_edit,
        nodes=node_reads,
        legs=[RouteLegRead(from_node_id=l.from_node_id, to_node_id=l.to_node_id,
                           distance_m=l.distance_m, duration_s=l.duration_s, source=l.source,
                           geometry=l.geometry)
              for l in legs],
        attachments=[_attach_read(a) for a in attachments],
        total_distance_m=d["totals"]["distance_m"], total_duration_s=d["totals"]["duration_s"],
        share=_share_info(request, share) if share else None,
    )


def _detail_and_publish(request: Request, session, route: Route, user: User) -> RouteDetail:
    """Build the route detail (returned to the caller unchanged) and broadcast a
    copy to live subscribers. The broadcast copy drops attachments (team-private)
    and share (the live public-access token, whose visibility follows the
    subscriber's own can_edit — unknown to the hub) — its can_edit is ignored
    by clients, which keep their own."""
    detail = _detail(session, route, user, request)
    hub = route_hub(request)
    if hub is not None:
        payload = detail.model_dump(mode="json")
        payload["attachments"] = []
        payload["share"] = None
        hub.publish(route.id, {
            "type": "update",
            "client_id": request.headers.get("X-Route-Client"),
            "route": payload,
        })
    return detail


def _publish_files_changed(request: Request, route_id: int) -> None:
    """Tell live subscribers to fetch the route again because its files changed.
    Any signed-in user can subscribe and files are team-private, so the event
    says nothing about them; the fetch decides what each viewer may see."""
    hub = route_hub(request)
    if hub is not None:
        hub.publish(route_id, {
            "type": "files",
            "client_id": request.headers.get("X-Route-Client"),
            "route": None,
        })


KnownFiles = Annotated[str | None, Query(
    pattern=r"^(\d{1,18}(,\d{1,18})*)?$",
    description="Ids of the files the caller knows will be deleted along, separated by commas; "
                "empty for none. With any other file present nothing is deleted and the answer is 409. "
                "Leave it out to delete without this check.",
)]


def _assert_files_known(files: Iterable[RouteAttachment], known_files: str | None) -> None:
    """Refuse (409) when a file would be deleted that the caller has not seen.

    The check holds because uploads and the deletes that call this are all
    `async def` in a single process: without an `await` between this check and the
    commit, no upload can come in between."""
    if known_files is None:
        return
    known = {int(i) for i in known_files.split(",") if i}
    if any(a.id not in known for a in files):
        raise HTTPException(
            status_code=409, detail="It has a file you have not seen yet. Look at its files and try again.")


def _get_route_or_404(session, route_id: int) -> Route:
    route = session.get(Route, route_id)
    if not route:
        raise HTTPException(status_code=404, detail="Not found")
    return route


def _validate_dates(start: "date", end: "date | None") -> None:
    if end is not None and end < start:
        raise HTTPException(status_code=422, detail="end_date is before start_date")


def _team_name(session, team_id: int | None) -> str | None:
    if team_id is None:
        return None
    team = session.get(Team, team_id)
    return team.name if team else None


def _assert_can_assign_team(session, team_id: int, user: User) -> None:
    """Assigning a route to a team requires the setter to belong to it; admins may assign to any."""
    if session.get(Team, team_id) is None:
        raise HTTPException(status_code=400, detail="Unknown team_id")
    if user.role != Role.ADMIN and not is_team_member(session, team_id, user.id):
        raise HTTPException(status_code=403, detail="Not a member of that team")


def _can_edit_route(session, route: Route, user: User) -> bool:
    if user.role == Role.ADMIN or route.created_by == user.id:
        return True
    return route.team_id is not None and is_team_member(session, route.team_id, user.id)


def require_route_editor(session, route: Route, user: User) -> None:
    if not _can_edit_route(session, route, user):
        raise HTTPException(status_code=403, detail="Not allowed")


def _share_url(request: Request | None, token: str) -> str:
    # request.base_url respects proxy scheme/host once --proxy-headers is on (Part B).
    # When no request is available (e.g. building RouteDetail without one),
    # fall back to a relative URL.
    if request is None:
        return f"/s/{token}"
    return f"{str(request.base_url).rstrip('/')}/s/{token}"


def _share_of(session, route_id: int) -> RouteShare | None:
    return session.exec(select(RouteShare).where(RouteShare.route_id == route_id)).first()


def _share_info(request: Request | None, share: RouteShare) -> ShareInfo:
    return ShareInfo(token=share.token, url=_share_url(request, share.token),
                     expires_at=share.expires_at, password_set=share.password_hash is not None)


def _assert_can_edit(session, route: Route, user: User) -> None:
    if not _can_edit_route(session, route, user):
        raise HTTPException(status_code=403, detail="Not allowed")


@router.get("", response_model=list[RouteSummary], dependencies=[Gate])
def list_routes(session: SessionDep, _: CurrentUser) -> list[RouteSummary]:
    routes = session.exec(select(Route).order_by(Route.created_at.desc())).all()
    # Two batched IN lookups instead of a session.get() per route for owner + team.
    user_ids = {r.created_by for r in routes}
    team_ids = {r.team_id for r in routes if r.team_id is not None}
    user_names = {
        u.id: u.username for u in session.exec(select(User).where(User.id.in_(user_ids))).all()
    } if user_ids else {}
    team_names = {
        t.id: t.name for t in session.exec(select(Team).where(Team.id.in_(team_ids))).all()
    } if team_ids else {}
    return [_summary(session, r, user_names=user_names, team_names=team_names) for r in routes]


@router.post("", response_model=RouteDetail, status_code=status.HTTP_201_CREATED, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
def create_route(request: Request, body: RouteCreate, session: SessionDep, user: CurrentUser) -> RouteDetail:
    _validate_dates(body.start_date, body.end_date)
    if body.team_id is not None:
        _assert_can_assign_team(session, body.team_id, user)
    route = Route(name=body.name, start_date=body.start_date, end_date=body.end_date,
                  round_trip=body.round_trip, team_id=body.team_id, created_by=user.id)
    session.add(route)
    session.commit()
    session.refresh(route)
    return _detail_and_publish(request, session, route, user)


@router.get("/{route_id}", response_model=RouteDetail, dependencies=[Gate])
def get_route(route_id: int, session: SessionDep, user: CurrentUser) -> RouteDetail:
    return _detail(session, _get_route_or_404(session, route_id), user)


def require_weather_enabled(session: SessionDep) -> None:
    """Weather is a second opt-in on top of the Route module, because it is the
    one feature that talks to a third party. Off, the endpoint 404s rather than
    merely being hidden in the client."""
    if not get_or_create_settings(session).weather_enabled:
        raise HTTPException(status_code=404, detail="Not found")


WeatherGate = Depends(require_weather_enabled)


@router.get("/{route_id}/weather", response_model=RouteWeather, dependencies=[Gate, WeatherGate])
@limiter.limit(WEATHER_LIMIT, key_func=user_or_ip)
async def route_weather(route_id: int, request: Request, session: SessionDep,
                        user: CurrentUser) -> RouteWeather:
    """Per-day forecast for the route, each day at its first stop.

    group_nodes_by_day() is the backend's half of the frontend's
    groupNodesByDay(), and the two must stay in step (see routing/days.py). Each
    day is forecast where it is spent: at its first stop, or at the stay it
    belongs to when the day has no stop of its own. That reaches days no night
    covers, which the per-stay version left empty, and gives a day spent driving
    its own weather instead of the previous night's.

    Days sharing a rounded coordinate are fetched in one call spanning their
    first to their last date, so a week at one hotel and a day that returns to
    an earlier town cost one request between them. The worst case is one request
    per distinct rounded coordinate, which the horizon caps at
    FORECAST_HORIZON_DAYS + 1 however long the route is.
    """
    route = _get_route_or_404(session, route_id)
    nodes = ordered_nodes(session, route.id)

    # Dates first, in order, so the request batches below are deterministic.
    points: dict[date, tuple[float, float]] = {}
    for group in group_nodes_by_day(nodes, route.start_date):
        point = group.point()
        if point is None:
            continue            # no stop and no stay: nothing to forecast at
        if wx.clamp_span(group.day, group.day) is None:
            continue            # already past, or beyond the forecast horizon
        points[group.day] = wx.round_point(*point)

    batches: dict[tuple[float, float], list[date]] = {}
    for day in sorted(points):
        batches.setdefault(points[day], []).append(day)

    # One request per rounded coordinate, spanning its first to its last day.
    # clamp_span is a no-op here (every day in the batch already passed it) and
    # is applied anyway so the horizon is enforced in exactly one place.
    spans: list[tuple[tuple[float, float], set[date], tuple[date, date]]] = []
    for point, days in batches.items():
        window = wx.clamp_span(days[0], days[-1])
        if window is not None:
            spans.append((point, set(days), window))

    if not spans:
        return RouteWeather(days=[])

    client = httpx.AsyncClient(timeout=10.0)
    try:
        results = await asyncio.gather(*(
            wx.forecast(point[0], point[1], window[0], window[1], client=client)
            for point, _days, window in spans
        ))
    finally:
        await client.aclose()

    # A batch's span can cover dates that belong to another coordinate, so only
    # the days the batch was asked for are kept. Each date belongs to one batch,
    # and keying by date means an odd upstream body still cannot produce two
    # entries for one day.
    by_date: dict[date, DayForecast] = {}
    for (_point, days, _window), forecast_days in zip(spans, results):
        for day in forecast_days:
            if day.date in days:
                by_date[day.date] = DayForecast(
                    date=day.date, code=day.code,
                    temp_max_c=day.temp_max_c, temp_min_c=day.temp_min_c,
                    precip_mm=day.precip_mm, precip_prob=day.precip_prob,
                )
    return RouteWeather(days=[by_date[d] for d in sorted(by_date)])


# SSE loop timing: poll the queue every SSE_POLL_SECONDS and send a keepalive
# after SSE_KEEPALIVE_TICKS idle polls (20 s). Access is re-checked before any
# frame once SSE_RECHECK_SECONDS of wall-clock time have passed since the last
# check, so a busy route (events resetting the idle count) is re-checked too.
SSE_POLL_SECONDS = 0.25
SSE_KEEPALIVE_TICKS = 80
SSE_RECHECK_SECONDS = 20.0


def _stream_guard(route_id: int, access_token: str | None, authorization: str | None):
    """An async check that the stream's caller may still watch the route: the
    cookie or bearer token still authenticates (not logged out, disabled,
    password-changed or revoked), routes are still enabled and the route still
    exists. Runs in a short session off the event loop."""
    def check() -> bool:
        with Session(db.engine) as session:
            try:
                _authenticate(session, access_token, authorization)
                require_routes_enabled(session)
                _get_route_or_404(session, route_id)
            except HTTPException:
                return False
        return True

    async def still_allowed() -> bool:
        return await run_in_threadpool(check)

    return still_allowed


async def _route_event_stream(request: Request, hub: RouteEventHub, route_id: int, still_allowed=None):
    """Async generator behind the SSE endpoint. Module-level (not a closure) so
    it can be driven directly in tests: this repo's sync TestClient drains the
    whole ASGI response before returning, which would hang on an infinite stream.
    `still_allowed` (see _stream_guard) is re-checked before any frame once
    SSE_RECHECK_SECONDS have passed since the last check; the stream ends once
    it fails."""
    q = hub.subscribe(route_id)
    last_check = time.monotonic()

    async def allowed() -> bool:
        nonlocal last_check
        if still_allowed is None or time.monotonic() - last_check < SSE_RECHECK_SECONDS:
            return True
        last_check = time.monotonic()
        return await still_allowed()

    try:
        yield ": connected\n\n"
        idle = 0
        while True:
            if await request.is_disconnected():
                break
            try:
                event = q.get_nowait()
            except _queue.Empty:
                event = None
            if event is not None:
                if not await allowed():
                    break
                yield "data: " + json.dumps(event) + "\n\n"
                idle = 0
                continue
            await asyncio.sleep(SSE_POLL_SECONDS)
            idle += 1
            if idle >= SSE_KEEPALIVE_TICKS:
                if not await allowed():
                    break
                yield ": keepalive\n\n"
                idle = 0
    finally:
        hub.unsubscribe(route_id, q)


@router.get("/{route_id}/events", dependencies=[GateNoSession])
async def route_events(route_id: int, request: Request, _: CurrentUserNoSession):
    """SSE stream of live route updates. Readable by any authenticated user
    (mirrors get_route). Emits JSON envelopes: {type, client_id, route}.

    Takes no SessionDep: a yield dependency is torn down only after the response
    ends, so each open stream would pin a pooled DB connection. Every DB check
    here uses a short session that closes before streaming starts."""
    with Session(db.engine) as session:
        _get_route_or_404(session, route_id)
    hub = route_hub(request)
    if hub is None:
        raise HTTPException(status_code=503, detail="Live updates unavailable")
    return StreamingResponse(
        _route_event_stream(request, hub, route_id, _stream_guard(
            route_id, request.cookies.get("access_token"), request.headers.get("authorization"))),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


@router.get("/{route_id}/export", dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
def export_route(route_id: int, request: Request, session: SessionDep, _: CurrentUser, format: str = "geojson"):
    """Any member may read — a route is a shared collection, so no owner check.
    `format` selects GeoJSON (default), GPX, or KML."""
    route = _get_route_or_404(session, route_id)
    nodes = ordered_nodes(session, route_id)
    if format == "gpx":
        return Response(content=route_to_gpx(route.name, nodes), media_type="application/gpx+xml")
    if format == "kml":
        return Response(content=route_to_kml(route.name, nodes), media_type="application/vnd.google-earth.kml+xml")
    if format != "geojson":
        raise HTTPException(status_code=400, detail="Unknown format (use geojson, gpx, or kml)")
    return route_to_geojson(route.name, nodes)


@router.patch("/{route_id}", response_model=RouteDetail, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
async def update_route(route_id: int, request: Request, body: RouteUpdate, session: SessionDep, user: CurrentUser) -> RouteDetail:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    data = body.model_dump(exclude_unset=True)
    _validate_dates(
        data.get("start_date", route.start_date),
        data.get("end_date", route.end_date),
    )
    if "team_id" in data and data["team_id"] != route.team_id:
        if route.created_by != user.id and user.role != Role.ADMIN:
            raise HTTPException(status_code=403, detail="Only the owner or an admin can change the team")
        if data["team_id"] is not None:
            _assert_can_assign_team(session, data["team_id"], user)
    apply_patch(route, data, non_nullable=required_fields(Route))
    route.updated_at = utcnow()
    session.add(route)
    session.commit()
    if "round_trip" in data:
        session.refresh(route)
        _sync_round_trip(session, route)
        await recompute_legs(session, route_id)
    session.refresh(route)
    return _detail_and_publish(request, session, route, user)


@router.delete("/{route_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
async def delete_route(route_id: int, request: Request, session: SessionDep, user: CurrentUser,
                       known_files: KnownFiles = None) -> Response:
    # `async` without an await on purpose: see _assert_files_known.
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    files = session.exec(select(RouteAttachment).where(RouteAttachment.route_id == route_id)).all()
    _assert_files_known(files, known_files)
    # Explicit child cleanup (no DB-level cascade configured on these tables).
    for a in files:
        att.remove(a.stored_filename)
        session.delete(a)
    for model in (RouteLeg, RouteNode):
        for row in session.exec(select(model).where(model.route_id == route_id)).all():
            session.delete(row)
    share = _share_of(session, route_id)
    if share is not None:
        session.delete(share)
    session.delete(route)
    session.commit()
    hub = route_hub(request)
    if hub is not None:
        hub.publish(route_id, {
            "type": "deleted",
            "client_id": request.headers.get("X-Route-Client"),
            "route": None,
        })
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{route_id}/share", response_model=ShareInfo, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
def put_share(route_id: int, body: ShareSettingsUpdate, request: Request,
              session: SessionDep, user: CurrentUser) -> ShareInfo:
    """Create-or-update the route's single public share link (upsert)."""
    route = _get_route_or_404(session, route_id)
    _assert_can_edit(session, route, user)
    share = _share_of(session, route_id)
    if share is None:
        share = RouteShare(token=secrets.token_urlsafe(32), route_id=route_id, created_by=user.id)
        session.add(share)
    if "expires_at" in body.model_fields_set:
        share.expires_at = body.expires_at
    if body.remove_password:
        share.password_hash = None
    elif body.password:
        share.password_hash = hash_password(body.password)
    session.commit()
    session.refresh(share)
    return _share_info(request, share)


@router.post("/{route_id}/share/regenerate", response_model=ShareInfo, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
def regenerate_share(route_id: int, request: Request, session: SessionDep, user: CurrentUser) -> ShareInfo:
    """Rotate the share token, invalidating any previously distributed link."""
    route = _get_route_or_404(session, route_id)
    _assert_can_edit(session, route, user)
    share = _share_of(session, route_id)
    if share is None:
        raise HTTPException(status_code=404, detail="Not shared")
    share.token = secrets.token_urlsafe(32)
    session.commit()
    session.refresh(share)
    return _share_info(request, share)


@router.delete("/{route_id}/share", status_code=204, dependencies=[Gate])
def delete_share(route_id: int, session: SessionDep, user: CurrentUser) -> None:
    """Revoke the route's public share link."""
    route = _get_route_or_404(session, route_id)
    _assert_can_edit(session, route, user)
    share = _share_of(session, route_id)
    if share is not None:
        session.delete(share)
        session.commit()


def _next_position(session, route_id: int) -> float:
    """Append after the last MIDDLE node. Role nodes (start/end) are pinned by
    rank in ordered_nodes and must NOT drive the append position, or a pinned
    end would push new nodes past it / into position collisions."""
    positions = [
        n.position for n in session.exec(
            select(RouteNode).where(RouteNode.route_id == route_id, RouteNode.role.is_(None))
        ).all()
    ]
    return (max(positions) + 1.0) if positions else 1.0


def _sync_round_trip(session, route: Route, *, retry: bool = True) -> None:
    """Keep an end node mirroring the start place while round_trip is on. No-op
    when round_trip is off or there is no start yet. Idempotent. If a
    concurrent request created the end first (unique role index), re-read and
    mirror onto that one."""
    if not route.round_trip:
        return
    nodes = session.exec(select(RouteNode).where(RouteNode.route_id == route.id)).all()
    start = next((n for n in nodes if n.role == NodeRole.START), None)
    if start is None:
        return
    end = next((n for n in nodes if n.role == NodeRole.END), None)
    if end is None:
        end = RouteNode(route_id=route.id, kind=RouteNodeKind.STOP, role=NodeRole.END,
                        position=_next_position(session, route.id), name=start.name, lat=start.lat, lng=start.lng)
    end.poi_id = start.poi_id
    end.name = start.name
    end.lat = start.lat
    end.lng = start.lng
    session.add(end)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        if not retry:
            raise
        _sync_round_trip(session, route, retry=False)


def _resolve_location(session, body: RouteNodeCreate | RouteNodeUpdate,
                      existing: RouteNode | None = None) -> tuple[int | None, str, float, float]:
    """A node is either a POI reference (snapshot its name/lat/lng) or an ad-hoc
    point (name+lat+lng required). On an update, fields the body omits are taken
    from the existing node, so a partial edit (e.g. a rename) is valid."""
    if body.poi_id is not None:
        poi = session.get(POI, body.poi_id)
        if not poi:
            raise HTTPException(status_code=400, detail="Unknown poi_id")
        return poi.id, poi.name, poi.lat, poi.lng
    name, lat, lng = body.name, body.lat, body.lng
    if existing is not None:
        name = name or existing.name
        lat = existing.lat if lat is None else lat
        lng = existing.lng if lng is None else lng
    if name and lat is not None and lng is not None:
        return None, name, lat, lng
    raise HTTPException(status_code=400, detail="Provide poi_id or name+lat+lng")


@router.post("/{route_id}/nodes", response_model=RouteDetail, status_code=status.HTTP_201_CREATED, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
async def add_node(route_id: int, request: Request, body: RouteNodeCreate, session: SessionDep, user: CurrentUser) -> RouteDetail:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    if body.role is not None:
        exists = session.exec(
            select(RouteNode).where(RouteNode.route_id == route_id, RouteNode.role == body.role)
        ).first()
        if exists:
            raise HTTPException(status_code=409, detail=f"Route already has a {body.role.value}")
    poi_id, name, lat, lng = _resolve_location(session, body)
    # A start/end place is always a single point: coerce to a stop, drop nights.
    kind = RouteNodeKind.STOP if body.role is not None else body.kind
    node = RouteNode(
        route_id=route_id, kind=kind, role=body.role, poi_id=poi_id, name=name, lat=lat, lng=lng,
        nights=body.nights if kind.value == "stay" else None,
        day_offset=body.day_offset if kind.value == "stop" and body.role is None else None,
        notes=body.notes,
        position=body.position if body.position is not None else _next_position(session, route_id),
    )
    session.add(node)
    try:
        session.commit()
    except IntegrityError:
        # Lost a race: a concurrent add of the same start/end role, or (Postgres)
        # a foreign key, e.g. the POI was deleted meanwhile.
        session.rollback()
        detail = (f"Route already has a {body.role.value}" if body.role is not None
                  else "The route changed meanwhile; reload and try again")
        raise HTTPException(status_code=409, detail=detail) from None
    _sync_round_trip(session, route)
    await recompute_legs(session, route_id)
    return _detail_and_publish(request, session, route, user)


@router.patch("/{route_id}/nodes/{node_id}", response_model=RouteDetail, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
async def update_node(route_id: int, node_id: int, request: Request, body: RouteNodeUpdate, session: SessionDep, user: CurrentUser) -> RouteDetail:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    node = session.get(RouteNode, node_id)
    if not node or node.route_id != route_id:
        raise HTTPException(status_code=404, detail="Not found")
    data = body.model_dump(exclude_unset=True)
    # A location change (poi_id, or name+lat+lng) re-resolves the point and is set
    # atomically; nights/notes/position/day_offset keep the generic path.
    location_keys = {"poi_id", "name", "lat", "lng"}
    if location_keys & data.keys() == {"name"}:
        # A rename keeps the point, so it keeps its POI link too.
        node.name = data.pop("name") or node.name
    elif location_keys & data.keys():
        poi_id, name, lat, lng = _resolve_location(session, body, node)
        node.poi_id, node.name, node.lat, node.lng = poi_id, name, lat, lng
        for k in location_keys:
            data.pop(k, None)
    apply_patch(node, data, non_nullable=required_fields(RouteNode))
    session.add(node)
    session.commit()
    _sync_round_trip(session, route)  # relocating the start re-mirrors the end
    await recompute_legs(session, route_id)  # position/location may change the order
    return _detail_and_publish(request, session, route, user)


@router.delete("/{route_id}/nodes/{node_id}", response_model=RouteDetail, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
async def delete_node(route_id: int, node_id: int, request: Request, session: SessionDep, user: CurrentUser,
                      known_files: KnownFiles = None) -> RouteDetail:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    node = session.get(RouteNode, node_id)
    if not node or node.route_id != route_id:
        raise HTTPException(status_code=404, detail="Not found")
    files = session.exec(select(RouteAttachment).where(RouteAttachment.node_id == node_id)).all()
    _assert_files_known(files, known_files)
    # Clean up attachments scoped to this node (no DB-level cascade configured).
    for a in files:
        att.remove(a.stored_filename)
        session.delete(a)
    session.delete(node)
    session.commit()
    _sync_round_trip(session, route)
    await recompute_legs(session, route_id)
    return _detail_and_publish(request, session, route, user)


@router.post("/{route_id}/recompute", response_model=RouteDetail, dependencies=[Gate])
@limiter.limit(GOOGLE_LIMIT, key_func=user_or_ip)
async def recompute_route(route_id: int, request: Request, session: SessionDep, user: CurrentUser) -> RouteDetail:
    """Manual refresh — re-runs leg computation (may hit paid Google Directions
    calls), hence the tighter GOOGLE_LIMIT instead of WRITE_LIMIT."""
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    await recompute_legs(session, route_id)
    return _detail_and_publish(request, session, route, user)


def _attach_read(a: RouteAttachment) -> RouteAttachmentRead:
    return RouteAttachmentRead(
        id=a.id, route_id=a.route_id, node_id=a.node_id, filename=a.filename,
        content_type=a.content_type, size=a.size, uploaded_by=a.uploaded_by, uploaded_at=a.uploaded_at,
    )


@router.post("/{route_id}/attachments", response_model=RouteAttachmentRead, status_code=201, dependencies=[Gate])
@limiter.limit(UPLOAD_LIMIT, key_func=user_or_ip)
async def upload_attachment(route_id: int, request: Request, session: SessionDep, user: CurrentUser,
                            file: UploadFile = File(...), node_id: int = Form(...)) -> RouteAttachmentRead:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    # Read at most one byte past the limit so an oversized upload is rejected
    # without ever buffering the whole (potentially multi-GB) body in memory.
    data = await file.read(att.MAX_ATTACHMENT_BYTES + 1)
    if len(data) > att.MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    mime = att.sniff(data)
    if mime is None:
        raise HTTPException(status_code=415, detail="Unsupported file (PDF, PNG, JPEG, WebP only)")
    node = session.get(RouteNode, node_id)
    if not node or node.route_id != route_id:
        raise HTTPException(status_code=400, detail="This stop is no longer in the route")
    stored = att.save(data, att.ALLOWED[mime])
    row = RouteAttachment(route_id=route_id, node_id=node_id, filename=file.filename or "file",
                          stored_filename=stored, content_type=mime, size=len(data), uploaded_by=user.id)
    session.add(row)
    session.commit()
    session.refresh(row)
    _publish_files_changed(request, route_id)
    return _attach_read(row)


@router.get("/{route_id}/attachments/{aid}", dependencies=[Gate])
def download_attachment(route_id: int, aid: int, session: SessionDep, user: CurrentUser):
    """Attachments are team-scoped: only the owner, the route's team, and admins
    may download them."""
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    row = session.get(RouteAttachment, aid)
    if not row or row.route_id != route_id:
        raise HTTPException(status_code=404, detail="Not found")
    path = att.attachments_dir() / row.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(str(path), media_type=row.content_type, filename=row.filename)


@router.delete("/{route_id}/attachments/{aid}", status_code=204, dependencies=[Gate])
@limiter.limit(WRITE_LIMIT, key_func=user_or_ip)
def delete_attachment(route_id: int, aid: int, request: Request, session: SessionDep, user: CurrentUser) -> Response:
    route = _get_route_or_404(session, route_id)
    require_route_editor(session, route, user)
    row = session.get(RouteAttachment, aid)
    if not row or row.route_id != route_id:
        raise HTTPException(status_code=404, detail="Not found")
    att.remove(row.stored_filename)
    session.delete(row)
    session.commit()
    _publish_files_changed(request, route_id)
    return Response(status_code=204)

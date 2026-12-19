from datetime import date, datetime, timezone
from enum import Enum

from sqlalchemy import JSON, Column, Index, UniqueConstraint, text
from sqlmodel import Field, SQLModel, select

from .colors import DEFAULT_CATEGORY_COLOR


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """Return `value` as an aware UTC datetime, reading a naive one as UTC.

    Datetime columns only accept aware values, but naive ones still arrive
    from API clients that omit the offset and from backups exported before
    timestamps were stored timezone-aware."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class Role(str, Enum):
    ADMIN = "admin"
    MEMBER = "member"


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True)
    password_hash: str
    role: Role = Field(default=Role.MEMBER)
    preferred_team_id: int | None = Field(default=None)
    disabled: bool = Field(default=False)
    # Bumped on password / role change to invalidate previously issued tokens
    # (their embedded `tv` no longer matches). The supported way to revoke a
    # leaked session is to reset the password.
    token_version: int = Field(default=0)
    # Bumped on logout to invalidate every login cookie of this user (their
    # embedded `sv` no longer matches). Cookie-only: API tokens ignore it.
    session_version: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow)


class ApiToken(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True, ondelete="CASCADE")
    name: str
    # sha256 hex of the full token; the plaintext is never stored.
    token_hash: str = Field(unique=True, index=True)
    prefix: str  # non-secret display id, e.g. "ab12cd34"
    # Snapshot of User.token_version at creation; a mismatch (password/role
    # change) invalidates the token, mirroring the login cookie.
    token_version: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow)
    last_used_at: datetime | None = Field(default=None)


class Team(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    created_by: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)


class TeamMember(SQLModel, table=True):
    team_id: int = Field(foreign_key="team.id", primary_key=True, ondelete="CASCADE")
    user_id: int = Field(foreign_key="user.id", primary_key=True, ondelete="CASCADE")


class Category(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    color: str = Field(default=DEFAULT_CATEGORY_COLOR)
    icon: str | None = Field(default=None)  # lucide icon name, MinimalPOI-local
    created_by: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)


class POI(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    address: str | None = Field(default=None)
    city: str | None = Field(default=None)
    country_code: str | None = Field(default=None)
    lat: float
    lng: float
    category_id: int | None = Field(default=None, index=True, foreign_key="category.id", ondelete="SET NULL")
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    notes: str | None = Field(default=None)
    phone: str | None = Field(default=None)
    email: str | None = Field(default=None)
    website: str | None = Field(default=None)
    image_url: str | None = Field(default=None)
    source_url: str | None = Field(default=None)
    created_by: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class RouteNodeKind(str, Enum):
    STAY = "stay"
    STOP = "stop"


class NodeRole(str, Enum):
    START = "start"
    END = "end"


class LegSource(str, Enum):
    GOOGLE = "google"
    ESTIMATE = "estimate"


class Route(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    start_date: date
    end_date: date | None = Field(default=None)
    round_trip: bool = Field(default=False)
    team_id: int | None = Field(default=None, foreign_key="team.id", ondelete="SET NULL")
    created_by: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class RouteNode(SQLModel, table=True):
    # At most one start and one end per route, enforced by the database so two
    # concurrent adds cannot both pass the app-level check.
    __table_args__ = (
        Index("uq_routenode_role", "route_id", "role", unique=True,
              sqlite_where=text("role IS NOT NULL"), postgresql_where=text("role IS NOT NULL")),
    )
    id: int | None = Field(default=None, primary_key=True)
    route_id: int = Field(foreign_key="route.id", index=True, ondelete="CASCADE")
    position: float  # fractional ordering key; insert between as (a+b)/2
    kind: RouteNodeKind
    role: NodeRole | None = Field(default=None)
    nights: int | None = Field(default=None)  # stays only
    day_offset: int | None = Field(default=None)  # stops only: day within base stay's span; None = departure day
    notes: str | None = Field(default=None)
    # Location: poi_id references a POI; name/lat/lng always hold a usable
    # snapshot so the node survives POI deletion.
    poi_id: int | None = Field(default=None, foreign_key="poi.id", ondelete="SET NULL")
    name: str
    lat: float
    lng: float


class RouteLeg(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    route_id: int = Field(foreign_key="route.id", index=True, ondelete="CASCADE")
    from_node_id: int = Field(foreign_key="routenode.id", ondelete="CASCADE")
    to_node_id: int = Field(foreign_key="routenode.id", ondelete="CASCADE")
    distance_m: int
    duration_s: int
    source: LegSource
    # Encoded polyline of the driving path (Google only); None for estimate legs.
    geometry: str | None = None
    computed_at: datetime = Field(default_factory=utcnow)


class RouteAttachment(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    route_id: int = Field(foreign_key="route.id", index=True, ondelete="CASCADE")
    node_id: int | None = Field(default=None, foreign_key="routenode.id", ondelete="SET NULL")
    filename: str          # original, for the download name
    stored_filename: str   # random on-disk name
    content_type: str
    size: int
    uploaded_by: int = Field(foreign_key="user.id")
    uploaded_at: datetime = Field(default_factory=utcnow)


class RouteShare(SQLModel, table=True):
    # `delete_route` explicitly deletes the share row itself (so the API stays
    # correct even without DB-level cascade), but route_id also carries a real
    # ON DELETE CASCADE for Postgres. In the same flush, the ORM's own delete
    # ordering between unrelated mapped classes (no relationship() is defined
    # here) isn't guaranteed relative to Route's delete, so Postgres may cascade
    # this row away before the ORM's explicit DELETE for it runs. That's a
    # harmless race (the row is gone either way) — silence the mismatch warning
    # rather than treat a 0-row DELETE as an error.
    __mapper_args__ = {"confirm_deleted_rows": False}

    id: int | None = Field(default=None, primary_key=True)
    token: str = Field(unique=True, index=True)
    route_id: int = Field(foreign_key="route.id", unique=True, index=True, ondelete="CASCADE")
    created_by: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime | None = Field(default=None)
    password_hash: str | None = Field(default=None)


class Visit(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("poi_id", "user_id", name="uq_visit_poi_user"),)
    id: int | None = Field(default=None, primary_key=True)
    poi_id: int = Field(foreign_key="poi.id", ondelete="CASCADE")
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE")
    team_id: int | None = Field(default=None, foreign_key="team.id", ondelete="SET NULL")
    rating: int | None = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)


class Comment(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    poi_id: int = Field(index=True, foreign_key="poi.id", ondelete="CASCADE")
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE")
    text: str
    created_at: datetime = Field(default_factory=utcnow)


class Settings(SQLModel, table=True):
    id: int | None = Field(default=1, primary_key=True)
    google_api_key_enc: str | None = Field(default=None)
    nominatim_url: str | None = Field(default="https://nominatim.openstreetmap.org")
    map_tile_url: str = Field(
        default="https://tiles.openfreemap.org/styles/positron"
    )
    # Credit shown for raster tiles. Empty means OpenStreetMap; vector styles
    # declare their own and ignore this. Plain text: the client escapes it.
    map_tile_attribution: str | None = Field(default=None)
    default_map_center_lat: float = Field(default=52.3676)
    default_map_center_lng: float = Field(default=4.9041)
    default_map_zoom: float = Field(default=11.0)
    # Set the `Secure` flag on the auth cookie. Default off so the app works
    # over plain HTTP on a LAN / offline; enable when running behind TLS.
    cookie_secure: bool = Field(default=False)
    # Opt-in Route module. When false, all /api/routes* endpoints 404 and the
    # client hides the Routes nav. NOT NULL with a scalar default so the
    # additive column backfill (db._add_missing_columns) can add it in place.
    routes_enabled: bool = Field(default=False)
    # Opt-in per-day weather on routes. When false, /api/routes/{id}/weather
    # 404s and nothing outbound is ever fetched. NOT NULL with a scalar default
    # so the additive column backfill (db._add_missing_columns) can add it in
    # place.
    weather_enabled: bool = Field(default=False)
    # Internal, not in the API: True once db._migrate_legacy_basemap has looked
    # at this row. Nullable on purpose: the additive column backfill then leaves
    # NULL on rows from before this column, while new rows start out True.
    legacy_basemap_checked: bool | None = Field(default=True)


DELETED_USERNAME = "__deleted_user__"
SYSTEM_USERNAMES = {DELETED_USERNAME}


def deleted_placeholder_user(session) -> "User":
    """The stand-in owner for content whose creator was deleted (keeps
    created_by NOT NULL and the content intact). Disabled, un-loginable."""
    user = session.exec(select(User).where(User.username == DELETED_USERNAME)).first()
    if user is None:
        user = User(username=DELETED_USERNAME, password_hash="!", role=Role.MEMBER, disabled=True)
        session.add(user)
        session.commit()
        session.refresh(user)
    return user


def get_or_create_settings(session) -> "Settings":
    row = session.get(Settings, 1)
    if row is None:
        row = Settings(id=1)
        session.add(row)
        session.commit()
        session.refresh(row)
    return row

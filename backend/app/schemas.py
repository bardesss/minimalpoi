from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BeforeValidator, StringConstraints, field_validator
from pydantic import Field as PField
from sqlmodel import Field, SQLModel

from .colors import DEFAULT_CATEGORY_COLOR, color_or_default, normalize_color
from .models import LegSource, NodeRole, Role, RouteNodeKind, as_utc


class StatusResponse(SQLModel):
    status: str


class VersionInfo(SQLModel):
    current: str
    latest: str | None
    update_available: bool


class ImageUploadResult(SQLModel):
    url: str


class RestoreResult(SQLModel):
    restored: dict[str, int]


# Request-side constraints only (Create/Update schemas). Read schemas stay
# unconstrained so rows stored before these limits existed remain readable.
Lat = Annotated[float, PField(ge=-90, le=90, allow_inf_nan=False)]
Lng = Annotated[float, PField(ge=-180, le=180, allow_inf_nan=False)]
Finite = Annotated[float, PField(allow_inf_nan=False)]
# Length limits, also used to clip enrichment drafts so they save as-is.
NAME_MAX = 200
TEXT_MAX = 10_000
URL_MAX = 2048
SHORT_TEXT_MAX = 200
ADDRESS_MAX = 1000
COUNTRY_CODE_MAX = 8
PHONE_MAX = 64
EMAIL_MAX = 320
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=NAME_MAX)]
Text = Annotated[str, StringConstraints(max_length=TEXT_MAX)]
Url = Annotated[str, StringConstraints(max_length=URL_MAX)]
Tag = Annotated[str, StringConstraints(max_length=50)]
Tags = Annotated[list[Tag], PField(max_length=50)]
ShortText = Annotated[str, StringConstraints(max_length=SHORT_TEXT_MAX)]
Address = Annotated[str, StringConstraints(max_length=ADDRESS_MAX)]
CountryCode = Annotated[str, StringConstraints(max_length=COUNTRY_CODE_MAX)]
Phone = Annotated[str, StringConstraints(max_length=PHONE_MAX)]
Email = Annotated[str, StringConstraints(max_length=EMAIL_MAX)]
Color = Annotated[str, AfterValidator(normalize_color)]


# Username is trimmed and must be non-blank. Password has a floor (basic
# strength) and a 72-char ceiling so bcrypt's 72-byte truncation can't silently
# drop characters. These apply when *setting* credentials, not when logging in.
Username = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
def _check_password_bytes(v: str) -> str:
    # bcrypt hashes at most 72 *bytes*; multibyte characters can exceed that
    # while still passing the 72-character ceiling.
    if len(v.encode()) > 72:
        raise ValueError("Password is too long (max 72 bytes)")
    return v


Password = Annotated[
    str, StringConstraints(min_length=8, max_length=72), AfterValidator(_check_password_bytes)
]


def normalize_username(v: str) -> str:
    return v.strip().lower()


class SetupStatus(SQLModel):
    needs_setup: bool


class Credentials(SQLModel):
    # Login: accept anything and answer 401 on mismatch (no policy leak).
    username: str
    password: str

    @field_validator("username")
    @classmethod
    def _normalize_username(cls, v: str) -> str:
        return normalize_username(v)


class Signup(SQLModel):
    username: Username
    password: Password

    @field_validator("username")
    @classmethod
    def _normalize_username(cls, v: str) -> str:
        return normalize_username(v)


class UserRead(SQLModel):
    id: int
    username: str
    role: Role
    preferred_team_id: int | None
    disabled: bool
    created_at: datetime


class UserCreate(SQLModel):
    username: Username
    password: Password
    role: Role = Role.MEMBER

    @field_validator("username")
    @classmethod
    def _normalize_username(cls, v: str) -> str:
        return normalize_username(v)


class UserUpdate(SQLModel):
    password: Password | None = None
    role: Role | None = None
    disabled: bool | None = None


class ApiTokenCreate(SQLModel):
    name: Name


class ApiTokenRead(SQLModel):
    id: int
    name: str
    prefix: str
    created_at: datetime
    last_used_at: datetime | None = None


class ApiTokenCreated(ApiTokenRead):
    # The full plaintext token — returned exactly once, at creation.
    token: str


class TeamCreate(SQLModel):
    name: Name
    member_ids: list[int] = []


class TeamRead(SQLModel):
    id: int
    name: str
    created_by: int
    member_ids: list[int] = []


class CategoryCreate(SQLModel):
    name: Name
    color: Color = DEFAULT_CATEGORY_COLOR
    icon: ShortText | None = None


class CategoryUpdate(SQLModel):
    name: Name | None = None
    color: Color | None = None
    icon: ShortText | None = None


class CategoryRead(SQLModel):
    id: int
    name: str
    # A row from before the check may hold any text; show it as the default colour.
    color: Annotated[str, BeforeValidator(color_or_default)]
    icon: str | None
    created_by: int


class POICreate(SQLModel):
    name: Name
    address: Address | None = None
    city: ShortText | None = None
    country_code: CountryCode | None = None
    lat: Lat
    lng: Lng
    category_id: int | None = None
    tags: Tags = []
    notes: Text | None = None
    phone: Phone | None = None
    email: Email | None = None
    website: Url | None = None
    image_url: Url | None = None
    source_url: Url | None = None


class POIUpdate(SQLModel):
    name: Name | None = None
    address: Address | None = None
    city: ShortText | None = None
    country_code: CountryCode | None = None
    lat: Lat | None = None
    lng: Lng | None = None
    category_id: int | None = None
    tags: Tags | None = None
    notes: Text | None = None
    phone: Phone | None = None
    email: Email | None = None
    website: Url | None = None
    image_url: Url | None = None
    source_url: Url | None = None


class POIRead(SQLModel):
    id: int
    name: str
    address: str | None
    city: str | None
    country_code: str | None
    lat: float
    lng: float
    category_id: int | None
    tags: list[str]
    notes: str | None
    phone: str | None
    email: str | None
    website: str | None
    image_url: str | None
    source_url: str | None
    created_by: int
    created_at: datetime
    updated_at: datetime
    # Aggregated across all users' visits; populated by the list endpoint only.
    avg_rating: float | None = None
    rating_count: int = 0


class DuplicateCheck(SQLModel):
    # Max only: the form may check before a name is typed.
    name: Annotated[str, StringConstraints(max_length=NAME_MAX)]
    lat: Lat | None = None
    lng: Lng | None = None
    source_url: Url | None = None


class DuplicateResult(SQLModel):
    duplicate_id: int | None


class VisitUpsert(SQLModel):
    team_id: int | None = None
    rating: int | None = Field(default=None, ge=1, le=5)


class VisitRead(SQLModel):
    poi_id: int
    user_id: int
    team_id: int | None
    rating: int | None
    # Filled by the POI visits list (so a rating-only reviewer has a name);
    # None elsewhere.
    username: str | None = None


class PreferredTeamUpdate(SQLModel):
    preferred_team_id: int | None = None


class CommentCreate(SQLModel):
    text: Text


class CommentUpdate(SQLModel):
    text: Text


class CommentRead(SQLModel):
    id: int
    poi_id: int
    user_id: int
    username: str
    text: str
    created_at: datetime


class MapSettingsRead(SQLModel):
    """Public, map-only view — safe for any logged-in member (no secret fields)."""
    map_tile_url: str
    map_tile_attribution: str | None
    default_map_center_lat: float
    default_map_center_lng: float
    default_map_zoom: float
    routes_enabled: bool
    weather_enabled: bool


class SettingsRead(SQLModel):
    google_api_key_set: bool
    nominatim_url: str | None
    map_tile_url: str
    map_tile_attribution: str | None
    default_map_center_lat: float
    default_map_center_lng: float
    default_map_zoom: float
    cookie_secure: bool
    routes_enabled: bool
    weather_enabled: bool


class SettingsUpdate(SQLModel):
    google_api_key: str | None = None
    nominatim_url: str | None = None
    map_tile_url: str | None = None
    map_tile_attribution: ShortText | None = None
    default_map_center_lat: Lat | None = None
    default_map_center_lng: Lng | None = None
    default_map_zoom: Finite | None = None
    cookie_secure: bool | None = None
    routes_enabled: bool | None = None
    weather_enabled: bool | None = None


class EnrichRequest(SQLModel):
    url: Url


class PlaceSearchResult(SQLModel):
    place_id: str
    name: str
    address: str | None = None
    lat: float | None = None
    lng: float | None = None
    source: Literal["google", "osm"] = "google"


class POIDraft(SQLModel):
    name: str | None = None
    address: str | None = None
    city: str | None = None
    country_code: str | None = None
    lat: float | None = None
    lng: float | None = None
    image_url: str | None = None
    description: str | None = None
    phone: str | None = None
    website: str | None = None
    source_url: str | None = None
    field_sources: dict[str, str] = Field(default_factory=dict)


class ImportRowError(SQLModel):
    row: int
    reason: str


class ImportResult(SQLModel):
    created: int
    skipped: int
    errors: list[ImportRowError] = []
    created_ids: list[int] = []
    # Rows past pois.IMPORT_MAX_REMOTE_IMAGES were saved without their remote image.
    images_skipped: int = 0


class TagInfo(SQLModel):
    tag: str
    count: int


class TagRename(SQLModel):
    old: str
    new: Tag


class TeamCandidate(SQLModel):
    id: int
    username: str


class RouteCreate(SQLModel):
    name: Name
    start_date: date
    end_date: date | None = None
    round_trip: bool = False
    team_id: int | None = None


class RouteUpdate(SQLModel):
    name: Name | None = None
    start_date: date | None = None
    end_date: date | None = None
    round_trip: bool | None = None
    team_id: int | None = None


class RouteSummary(SQLModel):
    id: int
    name: str
    start_date: date
    end_date: date | None = None
    round_trip: bool = False
    scheduled_end_date: date
    node_count: int
    stop_count: int             # stops and stays, without the start and end
    created_by: int
    owner_username: str
    team_id: int | None = None
    team_name: str | None = None


class RouteNodeRead(SQLModel):
    id: int
    kind: RouteNodeKind
    role: NodeRole | None = None
    position: float
    nights: int | None
    notes: str | None
    poi_id: int | None
    name: str
    lat: float
    lng: float
    day_offset: int | None = None
    arrive_date: date | None = None
    depart_date: date | None = None
    inbound_distance_m: int | None = None
    inbound_duration_s: int | None = None


class PublicRouteNode(SQLModel):
    """RouteNodeRead minus notes and poi_id, which share-link viewers must not see."""
    id: int
    kind: RouteNodeKind
    role: NodeRole | None = None
    position: float
    nights: int | None
    name: str
    lat: float
    lng: float
    day_offset: int | None = None
    arrive_date: date | None = None
    depart_date: date | None = None
    inbound_distance_m: int | None = None
    inbound_duration_s: int | None = None


class RouteLegRead(SQLModel):
    from_node_id: int
    to_node_id: int
    distance_m: int
    duration_s: int
    source: LegSource
    geometry: str | None = None


class RouteNodeCreate(SQLModel):
    kind: RouteNodeKind
    role: NodeRole | None = None
    poi_id: int | None = None
    name: Name | None = None
    lat: Lat | None = None
    lng: Lng | None = None
    nights: int | None = Field(default=None, ge=0, le=365)
    day_offset: int | None = None
    notes: Text | None = None
    position: Finite | None = None


class RouteNodeUpdate(SQLModel):
    nights: int | None = Field(default=None, ge=0, le=365)
    day_offset: int | None = None
    notes: Text | None = None
    position: Finite | None = None
    poi_id: int | None = None
    name: Name | None = None
    lat: Lat | None = None
    lng: Lng | None = None


class RouteAttachmentRead(SQLModel):
    id: int
    route_id: int
    node_id: int | None
    filename: str
    content_type: str
    size: int
    uploaded_by: int
    uploaded_at: datetime


class ShareSettingsUpdate(SQLModel):
    # expires_at: null clears expiry; a datetime sets it. A value without an
    # offset is read as UTC.
    expires_at: Annotated[datetime, AfterValidator(as_utc)] | None = None
    # password: a non-empty string sets/replaces it. remove_password clears it.
    # Both omitted => leave the password unchanged.
    password: Password | None = None
    remove_password: bool = False


class ShareInfo(SQLModel):
    token: str
    url: str
    expires_at: datetime | None = None
    password_set: bool = False


class PublicMapSettings(SQLModel):
    map_tile_url: str
    map_tile_attribution: str | None
    default_map_center_lat: float
    default_map_center_lng: float
    default_map_zoom: float


class PublicRouteView(SQLModel):
    name: str
    start_date: date
    end_date: date | None = None
    round_trip: bool = False
    scheduled_end_date: date
    node_count: int
    nodes: list[PublicRouteNode] = []
    legs: list[RouteLegRead] = []
    total_distance_m: int = 0
    total_duration_s: int = 0
    map: PublicMapSettings


class PublicRouteResponse(SQLModel):
    locked: bool = False
    route: PublicRouteView | None = None


class UnlockBody(SQLModel):
    password: str


class RouteDetail(RouteSummary):
    can_edit: bool = False
    nodes: list[RouteNodeRead] = []
    legs: list[RouteLegRead] = []
    attachments: list[RouteAttachmentRead] = []
    total_distance_m: int = 0
    total_duration_s: int = 0
    share: ShareInfo | None = None   # populated only when can_edit


class DayForecast(SQLModel):
    date: date
    code: int                      # WMO weather code
    temp_max_c: float | None
    temp_min_c: float | None
    precip_mm: float | None
    precip_prob: int | None


class RouteWeather(SQLModel):
    days: list[DayForecast] = []

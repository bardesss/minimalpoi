"""Grouping an itinerary's nodes into calendar days.

This is a port of `groupNodesByDay` in `frontend/src/lib/routeDays.ts`, without
that function's per-day driving totals, which only the itinerary UI needs. The
two definitions of "a day" MUST STAY IN STEP: route weather forecasts one point
per day group and the itinerary renders one card per day group, so a day the
backend invents or drops is a forecast the frontend never shows, or a day card
with a hole in it. Change one, change the other.

`test_day_groups_match_the_frontend_fixture` in `backend/tests/test_weather.py`
runs the fixture of `frontend/src/lib/routeDays.test.ts` through this module and
asserts the same groups, so drift between the two shows up as a failing test
rather than as weather for the wrong place.

One difference is deliberate: the frontend reads each stay's `arrive_date` and
`depart_date` off the API (falling back to its own cursor), while this walks the
cursor directly. Those dates come from `derive()`, which walks the same cursor
over the same node order, so the result is identical and nothing here needs the
derived spans or the legs.
"""
from dataclasses import dataclass, field
from datetime import date, timedelta

from ..models import RouteNode, RouteNodeKind


@dataclass
class DayGroup:
    """One calendar day of an itinerary.

    `nodes` is in itinerary order and may be empty: a stay emits a group for
    every day of its arrive->depart span, so a quiet middle day exists and can
    receive stops."""

    day: date
    nodes: list[RouteNode] = field(default_factory=list)
    # The stay whose span emitted this day, set only for days that stay did not
    # itself land a node on (its middle days and its departure morning).
    stay: RouteNode | None = None

    def point(self) -> tuple[float, float] | None:
        """Where the day is spent: its first stop, or the stay it belongs to
        when the day has no stop of its own. None only for a day with neither,
        which `group_nodes_by_day` does not produce."""
        node = self.nodes[0] if self.nodes else self.stay
        return (node.lat, node.lng) if node is not None else None


def group_nodes_by_day(nodes: list[RouteNode], start_date: date) -> list[DayGroup]:
    """Group `nodes` (in itinerary order, as `ordered_nodes` returns them) into
    calendar days, in date order.

    A stay lands on its arrival day and emits a group for every later day of its
    span. A following stop lands on `base_arrive + clamp(day_offset, 0, span)`,
    where `day_offset is None` means the departure/travel day. A stay's
    departure day is the next stay's arrival day, so they share one group: the
    travel day, whose first node is whatever stop was visited on the way."""
    order: list[DayGroup] = []
    by_day: dict[date, DayGroup] = {}

    def ensure(day: date) -> DayGroup:
        group = by_day.get(day)
        if group is None:
            group = DayGroup(day=day)
            by_day[day] = group
            order.append(group)
        return group

    cursor = start_date
    base_arrive = start_date
    base_span = 0

    for node in nodes:
        if node.kind == RouteNodeKind.STAY:
            arrive = cursor
            span = max(0, node.nights or 0)
            ensure(arrive).nodes.append(node)
            for offset in range(1, span + 1):
                group = ensure(arrive + timedelta(days=offset))
                if group.stay is None and not group.nodes:
                    group.stay = node
            base_arrive, base_span = arrive, span
            cursor = arrive + timedelta(days=span)
        else:
            offset = base_span if node.day_offset is None else min(max(node.day_offset, 0), base_span)
            ensure(base_arrive + timedelta(days=offset)).nodes.append(node)

    return order

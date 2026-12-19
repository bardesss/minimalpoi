"""Removing a stop or a route must not take a file along that the person who
removes it has not seen. Runs on SQLite, and on Postgres when DATABASE_URL is set."""
import io
import threading
import time

import pytest

# Registers every table before the `client` fixture's drop_all on Postgres.
from app import attachments as att
from app import models  # noqa: F401

PDF = b"%PDF-1.4\n%test\n"


def _route_with_stop(client) -> tuple[int, int]:
    client.post("/api/auth/setup", json={"username": "admin", "password": "pw123456"})
    client.patch("/api/settings", json={"routes_enabled": True})
    rid = client.post("/api/routes", json={"name": "NL", "start_date": "2026-07-14"}).json()["id"]
    return rid, _add_node(client, rid)


def _add_node(client, rid, **over) -> int:
    body = {"kind": "stop", "name": "S", "lat": 1.0, "lng": 1.0, **over}
    return client.post(f"/api/routes/{rid}/nodes", json=body).json()["nodes"][-1]["id"]


def _upload(client, rid, nid, name="ticket.pdf"):
    return client.post(f"/api/routes/{rid}/attachments", data={"node_id": str(nid)},
                       files={"file": (name, io.BytesIO(PDF), "application/pdf")})


def _url(what, rid, nid) -> str:
    return f"/api/routes/{rid}" if what == "route" else f"/api/routes/{rid}/nodes/{nid}"


def _stored() -> list:
    return list(att.attachments_dir().iterdir())


both = pytest.mark.parametrize("what", ["stop", "route"])


@both
def test_a_file_added_by_a_teammate_stops_the_removal(client, what):
    rid, nid = _route_with_stop(client)
    seen_by_a = client.get(f"/api/routes/{rid}").json()["attachments"]
    assert seen_by_a == []
    aid = _upload(client, rid, nid).json()["id"]  # B

    refused = client.delete(_url(what, rid, nid), params={"known_files": ""})  # A

    assert refused.status_code == 409
    route = client.get(f"/api/routes/{rid}").json()
    assert [n["id"] for n in route["nodes"]] == [nid]
    assert [a["id"] for a in route["attachments"]] == [aid]
    assert client.get(f"/api/routes/{rid}/attachments/{aid}").content == PDF


@both
def test_one_unknown_file_among_known_ones_stops_the_removal(client, what):
    rid, nid = _route_with_stop(client)
    known = _upload(client, rid, nid).json()["id"]
    _upload(client, rid, nid, "hotel.pdf")
    assert client.delete(_url(what, rid, nid), params={"known_files": str(known)}).status_code == 409
    assert len(_stored()) == 2


@both
def test_removal_goes_ahead_when_every_file_is_known(client, what):
    rid, nid = _route_with_stop(client)
    ids = [_upload(client, rid, nid, name).json()["id"] for name in ("a.pdf", "b.pdf")]
    # 999 is one the caller saw and somebody else deleted since.
    known = ",".join(map(str, [*ids, 999]))
    assert client.delete(_url(what, rid, nid), params={"known_files": known}).is_success
    assert _stored() == []


@both
def test_without_the_parameter_the_files_go_along(client, what):
    rid, nid = _route_with_stop(client)
    _upload(client, rid, nid)
    assert client.delete(_url(what, rid, nid)).is_success
    assert _stored() == []


def test_a_file_on_another_stop_does_not_matter(client):
    rid, nid = _route_with_stop(client)
    other = _add_node(client, rid)
    _upload(client, rid, other)
    assert client.delete(_url("stop", rid, nid), params={"known_files": ""}).status_code == 200
    assert len(_stored()) == 1


@both
@pytest.mark.parametrize("bad", ["x", "1,,2", "1,", "-1", "9" * 5000])
def test_a_malformed_list_is_refused(client, what, bad):
    rid, nid = _route_with_stop(client)
    assert client.delete(_url(what, rid, nid), params={"known_files": bad}).status_code == 422
    assert client.get(f"/api/routes/{rid}").json()["node_count"] == 1


def test_an_upload_cannot_slip_in_while_a_route_is_deleted(client, monkeypatch):
    """The upload arrives after the file check and before the commit. It has to
    wait, find the route gone and leave nothing on disk."""
    from app.routers import routes

    rid, nid = _route_with_stop(client)
    checked = threading.Event()
    real = routes._share_of

    def slow_share_of(session, route_id):
        checked.set()
        time.sleep(0.7)
        return real(session, route_id)

    monkeypatch.setattr(routes, "_share_of", slow_share_of)
    deleted = []
    thread = threading.Thread(
        target=lambda: deleted.append(client.delete(_url("route", rid, nid), params={"known_files": ""}).status_code))
    thread.start()
    assert checked.wait(5)
    upload = _upload(client, rid, nid)
    thread.join(20)
    assert deleted == [204]
    assert upload.status_code in (400, 404)
    assert _stored() == []


@pytest.mark.parametrize("role", ["start", "end"])
def test_replacing_a_start_or_end_keeps_its_files(client, role):
    rid, _ = _route_with_stop(client)
    detail = client.post(f"/api/routes/{rid}/nodes",
                         json={"kind": "stop", "name": "Home", "lat": 1.0, "lng": 1.0, "role": role}).json()
    nid = next(n["id"] for n in detail["nodes"] if n["role"] == role)
    aid = _upload(client, rid, nid).json()["id"]
    client.patch(f"/api/routes/{rid}/nodes/{nid}", json={"name": "Work", "lat": 2.0, "lng": 2.0})
    client.patch(f"/api/routes/{rid}", json={"round_trip": True})
    assert [a["id"] for a in client.get(f"/api/routes/{rid}").json()["attachments"]] == [aid]
    assert client.get(f"/api/routes/{rid}/attachments/{aid}").content == PDF

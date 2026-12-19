import pytest

DEFAULT_COLOR = "#4f46e5"
BAD_COLORS = ["banana", "red", "", "#12345", "#1234567", "#ggg", "fff", "#fff;x", "#fff\n", "rgb(1,2,3)", "var(--c-ink)"]


def _setup_admin(client):
    client.post("/api/auth/setup", json={"username": "admin", "password": "pw123456"})


def test_category_crud(client):
    _setup_admin(client)
    created = client.post(
        "/api/categories",
        json={"name": "Food", "color": "#2F9E63", "icon": "utensils"},
    )
    assert created.status_code == 201
    cat = created.json()
    assert cat["name"] == "Food"
    assert cat["icon"] == "utensils"

    updated = client.patch(f"/api/categories/{cat['id']}", json={"color": "#E0A22A"})
    assert updated.json()["color"] == "#e0a22a"

    assert len(client.get("/api/categories").json()) == 1
    assert client.delete(f"/api/categories/{cat['id']}").status_code == 204


def test_delete_category_nulls_referencing_pois(client):
    _setup_admin(client)
    cat = client.post("/api/categories", json={"name": "Food", "color": "#fff"}).json()
    poi = client.post("/api/pois", json={"name": "X", "lat": 1.0, "lng": 2.0, "category_id": cat["id"]}).json()
    assert client.delete(f"/api/categories/{cat['id']}").status_code == 204
    got = client.get(f"/api/pois/{poi['id']}").json()
    assert got["category_id"] is None


@pytest.mark.parametrize(("sent", "stored"), [("#2F9E63", "#2f9e63"), ("#FfA", "#ffffaa")])
def test_category_color_is_stored_as_lowercase_six_digit_hex(client, sent, stored):
    _setup_admin(client)
    cat = client.post("/api/categories", json={"name": "A", "color": sent}).json()
    assert cat["color"] == stored
    other = client.post("/api/categories", json={"name": "B"}).json()
    assert other["color"] == DEFAULT_COLOR
    assert client.patch(f"/api/categories/{other['id']}", json={"color": sent}).json()["color"] == stored


@pytest.mark.parametrize("color", BAD_COLORS)
def test_create_rejects_a_color_that_is_not_hex(client, color):
    _setup_admin(client)
    assert client.post("/api/categories", json={"name": "A", "color": color}).status_code == 422
    assert client.get("/api/categories").json() == []


@pytest.mark.parametrize("color", BAD_COLORS)
def test_update_rejects_a_color_that_is_not_hex(client, color):
    _setup_admin(client)
    cat = client.post("/api/categories", json={"name": "A", "color": "#2f9e63"}).json()
    assert client.patch(f"/api/categories/{cat['id']}", json={"color": color}).status_code == 422
    assert client.get("/api/categories").json()[0]["color"] == "#2f9e63"


def test_stored_bad_color_reads_as_the_default_and_stays_editable(client):
    """One value MapLibre cannot parse makes it refuse the whole pin layer, so a
    row from before the check must never reach the map as it is."""
    from sqlmodel import Session

    from app import db
    from app.models import Category

    _setup_admin(client)
    cat = client.post("/api/categories", json={"name": "Old"}).json()
    with Session(db.engine) as s:
        row = s.get(Category, cat["id"])
        row.color = "banana"
        s.add(row)
        s.commit()

    assert client.get("/api/categories").json()[0]["color"] == DEFAULT_COLOR
    renamed = client.patch(f"/api/categories/{cat['id']}", json={"name": "New"})
    assert renamed.status_code == 200
    assert (renamed.json()["name"], renamed.json()["color"]) == ("New", DEFAULT_COLOR)
    with Session(db.engine) as s:
        assert s.get(Category, cat["id"]).color == "banana"  # reading changes no data


def test_category_icon_length_is_limited(client):
    _setup_admin(client)
    assert client.post("/api/categories", json={"name": "A", "icon": "x" * 201}).status_code == 422
    cat = client.post("/api/categories", json={"name": "A", "icon": "x" * 200}).json()
    assert client.patch(f"/api/categories/{cat['id']}", json={"icon": "x" * 201}).status_code == 422
    assert client.patch(f"/api/categories/{cat['id']}", json={"icon": None}).json()["icon"] is None

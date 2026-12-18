"""Installs created before OpenFreeMap became the default carry the old Carto
Voyager URL in their settings row. It is replaced once; later choices stick."""
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlmodel import Session, SQLModel

from app import models as m

CARTO = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"
CUSTOM = "https://tiles.example/style.json"
DEFAULT = m.Settings.model_fields["map_tile_url"].default
MARKER = "legacy_basemap_checked"


def _make_pre_release(engine, url: str) -> None:
    """Turn a current schema into the previous release's: a settings row
    holding `url`, in a table without the marker column."""
    with Session(engine) as session:
        session.add(m.Settings(id=1, map_tile_url=url))
        session.commit()
    if MARKER in {c["name"] for c in inspect(engine).get_columns("settings")}:
        with engine.begin() as conn:
            conn.execute(text(f"ALTER TABLE settings DROP COLUMN {MARKER}"))


@pytest.fixture
def db(data_dir):
    from app import db
    db.reset_engine()
    if db.engine.dialect.name != "sqlite":
        SQLModel.metadata.drop_all(db.engine)  # the Postgres CI job shares one database
    db.init_db()
    yield db
    db.reset_engine()


def _url(engine) -> str:
    with Session(engine) as session:
        return session.get(m.Settings, 1).map_tile_url


def _set_url(engine, url: str) -> None:
    with Session(engine) as session:
        row = m.get_or_create_settings(session)
        row.map_tile_url = url
        session.add(row)
        session.commit()


def test_old_default_moves_to_the_current_default(db):
    _make_pre_release(db.engine, CARTO)
    db.init_db()
    assert _url(db.engine) == DEFAULT


@pytest.mark.parametrize("url", [CUSTOM, CARTO + "?key=abc"])
def test_other_urls_are_unchanged(db, url):
    _make_pre_release(db.engine, url)
    db.init_db()
    assert _url(db.engine) == url


@pytest.mark.parametrize("before", [CARTO, CUSTOM])
def test_carto_chosen_after_the_migration_survives_a_restart(db, before):
    _make_pre_release(db.engine, before)
    db.init_db()
    _set_url(db.engine, CARTO)
    db.init_db()
    assert _url(db.engine) == CARTO


def test_fresh_install_gets_the_default_and_keeps_a_later_carto_choice(db):
    with Session(db.engine) as session:
        assert m.get_or_create_settings(session).map_tile_url == DEFAULT
    _set_url(db.engine, CARTO)
    db.init_db()
    assert _url(db.engine) == CARTO


def _archive(settings: dict) -> dict:
    return {"version": 2, "settings": {"id": 1, **settings},
            "users": [{"id": 1, "username": "admin", "password_hash": "x", "role": "admin"}]}


@pytest.mark.parametrize(("url", "expected"), [(CARTO, DEFAULT), (CUSTOM, CUSTOM)])
def test_restoring_an_older_backup_applies_the_migration(db, url, expected):
    from app.backup import restore_backup
    with Session(db.engine) as session:
        restore_backup(session, _archive({"map_tile_url": url}))
    assert _url(db.engine) == expected


def test_backup_round_trip_keeps_a_deliberate_carto_url(db):
    from app.backup import build_backup, restore_backup
    _set_url(db.engine, CARTO)
    with Session(db.engine) as session:
        settings = build_backup(session)["settings"]
        restore_backup(session, _archive(settings))
    db.init_db()
    assert _url(db.engine) == CARTO


@pytest.fixture
def copy_engines(tmp_path, monkeypatch):
    """Source and target for the SQLite-to-Postgres copy. The target is SQLite
    with the dialect check off, so the row handling runs without a Postgres."""
    from app import migrate_sqlite_to_postgres as copy
    monkeypatch.setattr(copy, "_require_postgres_target", lambda engine: None)
    engines = [create_engine(f"sqlite:///{tmp_path / name}") for name in ("src.db", "dst.db")]
    for engine in engines:
        SQLModel.metadata.create_all(engine)
    yield engines
    for engine in engines:
        engine.dispose()


@pytest.mark.parametrize(("url", "expected"), [(CARTO, DEFAULT), (CUSTOM, CUSTOM)])
def test_postgres_copy_migrates_a_source_from_before_this_release(copy_engines, url, expected):
    from app.migrate_sqlite_to_postgres import migrate
    source, target = copy_engines
    _make_pre_release(source, url)
    migrate(source, target)
    assert _url(target) == expected


def test_postgres_copy_keeps_a_deliberate_carto_url(copy_engines):
    from app.migrate_sqlite_to_postgres import migrate
    source, target = copy_engines
    _set_url(source, CARTO)
    migrate(source, target)
    assert _url(target) == CARTO

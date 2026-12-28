"""The migrations that run before the live server starts."""

import pytest
from sqlalchemy import create_engine, inspect, text

import start


@pytest.fixture
def upgrades(monkeypatch):
    done = []
    monkeypatch.setattr(start.command, "upgrade", lambda _settings, target: done.append(target))
    return done


def database_at(monkeypatch, tmp_path, revision):
    engine = create_engine(f"sqlite:///{tmp_path / 'start.db'}")
    if revision:
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
            connection.execute(text("INSERT INTO alembic_version VALUES (:revision)"), {"revision": revision})
    monkeypatch.setattr(start, "engine", engine)


@pytest.mark.parametrize("revision", [None, "0001"])
def test_an_empty_or_older_database_is_migrated(monkeypatch, tmp_path, upgrades, revision):
    database_at(monkeypatch, tmp_path, revision)
    start.migrate()
    assert upgrades == ["head"]


def test_after_a_rollback_the_newer_database_is_left_alone(monkeypatch, tmp_path, upgrades, caplog):
    database_at(monkeypatch, tmp_path, "9999")
    start.migrate()
    assert upgrades == [] and "9999" in caplog.text


def test_migrating_twice_changes_nothing():
    before = set(inspect(start.engine).get_table_names())
    start.migrate()
    assert set(inspect(start.engine).get_table_names()) == before

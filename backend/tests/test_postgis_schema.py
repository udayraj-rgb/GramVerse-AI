"""Exercise PostgreSQL DDL hooks that SQLite cannot run."""
from sqlalchemy import create_mock_engine
from app.models import Base


def test_postgis_schema():
    statements = []

    def capture(statement, *args, **kwargs):
        statements.append(str(statement.compile(dialect=engine.dialect)))

    engine = create_mock_engine("postgresql+asyncpg://", capture)
    Base.metadata.create_all(engine, checkfirst=False)
    for name in ("villages", "complaints", "infrastructure"):
        assert any(f"CREATE TABLE {name} (" in sql and "geometry(POINT,4326)" in sql
                   for sql in statements)

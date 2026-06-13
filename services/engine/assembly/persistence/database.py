from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError

SCHEMA_REVISION = "0003"


def open_database(url: str) -> Engine:
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_timeout=3,
        connect_args={"connect_timeout": 3, "options": "-c statement_timeout=3000"},
    )


def schema_ready(engine: Engine | None) -> bool:
    if engine is None:
        return False
    try:
        with engine.connect() as connection:
            revisions = connection.scalars(text("SELECT version_num FROM alembic_version")).all()
            return revisions == [SCHEMA_REVISION]
    except SQLAlchemyError:
        return False

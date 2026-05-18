from alembic import context

from assembly.config import Settings
from assembly.persistence.database import open_database

url = Settings.from_env().database_url
if not url:
    raise RuntimeError("DATABASE_URL is required to migrate the engine")

engine = open_database(url)
try:
    with engine.connect() as connection:
        context.configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()
finally:
    engine.dispose()

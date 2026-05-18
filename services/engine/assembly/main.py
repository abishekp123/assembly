import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from assembly.api.health import router
from assembly.config import Settings
from assembly.persistence.database import open_database

logger = logging.getLogger("uvicorn.error")


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        database = open_database(config.database_url) if config.database_url else None
        app.state.database = database
        logger.info(json.dumps({"event": "engine.started"}))
        try:
            yield
        finally:
            if database is not None:
                database.dispose()
            logger.info(json.dumps({"event": "engine.stopped"}))

    app = FastAPI(title="Assembly engine", version="0.1.0", lifespan=lifespan)
    app.include_router(router)
    return app


app = create_app()

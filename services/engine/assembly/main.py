import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from assembly.api.configuration import router as configuration_router
from assembly.api.health import router
from assembly.api.limits import RequestLimit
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
    app.add_middleware(RequestLimit)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"errors": [{"location": e["loc"], "code": e["type"]} for e in exc.errors()]},
        )

    app.include_router(configuration_router)
    app.include_router(router)
    return app


app = create_app()

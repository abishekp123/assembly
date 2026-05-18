FROM python:3.12-slim AS base
WORKDIR /engine
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_LINK_MODE=copy PATH="/engine/.venv/bin:$PATH"
RUN pip install --no-cache-dir uv==0.9.21
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY . .
RUN useradd --system --no-create-home assembly
USER assembly
CMD ["uvicorn", "assembly.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]

FROM base AS checks
USER root
RUN uv sync --frozen && chown -R assembly /engine
USER assembly
CMD ["python", "-m", "pytest"]

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY apps/api apps/api
COPY apps/simulator apps/simulator
RUN uv sync --frozen --no-dev
COPY config config
COPY seed seed
ENV VESTA_ROOT=/app PATH=/app/.venv/bin:$PATH
EXPOSE 8000 7700
CMD ["sh", "-c", "cd apps/api && alembic upgrade head && cd /app && uvicorn vesta.main:app --app-dir apps/api --host 0.0.0.0 --port 8000"]

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY apps/api apps/api
COPY apps/simulator apps/simulator
RUN uv sync --frozen --no-dev --package vesta-sim
COPY seed seed
ENV VESTA_ROOT=/app PATH=/app/.venv/bin:$PATH
EXPOSE 8100
CMD ["python", "-m", "vesta_sim"]

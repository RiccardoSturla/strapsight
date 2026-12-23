FROM node:26-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM python:3.14-slim AS python
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
# The dependencies change less often than the code, so they have a layer of their own
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY LICENSE README.md ./
COPY src src
RUN uv sync --locked --no-dev

FROM python:3.14-slim
WORKDIR /app
COPY --from=python /app ./
COPY --from=web /web/dist web/dist
# Inside a container 127.0.0.1 is the container itself. compose.yaml limits who can reach it
ENV PATH="/app/.venv/bin:$PATH" STRAPSIGHT_HOST=0.0.0.0
USER nobody
CMD ["strapsight"]

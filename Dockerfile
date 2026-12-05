# Verdict control plane: one image for the API, the worker and one-off tools (migrations, render, backups).
# Build:  docker build -t verdict .
# The image holds no secrets and no data; configuration comes from the environment (see deploy/.env.example).

FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim AS build
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
# Dependencies first so code edits don't invalidate the dependency layer.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --extra postgres --extra s3 --no-install-project
COPY src ./src
COPY db ./db
COPY fixtures ./fixtures
COPY frontend ./frontend
COPY peers ./peers
COPY tools/render_deployment.py tools/serve.py ./tools/
COPY README.md ./
RUN uv sync --locked --no-dev --extra postgres --extra s3

FROM python:3.13-slim-bookworm
RUN groupadd --system verdict && useradd --system --gid verdict --home /app --shell /usr/sbin/nologin verdict
WORKDIR /app
COPY --from=build --chown=verdict:verdict /app /app
# Writable data directory (a volume in production); everything else stays read-only.
RUN mkdir -p /app/var && chown verdict:verdict /app/var
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER verdict
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=4).status == 200 else 1)"
# The release launcher: migrations, the API with the product frontend on its own origin, and one worker.
# Pass --no-worker when a supervisor runs the worker as its own service (as deploy/compose.prod.yml does).
# Exactly one API process: the database in the verified path is SQLite, which does not take --workers.
CMD ["python", "tools/serve.py", "--host", "0.0.0.0", "--port", "8000"]

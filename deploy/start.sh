#!/bin/sh
set -eu

export APP_ENV="${APP_ENV:-production}"
export STORAGE_ROOT="${STORAGE_ROOT:-/var/lib/taskforge}"
export AUTO_HYDRATE_VERIFIED_EVIDENCE="${AUTO_HYDRATE_VERIFIED_EVIDENCE:-true}"
mkdir -p "${STORAGE_ROOT}" /tmp/nginx_client_temp /tmp/nginx_proxy_temp

if [ -z "${DATABASE_URL:-}" ]; then
  export DATABASE_URL="sqlite:///${STORAGE_ROOT}/taskforge.db"
fi

if [ -z "${USE_INLINE_QUEUE:-}" ]; then
  if [ -n "${REDIS_URL:-}" ]; then
    export USE_INLINE_QUEUE="false"
  else
    export USE_INLINE_QUEUE="true"
  fi
fi

if [ -z "${SECRET_KEY:-}" ] || echo "${SECRET_KEY}" | grep -q "change-me"; then
  KEY_FILE="${STORAGE_ROOT}/.jwt_secret"
  if [ -f "${KEY_FILE}" ]; then
    SECRET_KEY="$(cat "${KEY_FILE}")"
  else
    SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
    printf "%s" "${SECRET_KEY}" > "${KEY_FILE}"
    chmod 600 "${KEY_FILE}"
  fi
  export SECRET_KEY
fi

if [ -z "${CORS_ORIGINS:-}" ]; then
  DEFAULT_CORS="https://task-forge-ai-nine.vercel.app,https://taskforge-ai-y5qd.onrender.com,http://localhost:5173,http://127.0.0.1:5173"
  if [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
    export CORS_ORIGINS="${RENDER_EXTERNAL_URL},${DEFAULT_CORS}"
  else
    export CORS_ORIGINS="${DEFAULT_CORS}"
  fi
fi

PORT_TO_LISTEN="${PORT:-10000}"
sed "s/__PORT__/${PORT_TO_LISTEN}/g" /app/deploy/nginx.conf.template > /tmp/nginx.conf

cd /app/backend
alembic upgrade head

uvicorn app.main:app --host 127.0.0.1 --port 8000 &
UVICORN_PID=$!

cleanup() {
  kill "${UVICORN_PID}" 2>/dev/null || true
}
trap cleanup TERM INT EXIT

# Wait briefly for FastAPI backend readiness before opening Nginx listener
i=0
while [ "$i" -lt 40 ]; do
  if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=1)" >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "${UVICORN_PID}" 2>/dev/null; then
    echo "FastAPI backend exited unexpectedly during startup" >&2
    exit 1
  fi
  i=$((i + 1))
  sleep 0.25
done

exec nginx -e stderr -c /tmp/nginx.conf -g "daemon off;"

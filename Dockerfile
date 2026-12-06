# Stage 1: Build production Vite/React frontend bundle
FROM node:20-alpine AS frontend-builder

WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Combined FastAPI + Nginx single-container runtime for Render / cloud hosts
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    nginx \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY artifacts/ /app/artifacts/
COPY --from=frontend-builder /frontend/dist /app/frontend-dist
COPY deploy/nginx.conf.template /app/deploy/nginx.conf.template
COPY deploy/start.sh /app/deploy/start.sh

RUN useradd -m -u 10001 taskforge \
    && mkdir -p /var/lib/taskforge /var/log/nginx /var/lib/nginx /tmp/nginx_client_temp /tmp/nginx_proxy_temp \
    && chmod +x /app/deploy/start.sh \
    && chown -R taskforge:taskforge /app /var/lib/taskforge /var/log/nginx /var/lib/nginx /tmp/nginx_client_temp /tmp/nginx_proxy_temp

USER taskforge

EXPOSE 10000
CMD ["/app/deploy/start.sh"]

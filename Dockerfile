# Spoonful frontend image: React + Vite build, served by nginx.
#
# Vite bakes the Firebase web config into the JS bundle at BUILD time, so the
# VITE_FIREBASE_* values are build args (see docker-compose.yml / deploy/README.md).
# They are Firebase *web* config values (public in the browser anyway, protected
# by Firestore rules), but are still kept out of git and passed in from .env.
#
# Build:
#   docker build -t spoonful-frontend \
#     --build-arg VITE_FIREBASE_API_KEY=... --build-arg VITE_FIREBASE_PROJECT_ID=... .

# ---------- Stage 1: build the static site ----------
FROM node:20-alpine AS build
WORKDIR /app

# Firebase config for src/services/firebase.js (import.meta.env.VITE_FIREBASE_*).
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_STORAGE_BUCKET
ARG VITE_FIREBASE_MESSAGING_SENDER_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASUREMENT_ID

# Install dependencies first so this layer is cached until package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the source and build. ARGs are visible to `npm run build` as env vars.
COPY . .
RUN npm run build

# ---------- Stage 2: serve dist/ with nginx ----------
# Only dist/ is copied over: no node_modules, source or build args in this stage.
FROM nginx:1.27-alpine

# Where /api/ is proxied to. docker compose uses this default; Kubernetes
# overrides it in k8s/frontend-deployment.yaml.
ENV API_UPSTREAM=http://api:3000 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

# The template is rendered to /etc/nginx/conf.d/default.conf when the container starts.
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx/frontend.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

# Docker-level health check (Kubernetes uses the probes in the Deployment instead).
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz > /dev/null || exit 1

# Spoonful API image (Express server in server/).
#
# Build (from the REPO ROOT, because the API also uses src/services and src/utils):
#         docker build -f server/Dockerfile -t spoonful-api .
# Run:    docker run -p 3000:3000 -e RECIPEAPI_KEY=... spoonful-api
#
# RECIPEAPI_KEY is deliberately NOT an ARG/ENV here: it is supplied at runtime
# (docker --env-file / compose env_file / Kubernetes Secret) so it never ends
# up in an image layer or in Artifact Registry.

FROM node:20-alpine

# Production mode: Express disables verbose errors, npm skips dev tooling.
ENV NODE_ENV=production \
    PORT=3000

# tini: a tiny init process. Node running as PID 1 ignores SIGTERM unless the app
# handles it, so `docker stop` / Kubernetes pod deletion would wait 30 s for a SIGKILL.
# With tini as PID 1, node gets the default SIGTERM behaviour and exits immediately.
RUN apk add --no-cache tini

# Same folder layout as the repo (/app/server + /app/src), because server/*.js
# imports ../src/services/*.js and those import ../../server/*.js back.
WORKDIR /app/server

# Install dependencies first, so this layer is cached until package*.json changes.
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy the API source plus the shared service/util modules it imports.
# (server/Dockerfile.dockerignore keeps node_modules and .env out.)
COPY --chown=node:node server/ ./
COPY --chown=node:node src/services/ /app/src/services/
COPY --chown=node:node src/utils/ /app/src/utils/

# Run as the unprivileged "node" user that ships with the official image.
USER node

EXPOSE 3000

# Docker marks the container unhealthy if /health stops answering.
# (Kubernetes ignores HEALTHCHECK and uses the probes in k8s/api-deployment.yaml.)
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1

# tini starts node and forwards signals to it (see the apk add tini step above).
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]

# Spoonful

A community recipe book. Anyone can search and browse recipes. Signed-in users can vote, comment and save favourites, and chefs can publish and edit their own recipes. Admins can moderate content (delete any recipe, comment or vote).

## Stack

- **Frontend:** React, React Router, React Bootstrap, Vite
- **Backend:** Express 5 REST API (`server/`) for recipes, comments, votes and favourites, plus a recipeapi.io proxy. Firebase (Authentication + Cloud Firestore) for auth and data. Profiles and admin features still use the Firebase client SDK directly.
- **Auth providers:** Email/Password, Google Sign-In

## Running it

```bash
npm install
npm run dev
```

Other scripts: `npm run build`, `npm run preview`, `npm run lint` (oxlint).

## Demo accounts

Password for every seed account: `password`.

| Email | Role |
| --- | --- |
| `chef@demo.com` | Chef (can publish recipes, has a dashboard) |
| `user@demo.com` | Food lover (vote, comment, save) |

New accounts can also be created via the sign-up page or Google Sign-In.

## Features

- Search by keyword, filter by time, difficulty, cuisine, meal and diet. All filters live in the URL, so a search can be bookmarked or shared.
- "What can I cook?": enter ingredients you have and recipes are ranked by how many they use.
- Recipe pages with a servings scaler, ingredient checklist and a full-screen step-by-step cook mode.
- Up/down votes, comments, and saved recipes on your profile.
- Chef dashboard and a recipe editor with live preview and photo upload.

## Project layout

- `src/pages/` — one component per route (see `src/App.jsx`).
- `src/components/` — shared UI pieces.
- `src/context/AuthContext.jsx` — Firebase Auth state management (login, register, Google sign-in, profile sync).
- `src/services/firebase.js` — Firebase SDK configuration.
- `src/services/api.js` — Client data layer. Recipe CRUD, votes, comments and favourites call the REST API. Users, facets, chefs and admin use Firestore. Every function is async and returns plain data.
- `src/services/externalApi.js` — Client for the `/api/v1/recipes-external` proxy.
- `src/services/recipeInternalService.js` — Server-side recipe logic: validation, role checks and Firestore access through the Admin SDK.
- `src/services/recipeService.js` — Server-side recipeapi.io client.
- `server/` — Express API: `server.js` (entry), `healthRoutes.js` (ops routes and error handlers), `recipeInternalRoute.js`, `recipeRoutes.js`, `auth.js` (Firebase token checks), `httpError.js` (problem responses), `adminDb.js` (Admin SDK).
- `src/styles/custom.scss` — Bootstrap variable overrides that set the theme.
- `firestore.rules` — Firestore Security Rules (role-based access control).

## Firestore collections

| Collection | Description |
| --- | --- |
| `users` | User profiles (name, avatar, role, bio, favourites) |
| `recipes` | Recipes with denormalized vote counts (`ups`, `downs`) and `commentCount` |
| `votes` | One doc per user-recipe pair (ID: `{recipeId}_{userId}`) |
| `comments` | Comments linked to recipes by `recipeId` |

## Security rules

Four access levels enforced by Firestore Security Rules:

| Role | Permissions |
| --- | --- |
| Not signed in | Read-only |
| User (`user`) | Vote, comment, save favourites, edit own profile |
| Chef (`creator`) | All above + create, edit and delete own recipes |
| Admin (`admin`) | All above + delete any recipe, comment or vote |
## Deployment & Scaling

*Owner: Heer (Docker, load balancing, autoscaling).* The app ships as two container images
that run on **Google Kubernetes Engine (Autopilot, europe-west2)**. Firebase Auth and
Firestore stay managed by Google and are called straight from the browser.

### Architecture

```mermaid
flowchart LR
    U[Browser] -->|HTTP| LBW["Cloud Load Balancer<br/>Service: frontend"]
    U -->|"HTTP /api/v1/*"| LBA["Cloud Load Balancer<br/>Service: api"]
    LBW --> F1[frontend pod<br/>nginx + React]
    LBW --> F2[frontend pod]
    F1 -->|/api/ proxy| SVC[(api Service<br/>ClusterIP)]
    F2 -->|/api/ proxy| SVC
    LBA --> A1[api pod]
    LBA --> A2[api pod]
    LBA --> A3[api pod ...]
    SVC --> A1 & A2 & A3
    HPA[HorizontalPodAutoscaler<br/>2-6 pods @ 50% CPU] -. scales .-> A1
    A1 & A2 & A3 -->|Bearer RECIPEAPI_KEY| EXT[recipeapi.io]
    A1 & A2 & A3 -->|Admin SDK| FB
    U -->|Firebase SDK| FB[(Firebase Auth<br/>+ Firestore)]
```

Plain-text version:

```
Browser ──► LB (frontend Svc) ──► frontend pods (nginx: React app, /api/ proxy) ──┐
   │                                                                              ▼
   ├────► LB (api Svc) ─────────────────────────────────────────────► api pods ×2..6 ──► recipeapi.io
   │                                                     ▲ HPA adds/removes pods on CPU   └──► Firestore (Admin SDK)
   └────► Firebase Auth / Firestore (managed by Google, not containerised)
```

| Piece | File(s) | What it does |
| --- | --- | --- |
| API image | `server/Dockerfile` | `node:20-alpine`, production deps only, runs as non-root `node`, `HEALTHCHECK` on `/health`. `RECIPEAPI_KEY` is injected at runtime. |
| Frontend image | `Dockerfile`, `nginx/frontend.conf.template` | Multi-stage: Vite build (Firebase config via `VITE_FIREBASE_*` build args) → nginx serving `dist/` with a React Router fallback (`try_files $uri /index.html`) and a `/api/` reverse proxy. |
| Local stack | `docker-compose.yml`, `nginx/lb.conf` | `lb` (nginx, the only published port) round-robins over N `api` replicas. |
| Kubernetes | `k8s/*.yaml` | Deployments with probes and resource limits, LoadBalancer Services, HPA, Secret template. |
| HTTPS (optional) | `k8s/optional-https/` | GKE Ingress with a Google-managed certificate, or a self-signed fallback. |
| Runbooks | `deploy/README.md`, `DEMO.md` | Copy-paste GKE deployment and cleanup, and the video demo script. |

### How load balancing works

- **Kubernetes Service:** the `api` Service selects every pod labelled `app=spoonful-api`
  that passes its **readiness probe** (`GET /health`). `type: LoadBalancer` makes GKE create a
  Google Cloud network load balancer with a public IP. Connections are spread across the nodes and
  then (via kube-proxy) across the ready pods. Pods that are added, deleted or failing are
  added to or removed from the rotation automatically.
- **Visible proof:** every API response has an `X-Served-By` header, and `GET /api/v1/whoami`
  returns the pod hostname, so repeated calls show different pods answering.
- **Locally:** `nginx/lb.conf` does the same job. Docker's DNS (`127.0.0.11`) returns one IP per `api`
  replica; an nginx `upstream` with `server api:3000 resolve` re-reads it every 5 s and round-robins
  across the replicas (exactly 10/10/10 for 30 requests), retrying the next replica if one is down.

### How autoscaling works

- Each API pod **requests** 100m CPU (limit 250m). The **HPA** (`k8s/api-hpa.yaml`) compares the
  average CPU usage to 50 % of the request and sets
  `replicas = ceil(current × usage / 50%)`, clamped to **2-6**.
- Scale-up has no stabilisation delay, and scale-down waits 60 s so the effect is visible in the demo.
- **GKE Autopilot** adds or removes nodes so the new pods can be scheduled. Nobody manages nodes by hand.
- `GET /api/v1/stress?ms=200` (demo only, enabled by `ENABLE_STRESS_ENDPOINT=true`) burns CPU on purpose so the
  demo can trigger scaling with a load generator (`hey`).
- **Self-healing:** liveness probes restart a hung container, the Deployment replaces deleted pods,
  and `preStop` (5 s pause so the load balancer stops routing first) plus `tini` forwarding `SIGTERM`
  mean a pod being removed doesn't drop requests.

### Run locally with Docker

1. Create `.env` in the repo root (never commit it):
   ```
   RECIPEAPI_KEY=...
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   VITE_FIREBASE_MEASUREMENT_ID=...
   ```
2. Start everything with three API replicas:
   ```bash
   docker compose up --build --scale api=3
   ```
3. Open <http://localhost>, and watch the balancing:
   ```bash
   for i in $(seq 1 9); do curl -s http://localhost/api/v1/whoami; echo; done
   ```

Without Docker, the API alone runs with `cd server && npm ci && RECIPEAPI_KEY=... npm start` (port 3000). The recipe API also needs Firebase Admin credentials (`FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`, see `server/auth.js`). During `npm run dev`, Vite proxies `/api` to `http://localhost:3000`.

### API (server/)

Express 5 with ES modules. [`server/server.js`](server/server.js) loads `.env` (repo root first, then `server/.env`), enables JSON body parsing and mounts, in this order:

1. [`server/healthRoutes.js`](server/healthRoutes.js): adds the `X-Served-By` header to every response and serves `/health`, `/api/v1/whoami` and `/api/v1/stress`.
2. [`server/recipeRoutes.js`](server/recipeRoutes.js) at `/api/v1/recipes-external`: proxies [recipeapi.io](https://recipeapi.io) through [`src/services/recipeService.js`](src/services/recipeService.js) using `RECIPEAPI_KEY`.
3. [`server/recipeInternalRoute.js`](server/recipeInternalRoute.js) at `/api/v1`: Spoonful recipes, comments, votes and favourites. The work happens in [`src/services/recipeInternalService.js`](src/services/recipeInternalService.js), which validates input, checks roles and reads and writes Firestore through the Admin SDK ([`server/adminDb.js`](server/adminDb.js)).
4. `notFoundHandler` and then `errorHandler` (see [Error handling](#error-handling)).

Routers handle HTTP only: they read the request, call a service, and set the status and body. Every handler wraps its work in `try` and calls `next(error)` on failure.

**Auth** ([`server/auth.js`](server/auth.js)): clients send `Authorization: Bearer <Firebase ID token>`. `requireAuth` rejects requests without a valid token. `optionalAuth` accepts anonymous requests. Both set `req.user = { id, role }`, with the role read from the `users` collection (default `user`).

#### Ops and demo routes

| Method | Path | Response |
| --- | --- | --- |
| GET | `/health` | `200 {"status":"ok"}` (used by probes) |
| GET | `/api/v1/whoami` | `200 {"hostname":"<pod name>"}` |
| GET | `/api/v1/stress?ms=N` | **Demo only**: CPU busy-loop for N ms (default 200, max 2000). `400` for a bad `ms`, `404` unless `ENABLE_STRESS_ENDPOINT=true` |

#### Recipe API (`/api/v1`)

Successful responses use `{ "data": ... }`. Creates return `201` with a `Location` header. Deletes and favourite changes return `204` with no body.

| Method | Path | Who can call it |
| --- | --- | --- |
| GET | `/api/v1/recipes` | Anyone. Query: `q`, `ingredients`, `matchAll`, `maxTime`, `difficulty`, `cuisine`, `mealType`, `diets`, `authorId`, `sort` (`top` / `new` / `quick`). Unknown keys give `400`. |
| POST | `/api/v1/recipes` | Chef (`creator`) or admin |
| GET | `/api/v1/recipes/:recipeId` | Anyone. With a valid token, the response includes `viewer.vote` and `viewer.favourited`. |
| PUT | `/api/v1/recipes/:recipeId` | Recipe owner or admin |
| DELETE | `/api/v1/recipes/:recipeId` | Recipe owner or admin |
| GET | `/api/v1/recipes/:recipeId/comments` | Anyone |
| POST | `/api/v1/recipes/:recipeId/comments` | Signed in |
| DELETE | `/api/v1/recipes/:recipeId/comments/:commentId` | Comment author, recipe owner or admin |
| PUT | `/api/v1/recipes/:recipeId/votes` | Signed in. Body `{ "direction": "up" \| "down" }` |
| DELETE | `/api/v1/recipes/:recipeId/votes` | Signed in |
| PUT | `/api/v1/users/me/favourites/:recipeId` | Signed in |
| DELETE | `/api/v1/users/me/favourites/:recipeId` | Signed in |
| GET | `/api/v1/users/:userId/favourites` | Signed in |

#### External recipes (`/api/v1/recipes-external`)

These routes return recipeapi.io JSON as-is, without the `{ data }` wrapper. Upstream failures become `502 UPSTREAM_ERROR`.

| Method | Path | Response |
| --- | --- | --- |
| GET | `/api/v1/recipes-external` | Search results, with the query string passed through |
| GET | `/api/v1/recipes-external/:id` | One external recipe |

#### Error handling

Both handlers live in [`server/healthRoutes.js`](server/healthRoutes.js) and are mounted after every router.

`errorHandler` receives everything passed to `next(error)`:

- **`HttpError`** (from [`server/httpError.js`](server/httpError.js)): sent through `sendProblem` as `Content-Type: application/problem+json`. A `401` also sets `WWW-Authenticate: Bearer`.
- **Malformed JSON body** (`entity.parse.failed`): `400 {"error":"Invalid JSON body"}`.
- **Anything else**: logged on the server, then `{"error":"Internal server error"}` with `err.status` or `500`. Internal details never reach the client.

`notFoundHandler` answers unmatched paths with `404 {"error":"Not found","path":"<url>"}`. A missing recipe, comment or user inside the recipe API is an `HttpError` and uses the problem format.

Problem body:

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "One or more request fields are invalid.",
  "code": "VALIDATION_ERROR",
  "errors": [{ "pointer": "/title", "message": "Must be at least 3 characters after trim." }]
}
```

`errors` appears only on validation failures and lists every invalid field. Clients should branch on `code`.

| Status | `code` | Raised by |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | `validationError(errors)`: bad query, body, unknown or server-owned fields, `null` values |
| 401 | `UNAUTHORIZED` | `unauthorizedError()`: missing or invalid token. `requireAuth` and `optionalAuth` send this directly. |
| 403 | `FORBIDDEN` | `forbiddenError()`: wrong role or not the owner |
| 404 | `NOT_FOUND`, `RECIPE_NOT_FOUND`, `COMMENT_NOT_FOUND`, `USER_NOT_FOUND` | `notFoundError()` and the recipe service |
| 500 | `INTERNAL_ERROR` | Unexpected failures inside the recipe service (logged, generic `detail`) |
| 502 | `UPSTREAM_ERROR` | `upstreamError(error)`: recipeapi.io failed or was unreachable |

### Run on GKE

Full copy-paste commands are in **[deploy/README.md](deploy/README.md)**. In short:

```bash
# build & push both images to Artifact Registry (linux/amd64), then:
gcloud container clusters create-auto spoonful --region=europe-west2
kubectl create secret generic spoonful-secrets --from-literal=RECIPEAPI_KEY="$RECIPEAPI_KEY"
kubectl kustomize k8s | sed "s/PROJECT_ID/$PROJECT_ID/g" | kubectl apply -f -
kubectl get svc        # external IPs
# ... record DEMO.md ...
gcloud container clusters delete spoonful --region=europe-west2   # stop paying
```

**Secrets:** `.env` and `k8s/secret.yaml` are gitignored. Only `k8s/secret.example.yaml`
(placeholder values) is committed. The API key lives in a Kubernetes Secret and the
Firebase web config is passed as build args.

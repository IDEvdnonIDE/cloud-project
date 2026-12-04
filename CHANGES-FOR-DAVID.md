# Changes to `server/` for David to confirm

Branch `docker-scaling` is cut from `origin/externa-api` at `205c223` ("setup NodeJS server").
Your route logic isn't touched: `GET /api/v1/recipes` still returns `"hola from backend"`,
and the commented-out recipeapi.io call is left for you to finish.

## Changes to your files

| File | Change | Why |
| --- | --- | --- |
| `server/package.json` | Added `"start": "node server.js"` and changed `"main"` from `index.js` to `server.js` | The Docker image and `npm start` need a start command, and `index.js` doesn't exist. |
| `server/recipeService.js` | `import.meta.env.RECIPEAPI_KEY` → `process.env.RECIPEAPI_KEY` (one line) | `import.meta.env` only exists in Vite. In Node it's undefined, so the key would always be missing. The key is now injected at runtime by Docker (`.env`) or Kubernetes (Secret). |
| `server/server.js` | Imports `healthRoutes.js`. Mounts it **before** your recipe routes and the JSON 404 / error handlers **after** them (6 added lines, nothing removed). | Health checks for Docker/Kubernetes, and JSON errors instead of Express's HTML pages. |

## New file (mine): `server/healthRoutes.js`

| Route | Response | Used for |
| --- | --- | --- |
| `GET /health` | `200 {"status":"ok"}` | Docker `HEALTHCHECK`, Kubernetes readiness/liveness probes |
| `GET /api/v1/whoami` | `200 {"hostname":"<pod name>"}` | Demo: shows which pod answered |
| `GET /api/v1/stress?ms=200` | `200 {"hostname","burnedMs"}`, or `400` for a bad `ms` | **Demo only.** Busy-loops for up to 2000 ms so the autoscaler reacts. Returns `404` unless `ENABLE_STRESS_ENDPOINT=true`. |
| anything unknown | `404 {"error":"Not found","path":...}` | JSON 404 |
| malformed JSON body | `400 {"error":"Invalid JSON body"}` | |
| uncaught error | `500 {"error":"Internal server error"}`, or `err.status` if the error has one | |

Every response, including yours, gets an `X-Served-By: <hostname>` header.

## Things to keep in mind when you finish the recipe route

- Read the key with `process.env.RECIPEAPI_KEY`. Locally, run
  `RECIPEAPI_KEY=... npm start`, or put it in the root `.env` for `docker compose`.
- Return proper status codes, e.g. `res.status(502).json(...)` when recipeapi.io fails,
  as in your commented-out code. If you `throw` an error that has a `.status`, the error handler uses it.
- `GET` requests normally have no body, so `getExRecipes(req.body)` will get `{}`. You probably
  want `req.query` (e.g. `/api/v1/recipes?q=pasta&cuisine=italian`). Also note
  `filters.ingredients.length` throws if `ingredients` is missing.
- The `fetch` response still needs `await response.json()` and a `return`.

## Not changed

- Nothing in `src/` (frontend) except what came in by merging `origin/main` (Gianluca's
  `VITE_FIREBASE_*` env config, needed for the Docker build).
- `server/package-lock.json` is unchanged and works with `npm ci`.

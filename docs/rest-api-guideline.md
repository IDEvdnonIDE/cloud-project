# REST API writing guideline (Node.js / Express)

Rules for every new HTTP endpoint under `server/`. Follow these before copying patterns from the live recipes proxy.

## Project context

- **Live server:** Express 5, ES modules. Entry point is [`server/server.js`](../server/server.js). It mounts routers under `/api/v1/...`.
- **Current proxy:** [`../server/recipeExternalRoutes.js`](../server/recipeExternalRoutes.js) + [`server/recipeService.js`](../server/recipeService.js) forward to `recipeapi.io`. Vite proxies `/api` to `http://localhost:3000` ([`vite.config.js`](../vite.config.js)). The React client calls that from [`src/services/externalApi.js`](../src/services/externalApi.js).
- **App data today:** Most reads and writes still go to Firestore from the browser ([`src/services/api.js`](../src/services/api.js)). New Node handlers should move those operations behind this REST API.
- **Draft contracts:** [`src/components/api/Recipe.json`](../src/components/api/Recipe.json) and [`src/components/api/user.json`](../src/components/api/user.json) describe intended shapes. Prefer this guide when a draft path conflicts with REST (see [Paths to avoid](#paths-to-avoid)).

### Do not copy from the live proxy

These behaviours are temporary and are **not** the standard for new work:

- Error body `{ "error": "Failed to get recipes" }` instead of the Problem shape.
- Returning `{ data: [], links: {}, meta: {} }` on upstream failure (fake empty success).
- `GET /:id` with no try/catch and no `404` / `502` handling.

---

## Server layout

Keep `server.js` thin: create the app, enable JSON parsing, mount routers, listen.

```js
import express from "express";
import recipeRoutes from "./recipeExternalRoutes.js";
import userRoutes from "./userRoutes.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use("/api/v1/recipes", recipeRoutes);
app.use("/api/v1/users", userRoutes);

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
```

| Layer | Responsibility |
| --- | --- |
| `*Routes.js` | HTTP only: read `req`, call a service, set status and body |
| `*Service.js` | Firestore, upstream `fetch`, business rules |
| Shared helper (e.g. `httpError.js`) | Build Problem responses |

One router file per collection. Do not put Firestore or third-party `fetch` inside route handlers.

---

## URLs and resources

- Prefix every public path with `/api/v1`.
- Use **plural nouns**, not verbs: `/recipes`, not `/createRecipe` or `/getRecipes`.
- Nest at most **two** levels: `/recipes/{recipeId}/comments`.
- Query parameter names are the public API names the app already uses (`q`, `ingredients`, `difficulty`, `cuisine`, `mealType`, `sort`). Do not expose Firestore field names as query keys.

### Spoonful resource map

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/recipes` | List / filter public recipes |
| `POST` | `/api/v1/recipes` | Create a recipe (chef) |
| `GET` | `/api/v1/recipes/{recipeId}` | Get one recipe |
| `PUT` | `/api/v1/recipes/{recipeId}` | Replace editable fields |
| `DELETE` | `/api/v1/recipes/{recipeId}` | Delete recipe |
| `GET` | `/api/v1/recipes/{recipeId}/comments` | List comments |
| `POST` | `/api/v1/recipes/{recipeId}/comments` | Add a comment |
| `PUT` | `/api/v1/recipes/{recipeId}/votes` | Set vote; body `{ "direction": "up" \| "down" }` |
| `DELETE` | `/api/v1/recipes/{recipeId}/votes` | Clear the caller's vote |
| `PUT` | `/api/v1/users/me/favourites/{recipeId}` | Save favourite |
| `DELETE` | `/api/v1/users/me/favourites/{recipeId}` | Remove favourite |
| `GET` | `/api/v1/users/me` | Current user profile |
| `PATCH` | `/api/v1/users/me` | Update current profile |
| `GET` | `/api/v1/users/{userId}` | Public user / chef profile |

**Vote semantics:** `PUT` with the same `direction` the caller already has clears the vote (toggle), matching the draft `VoteResult` contract. Prefer `DELETE /votes` when the client explicitly clears without toggling.

### Paths to avoid

These draft or ad-hoc paths are **not** REST. Do not implement them:

| Avoid | Use instead |
| --- | --- |
| `/recipes/{recipeId}/edit` | `PUT /recipes/{recipeId}` |
| `/recipes/{recipeId}/votes/up` | `PUT /recipes/{recipeId}/votes` with `{ "direction": "up" }` |
| `/recipes/{recipeId}/votes/down` | `PUT /recipes/{recipeId}/votes` with `{ "direction": "down" }` |
| `/customer-profile` | `GET` / `PATCH /users/me` |
| `/chef` | `GET /users/{userId}` |

---

## HTTP methods and status codes

| Method | Meaning | Typical success |
| --- | --- | --- |
| `GET` | Read only; safe to repeat | `200` |
| `POST` | Create | `201` + `Location` header |
| `PUT` | Replace / set one resource (idempotent) | `200` |
| `PATCH` | Partial update | `200` |
| `DELETE` | Remove (idempotent) | `204` (no body) |

Rules:

- Never use `GET` to change state.
- An empty list is still `200` with `"data": []`. Never use `404` for “no matches”.
- Missing single resource → `404`.
- On create, set `Location` to the new resource URL, e.g. `/api/v1/recipes/{id}`.

```js
router.post("/", async (req, res, next) => {
  try {
    const recipe = await createRecipe(req.body, req.user);
    res
      .status(201)
      .location(`/api/v1/recipes/${recipe.id}`)
      .json({ data: recipe });
  } catch (err) {
    next(err);
  }
});
```

---

## Request and response bodies

Conventions (aligned with the draft OpenAPI files):

- JSON only; field names in **camelCase**.
- Timestamps are **UTC** ISO-8601 strings (`format: date-time`).
- Success for one resource: `{ "data": { ... } }`.
- Success for a list:

```json
{
  "data": []
}
```

- Clients **must not** send server-owned fields: `id`, `authorId`, `createdAt`, `updatedAt`, `ups`, `downs`, `commentCount`. The server assigns them (e.g. `authorId` from the Firebase token).
- Recipe photos: upload the file to object storage first; the JSON body may only carry an `http(s)` URL (live field `image` / draft `photoUrl`). No base64 data URIs or raw bytes in the body.
- Reject **unknown** input fields and explicit **`null`** unless the field is documented as nullable → `400` with field errors.
- Prefer flat response objects; avoid deep nesting beyond what the draft schemas already define.

---

## Errors

Every failure uses one **Problem** body and `Content-Type: application/problem+json` (same shape as `Problem` in `Recipe.json`):

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "One or more request fields are invalid.",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "pointer": "/prepTime",
      "message": "Must be an integer from 0 to 720."
    }
  ]
}
```

| Status | When | Example `code` |
| --- | --- | --- |
| `400` | Invalid body or query | `VALIDATION_ERROR` |
| `401` | Missing, invalid, or expired Firebase ID token | `UNAUTHENTICATED` |
| `403` | Signed in but role / ownership forbids the action | `FORBIDDEN` |
| `404` | Resource does not exist | `RECIPE_NOT_FOUND` |
| `409` | Conflict (e.g. duplicate state) | `CONFLICT` |
| `429` | Rate limited | `RATE_LIMITED` |
| `500` | Unexpected server failure (no internal details) | `INTERNAL_ERROR` |
| `502` | Upstream `recipeapi.io` (or similar) failed | `UPSTREAM_ERROR` |

Rules:

- Return **all** validation failures in one response (`errors` array), not one field at a time.
- `status` in the body must match the HTTP status.
- Clients should key off `code`, not parse `detail`.
- Never turn an upstream failure into an empty `200`.

Shared helper sketch:

```js
export function sendProblem(res, { status, title, detail, code, errors }) {
  res.status(status).type("application/problem+json").json({
    type: "about:blank",
    title,
    status,
    detail,
    code,
    ...(errors ? { errors } : {}),
  });
}
```

---

## Auth and roles

Roles match the product README / Firestore rules:

| Role | Access |
| --- | --- |
| Guest (no token) | Read public recipes and public profiles |
| `user` | Vote, comment, favourite, edit own profile |
| `creator` (chef) | All of the above + create / edit / delete **own** recipes |
| `admin` | Moderate: delete any recipe, comment, or vote |

- Public **reads** of recipes need no `Authorization` header.
- All **writes** (and private profile reads such as `/users/me`) require:

  `Authorization: Bearer <Firebase ID token>`

- Verify the token on the server; set `req.user` (uid, role). Do not trust `authorId` or role from the request body.
- Wrong or missing role → `403`. Missing / bad token on a protected route → `401` with `WWW-Authenticate: Bearer`.

---

## Worked example: `POST /api/v1/recipes/:recipeId/comments`

End-to-end pattern for adding one write endpoint. The snippets below are the **target** shape for new work. They are illustrative — this guide does not ship these files. Do not copy the live proxy error handling in [`../server/recipeExternalRoutes.js`](../server/recipeExternalRoutes.js) (see [Do not copy from the live proxy](#do-not-copy-from-the-live-proxy)).

### 1. Contract first

| | |
| --- | --- |
| Method / path | `POST /api/v1/recipes/{recipeId}/comments` |
| Who | Signed-in `user`, `creator`, or `admin` |
| Request body | `{ "body": "Loved the sauce." }` only — no `id`, `authorId`, `recipeId`, or `createdAt` |
| Success | `201`, `Location: /api/v1/recipes/{recipeId}/comments/{commentId}`, `{ "data": { ...Comment } }` |
| Errors | `400` `VALIDATION_ERROR`, `401` `UNAUTHENTICATED`, `404` `RECIPE_NOT_FOUND` |

### 2. Shared Problem helper

Throw a small error from services; let a central handler call `sendProblem`. Live [`server/healthRoutes.js`](../server/healthRoutes.js) still responds with `{ "error": "..." }` — **new** endpoints should use the Problem shape instead.

```js
// server/httpError.js (illustrative)
export function sendProblem(res, { status, title, detail, code, errors }) {
  res.status(status).type("application/problem+json").json({
    type: "about:blank",
    title,
    status,
    detail,
    code,
    ...(errors ? { errors } : {}),
  });
}

export class HttpError extends Error {
  constructor({ status, title, detail, code, errors }) {
    super(detail);
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.code = code;
    this.errors = errors;
  }
}

// In errorHandler: if (err instanceof HttpError) return sendProblem(res, err);
```

### 3. Service (business logic only)

```js
// server/commentService.js (illustrative)
import { HttpError } from "./httpError.js";

const ALLOWED = new Set(["body"]);

export async function createComment(recipeId, input, user) {
  if (!user?.id) {
    throw new HttpError({
      status: 401,
      title: "Unauthorized",
      detail: "A valid Firebase ID token is required.",
      code: "UNAUTHENTICATED",
    });
  }

  const unknown = Object.keys(input).filter((k) => !ALLOWED.has(k));
  if (unknown.length || input.body === null) {
    throw new HttpError({
      status: 400,
      title: "Bad Request",
      detail: "One or more request fields are invalid.",
      code: "VALIDATION_ERROR",
      errors: unknown.map((k) => ({
        pointer: `/${k}`,
        message: "Unknown field.",
      })),
    });
  }

  const text = typeof input.body === "string" ? input.body.trim() : "";
  if (!text || text.length > 1000) {
    throw new HttpError({
      status: 400,
      title: "Bad Request",
      detail: "One or more request fields are invalid.",
      code: "VALIDATION_ERROR",
      errors: [{ pointer: "/body", message: "Must be 1–1000 characters after trim." }],
    });
  }

  const recipe = await findRecipeById(recipeId); // Firestore or your data layer
  if (!recipe) {
    throw new HttpError({
      status: 404,
      title: "Not Found",
      detail: "Recipe not found.",
      code: "RECIPE_NOT_FOUND",
    });
  }

  const comment = {
    id: `c${Date.now().toString(36)}`,
    recipeId,
    authorId: user.id, // from the verified token — never from the body
    body: text,
    createdAt: new Date().toISOString(),
  };
  await saveComment(comment);
  return comment;
}
```

### 4. Route (HTTP only)

Mount under the existing recipes router. No Firestore or upstream `fetch` in this file.

```js
// In server/recipeExternalRoutes.js (illustrative addition)
import { createComment } from "./commentService.js";
// requireAuth: verifies Bearer token and sets req.user — implement once, reuse.

router.post("/:recipeId/comments", requireAuth, async (req, res, next) => {
  try {
    const comment = await createComment(req.params.recipeId, req.body, req.user);
    res
      .status(201)
      .location(`/api/v1/recipes/${req.params.recipeId}/comments/${comment.id}`)
      .json({ data: comment });
  } catch (err) {
    next(err);
  }
});
```

### 5. Mount in `server.js`

Comments stay under recipes, so **no new** `app.use` is required if you add the route on `recipeRoutes`:

```js
app.use("/api/v1/recipes", recipeRoutes);
```

For a **new collection** (for example users), add `userRoutes.js` + `userService.js` and mount `app.use("/api/v1/users", userRoutes)` the same way. Keep `notFoundHandler` / `errorHandler` **after** all routers.

### 6. Smoke-test

Local (Vite `/api` proxy or Compose `lb` on port 80):

```bash
curl -sS -X POST "http://localhost/api/v1/recipes/RECIPE_ID/comments" \
  -H "Authorization: Bearer FIREBASE_ID_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"body":"Loved the sauce."}'
```

Expect `201`, a `Location` header, and `{ "data": { "id", "recipeId", "authorId", "body", "createdAt" } }`.

In GKE, public HTTPS is terminated at the Ingress ([`k8s/optional-https/`](../k8s/optional-https/)); Express still listens on HTTP inside the cluster — do not put TLS in the route handler.

---

## Checklist: add one endpoint

Follow the [worked example](#worked-example-post-apiv1recipesrecipeidcomments) once, then use this short form for every new endpoint:

1. Choose method + path from the [resource map](#spoonful-resource-map) (or extend it with plural nouns only).
2. Document required / optional fields, query params, and who may call it.
3. Pick success status (`200` / `201` + `Location` / `204`) and a success JSON example (`{ data }`).
4. List error statuses and stable `code` values.
5. Add or update a draft operation in `src/components/api/Recipe.json` or `user.json` when the contract should be recorded (optional for tiny internal-only helpers; required before calling the endpoint from the React app).
6. Implement `*Routes.js` (thin) + `*Service.js` (logic).
7. Mount the router in `server.js` under `/api/v1/...` if it is a new collection.
8. Reject unknown fields and nulls; assign ids and `authorId` on the server.
9. Return Problem JSON for every failure path, including upstream `502`.
10. Smoke-test through the Vite `/api` proxy or Compose `lb` the same way `externalApi.js` calls the recipes proxy.

---

## Quick reference

```
GET    /api/v1/recipes
POST   /api/v1/recipes
GET    /api/v1/recipes/:recipeId
PUT    /api/v1/recipes/:recipeId
DELETE /api/v1/recipes/:recipeId
GET    /api/v1/recipes/:recipeId/comments
POST   /api/v1/recipes/:recipeId/comments
PUT    /api/v1/recipes/:recipeId/votes
DELETE /api/v1/recipes/:recipeId/votes
GET    /api/v1/users/me
PATCH  /api/v1/users/me
PUT    /api/v1/users/me/favourites/:recipeId
DELETE /api/v1/users/me/favourites/:recipeId
GET    /api/v1/users/:userId
```

JSON camelCase · UTC timestamps · `{ data }` · Problem errors · Bearer Firebase token on writes · no verbs in paths.

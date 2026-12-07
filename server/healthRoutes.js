/**
 * Operational routes for Docker / Kubernetes (added by Heer for the scaling demo).
 * Kept separate from David's recipe routes so his files stay untouched.
 *
 *   GET /health            200 {"status":"ok"}  - Docker HEALTHCHECK + Kubernetes probes
 *   GET /api/v1/whoami     200 {"hostname":...} - shows which pod/container answered
 *   GET /api/v1/stress?ms= 200 {...}            - DEMO ONLY: burns CPU so the autoscaler reacts
 *
 * Also exports notFoundHandler (JSON 404) and errorHandler (JSON 400/500), which
 * server.js mounts after all other routes.
 *
 * Environment variables:
 *   ENABLE_STRESS_ENDPOINT  "true" to enable /api/v1/stress (set in docker-compose.yml and
 *                           k8s/api-deployment.yaml). Any other value gives a 404, so the
 *                           endpoint can't be abused when the flag is off.
 */
import os from 'node:os';
import express from 'express';
import { HttpError, sendProblem } from './httpError.js';

// In Kubernetes this is the pod name, in Docker the container id.
const HOSTNAME = os.hostname();

// The stress endpoint never burns more than this per request.
const MAX_STRESS_MS = 2000;

const router = express.Router();

// Tag every response (including David's routes) with the replica that served it,
// so `curl -i` shows the load balancing too.
router.use((req, res, next) => {
  res.set('X-Served-By', HOSTNAME);
  next();
});

// Liveness/readiness check: cheap, no external calls, so a slow recipe API
// never makes Kubernetes restart healthy pods.
router.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Which replica answered? Used by the curl loop in DEMO.md.
router.get('/api/v1/whoami', (req, res) => {
  res.status(200).json({ hostname: HOSTNAME });
});

// DEMO ONLY: busy-loops for `ms` milliseconds (default 200, max 2000) to create
// CPU load for the HorizontalPodAutoscaler. Not part of the Spoonful API.
router.get('/api/v1/stress', (req, res) => {
  if (process.env.ENABLE_STRESS_ENDPOINT !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  const requested = req.query.ms === undefined ? 200 : Number(req.query.ms);
  if (!Number.isFinite(requested) || requested < 1) {
    return res.status(400).json({ error: 'ms must be a positive number' });
  }
  const ms = Math.min(Math.round(requested), MAX_STRESS_MS);

  const end = Date.now() + ms;
  let x = 0;
  while (Date.now() < end) x += Math.sqrt(x + 1); // deliberate CPU work

  res.status(200).json({ hostname: HOSTNAME, burnedMs: ms });
});

/** Any route nothing else matched: JSON 404 instead of Express's HTML page. */
export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not found', path: req.originalUrl });
}

/** Malformed JSON bodies -> 400; anything unexpected -> 500 (details only in the logs). */
// Express recognises error handlers by their 4 arguments, so `next` must stay.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return sendProblem(res, err);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  console.error(err);
  res.status(err.status || 500).json({ error: 'Internal server error' });
}

export default router;

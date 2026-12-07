/**
 * Firebase ID token auth for Express.
 *
 * Credentials (pick one):
 *   FIREBASE_SERVICE_ACCOUNT_JSON  — full service-account JSON as a string
 *   GOOGLE_APPLICATION_CREDENTIALS — path to a service-account JSON file
 *
 * Project id: FIREBASE_PROJECT_ID or VITE_FIREBASE_PROJECT_ID
 */
import admin from "firebase-admin";
import { getApps as getClientApps, initializeApp as initClientApp } from "firebase/app";
import { doc, getDoc, getFirestore } from "firebase/firestore";
import { sendProblem, unauthorizedError } from "./httpError.js";

function projectId() {
  return process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
}

function initAdmin() {
  if (admin.apps.length) return admin.app();

  const pid = projectId();
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (json) {
    const cred = JSON.parse(json);
    return admin.initializeApp({
      credential: admin.credential.cert(cred),
      projectId: cred.project_id || pid,
    });
  }

  // GOOGLE_APPLICATION_CREDENTIALS path is picked up by applicationDefault().
  return admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: pid,
  });
}

function clientDb() {
  if (!getClientApps().length) {
    const pid = projectId();
    if (!pid) throw new Error("FIREBASE_PROJECT_ID / VITE_FIREBASE_PROJECT_ID is not set");
    initClientApp({
      apiKey: process.env.VITE_FIREBASE_API_KEY,
      authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: pid,
      storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.VITE_FIREBASE_APP_ID,
    });
  }
  return getFirestore(getClientApps()[0]);
}

async function loadUser(uid) {
  const snap = await getDoc(doc(clientDb(), "users", uid));
  const role = snap.exists() ? snap.data().role || "user" : "user";
  return { id: uid, role };
}

function bearerToken(req) {
  const header = req.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function authenticate(req) {
  const token = bearerToken(req);
  if (!token) throw unauthorizedError();
  try {
    initAdmin();
    const decoded = await admin.auth().verifyIdToken(token);
    req.user = await loadUser(decoded.uid);
  } catch (error) {
    if (error.name === "HttpError") throw error;
    throw unauthorizedError();
  }
}

/** Require a valid Firebase ID token; sets req.user = { id, role }. */
export async function requireAuth(req, res, next) {
  try {
    await authenticate(req);
    next();
  } catch (error) {
    if (error.name === "HttpError") return sendProblem(res, error);
    return sendProblem(res, unauthorizedError());
  }
}

/** Verify token when present; otherwise req.user = null. */
export async function optionalAuth(req, res, next) {
  try {
    const token = bearerToken(req);
    if (!token) {
      req.user = null;
      return next();
    }
    await authenticate(req);
    next();
  } catch (error) {
    if (error.name === "HttpError") return sendProblem(res, error);
    return sendProblem(res, unauthorizedError());
  }
}

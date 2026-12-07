import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import { initAdmin } from "./auth.js";

/** Firestore via the Admin SDK (bypasses security rules). */
export function adminDb() {
  initAdmin();
  return getFirestore();
}

export { FieldPath, FieldValue };

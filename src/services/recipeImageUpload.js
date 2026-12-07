import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "./firebase";

export const MAX_RECIPE_IMAGE_BYTES = 800 * 1024;

function safeFileName(name) {
  return String(name || "photo")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "photo";
}

/**
 * Upload a recipe photo to Firebase Storage and return its HTTPS download URL.
 * @param {File} file
 * @param {string} userId
 */
export async function uploadRecipeImage(file, userId) {
  if (!userId) throw new Error("Please log in first.");
  if (!file || !(file instanceof File)) throw new Error("Please choose an image file.");
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  if (file.size > MAX_RECIPE_IMAGE_BYTES) {
    throw new Error("Please choose an image under 800 KB.");
  }

  const path = `recipes/${userId}/${Date.now()}-${safeFileName(file.name)}`;
  const objectRef = ref(storage, path);
  await uploadBytes(objectRef, file, { contentType: file.type });
  return getDownloadURL(objectRef);
}

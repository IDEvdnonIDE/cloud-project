// Spoonful client API. Recipe CRUD / votes / comments / favourites go through the
// Express REST API; users, facets, chefs and admin still use Firestore.
import app, { auth, db } from './firebase';
import { getApps, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc,
  query, where, writeBatch, increment, documentId, getCountFromServer,
} from 'firebase/firestore';
import { MEAL_TYPES, DIETS, DIFFICULTIES, ROLES } from '../utils/constants';
import { normalizeIngredientSteps, parseIngredientSteps } from '../utils/format';

/* ----------------------------- Helpers ----------------------------- */

const RECIPES_API = '/api/v1/recipes';
const recipesCol = collection(db, 'recipes');
const votesCol   = collection(db, 'votes');
const commentsCol = collection(db, 'comments');
const usersCol   = collection(db, 'users');

function requireUser(user) {
  if (!user) throw new Error('Please log in first.');
}

const isAdmin = (user) => user?.role === 'admin';

function requireAdmin(user) {
  requireUser(user);
  if (!isAdmin(user)) throw new Error('Only admins can do this.');
}

function requireCreator(user) {
  requireUser(user);
  if (user.role !== 'creator' && !isAdmin(user)) throw new Error('Only chefs can manage recipes.');
}

function sanitizeRecipe(data) {
  return {
    title: data.title.trim(),
    description: data.description.trim(),
    emoji: data.emoji || '🍽️',
    image: data.image || '',
    prepTime: Math.max(0, Number(data.prepTime) || 0),
    cookTime: Math.max(0, Number(data.cookTime) || 0),
    servings: Math.max(1, Number(data.servings) || 1),
    difficulty: DIFFICULTIES.includes(data.difficulty) ? data.difficulty : 'Easy',
    cuisine: data.cuisine.trim(),
    mealType: data.mealType,
    tags: data.tags || [],
    ingredients: data.ingredients
      .filter((ing) => ing.name.trim())
      .map((ing) => ({
        qty: ing.qty === '' || ing.qty === null || ing.qty === undefined ? null : Number(ing.qty),
        unit: (ing.unit || '').trim(),
        step: normalizeIngredientSteps(ing.step),
        name: ing.name.trim(),
      })),
    steps: data.steps.map((s) => (typeof s === 'string' ? s : s.text || '').trim()).filter(Boolean),
  };
}

function assertIngredientSteps(ingredients, stepCount) {
  for (let index = 0; index < ingredients.length; index += 1) {
    const nums = parseIngredientSteps(ingredients[index].step);
    if (!nums.length || nums.some((n) => !Number.isInteger(n) || n < 1 || n > stepCount)) {
      throw new Error(`Ingredient ${index + 1} needs valid step numbers from 1 to ${stepCount}.`);
    }
  }
}

async function idToken(required = false) {
  const token = await auth.currentUser?.getIdToken();
  if (required && !token) throw new Error('Please log in first.');
  return token || null;
}

async function recipeApi(path, { method = 'GET', body, auth: needsAuth = false } = {}) {
  const headers = {};
  const token = await idToken(needsAuth);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${RECIPES_API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || payload.error || `Request failed (${response.status})`);
  }
  return payload.data !== undefined ? payload.data : payload;
}

function myVoteFromDirection(vote) {
  if (vote === 'up') return 1;
  if (vote === 'down') return -1;
  return 0;
}

function buildListQuery(filters = {}) {
  const params = new URLSearchParams();
  const {
    q = '',
    ingredients = [],
    matchAll = false,
    maxTime = 0,
    difficulty = '',
    cuisine = '',
    mealType = '',
    diets = [],
    authorId = '',
    sort = 'top',
  } = filters;

  if (q) params.set('q', q);
  if (ingredients.length) params.set('ingredients', ingredients.join(','));
  if (matchAll) params.set('matchAll', 'true');
  if (maxTime) params.set('maxTime', String(maxTime));
  if (difficulty) params.set('difficulty', difficulty);
  if (cuisine) params.set('cuisine', cuisine);
  if (mealType) params.set('mealType', mealType);
  if (diets.length) params.set('diets', diets.join(','));
  if (authorId) params.set('authorId', authorId);
  if (sort && sort !== 'match') params.set('sort', sort);
  else if (sort === 'match') params.set('sort', 'top');
  return params;
}

/**
 * Fetch user docs for a set of UIDs, returned as { uid: {id, name, avatar} }.
 * Uses batched `in` queries (max 30 IDs per query).
 */
async function fetchAuthors(uids) {
  const unique = [...new Set(uids.filter(Boolean))];
  if (!unique.length) return {};
  const map = {};
  for (let i = 0; i < unique.length; i += 30) {
    const batch = unique.slice(i, i + 30);
    const snap = await getDocs(query(usersCol, where(documentId(), 'in', batch)));
    snap.forEach((d) => {
      const u = d.data();
      map[d.id] = { id: d.id, name: u.name, avatar: u.avatar };
    });
  }
  return map;
}

/** Attach computed fields (totalTime, score) and author info to a recipe doc. */
function enrich(recipe, authors) {
  const ups = recipe.ups || 0;
  const downs = recipe.downs || 0;
  return {
    ...recipe,
    totalTime: (Number(recipe.prepTime) || 0) + (Number(recipe.cookTime) || 0),
    ups,
    downs,
    score: ups - downs,
    commentCount: recipe.commentCount || 0,
    author: authors[recipe.authorId] || { id: recipe.authorId, name: 'Unknown chef', avatar: '🧑‍🍳' },
  };
}

/* ----------------------------- Recipes ----------------------------- */

export async function getRecipes(filters = {}) {
  const params = buildListQuery(filters);
  const list = await recipeApi(`?${params.toString()}`);
  const recipes = Array.isArray(list) ? list : [];

  // Client-side match metadata for ingredient search (server filters but does not score matches).
  if (filters.ingredients?.length) {
    const wanted = filters.ingredients.map((x) => x.toLowerCase());
    const withMatch = recipes.map((r) => {
      const names = (r.ingredients || []).map((x) => x.name.toLowerCase());
      const matched = wanted.filter((w) => names.some((n) => n.includes(w))).length;
      return { ...r, matched, matchTotal: wanted.length };
    });
    if (filters.sort === 'match') {
      withMatch.sort((a, b) => (b.matched || 0) - (a.matched || 0) || b.score - a.score);
    }
    return withMatch;
  }
  return recipes;
}

export async function getRecipe(id) {
  return recipeApi(`/${id}`, { auth: false });
}

export async function getRecipesByIds(ids = []) {
  if (!ids.length) return [];
  const results = [];
  // Firestore `in` supports up to 30 values per query
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const snap = await getDocs(query(recipesCol, where(documentId(), 'in', chunk)));
    snap.forEach((d) => results.push({ id: d.id, ...d.data() }));
  }
  const authors = await fetchAuthors(results.map((r) => r.authorId));
  // Return in the same order as the input ids, skip missing
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  return ids.filter((id) => byId[id]).map((id) => enrich(byId[id], authors));
}

export async function getFacets() {
  const snap = await getDocs(recipesCol);
  const cuisines = [...new Set(snap.docs.map((d) => d.data().cuisine))].sort();
  return { cuisines, mealTypes: MEAL_TYPES, diets: DIETS, difficulties: DIFFICULTIES };
}

export async function createRecipe(data, user) {
  requireCreator(user);
  const payload = sanitizeRecipe(data);
  assertIngredientSteps(payload.ingredients, payload.steps.length);
  return recipeApi('', { method: 'POST', body: payload, auth: true });
}

export async function updateRecipe(id, data, user) {
  requireCreator(user);
  const payload = sanitizeRecipe(data);
  assertIngredientSteps(payload.ingredients, payload.steps.length);
  return recipeApi(`/${id}`, { method: 'PUT', body: payload, auth: true });
}

export async function deleteRecipe(id, user) {
  requireCreator(user);
  await recipeApi(`/${id}`, { method: 'DELETE', auth: true });
}

/* ------------------------------ Votes ------------------------------ */

export async function getVoteSummary(recipeId, userId) {
  const recipe = await recipeApi(`/${recipeId}`, { auth: Boolean(userId) });
  return {
    ups: recipe.ups || 0,
    downs: recipe.downs || 0,
    myVote: myVoteFromDirection(recipe.viewer?.vote),
  };
}

/** value: 1 (good) or -1 (bad). Voting the same way twice removes the vote. */
export async function vote(recipeId, userId, value) {
  if (!userId) throw new Error('Please log in to vote.');
  const result = await recipeApi(`/${recipeId}/votes`, {
    method: 'PUT',
    body: { direction: value === 1 ? 'up' : 'down' },
    auth: true,
  });
  return {
    ups: result.ups || 0,
    downs: result.downs || 0,
    myVote: myVoteFromDirection(result.vote),
  };
}

/* ----------------------------- Comments ---------------------------- */

export async function getComments(recipeId) {
  const comments = await recipeApi(`/${recipeId}/comments`);
  return (comments || []).map((c) => ({
    ...c,
    userId: c.userId || c.authorId,
  }));
}

export async function getCommentsByUser(userId) {
  const snap = await getDocs(query(commentsCol, where('userId', '==', userId)));
  const comments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  comments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Attach recipe title/emoji to each comment
  const recipeIds = [...new Set(comments.map((c) => c.recipeId))];
  const recipeMap = {};
  for (let i = 0; i < recipeIds.length; i += 30) {
    const chunk = recipeIds.slice(i, i + 30);
    const rSnap = await getDocs(query(recipesCol, where(documentId(), 'in', chunk)));
    rSnap.forEach((d) => { recipeMap[d.id] = d.data(); });
  }

  return comments
    .filter((c) => recipeMap[c.recipeId])
    .map((c) => ({
      ...c,
      recipe: { id: c.recipeId, title: recipeMap[c.recipeId].title, emoji: recipeMap[c.recipeId].emoji },
    }));
}

export async function addComment(recipeId, user, body) {
  requireUser(user);
  const text = body.trim();
  if (!text) throw new Error('Comment cannot be empty.');
  if (text.length > 1000) throw new Error('Comments are limited to 1000 characters.');
  const created = await recipeApi(`/${recipeId}/comments`, {
    method: 'POST',
    body: { body: text },
    auth: true,
  });
  return {
    ...created,
    userId: created.userId || created.authorId,
  };
}

export async function deleteComment(commentId, user, recipeId) {
  requireUser(user);
  if (!recipeId) throw new Error('Recipe id is required to delete a comment.');
  await recipeApi(`/${recipeId}/comments/${commentId}`, { method: 'DELETE', auth: true });
}

/* ------------------------------ Users ------------------------------ */

export async function getUser(id) {
  const snap = await getDoc(doc(db, 'users', id));
  if (!snap.exists()) throw new Error('User not found');
  return { id: snap.id, ...snap.data() };
}

export async function getChefs() {
  const snap = await getDocs(query(usersCol, where('role', '==', 'creator')));
  const chefs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // Count recipes and total likes per chef
  const recipesSnap = await getDocs(recipesCol);
  const recipes = recipesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return chefs
    .map((u) => {
      const own = recipes.filter((r) => r.authorId === u.id);
      const likes = own.reduce((sum, r) => sum + (r.ups || 0), 0);
      return { ...u, recipeCount: own.length, likes };
    })
    .sort((a, b) => b.likes - a.likes);
}

export async function toggleFavourite(userId, recipeId) {
  const userRef = doc(db, 'users', userId);
  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error('Please log in to save recipes.');
  const favs = snap.data().favourites || [];
  const method = favs.includes(recipeId) ? 'DELETE' : 'PUT';

  const token = await idToken(true);
  const response = await fetch(`/api/v1/users/me/favourites/${encodeURIComponent(recipeId)}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.detail || payload.error || `Request failed (${response.status})`);
  }

  const refreshed = await getDoc(userRef);
  return { id: userId, ...refreshed.data() };
}

/* ------------------------------ Admin ------------------------------ */
// Admin-only functions: an admin can add, edit and delete anything.
// Firestore Security Rules must grant users with role "admin" the same access.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_AVATARS = { user: '🙂', creator: '🧑‍🍳', admin: '🛠️' };
const BATCH_LIMIT = 450; // Firestore allows 500 writes per batch

const countOf = async (q) => (await getCountFromServer(q)).data().count;

/** Runs batch operations in chunks so large deletes stay under Firestore's limit. */
async function commitInChunks(ops) {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach((op) => op(batch));
    await batch.commit();
  }
}

/** Returns the ids from `ids` that still exist in the recipes collection. */
async function existingRecipeIds(ids) {
  const unique = [...new Set(ids)];
  const found = new Set();
  for (let i = 0; i < unique.length; i += 30) {
    const snap = await getDocs(query(recipesCol, where(documentId(), 'in', unique.slice(i, i + 30))));
    snap.forEach((d) => found.add(d.id));
  }
  return found;
}

/**
 * Creates a Firebase Auth account through a second app instance,
 * so the admin who is signed in stays signed in.
 */
async function createAuthAccount(email, password) {
  const name = 'admin-account-creator';
  const secondary = getApps().find((a) => a.name === name) || initializeApp(app.options, name);
  const secondaryAuth = getAuth(secondary);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    return cred.user.uid;
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') throw new Error('Another account already uses this email.');
    if (err.code === 'auth/weak-password') throw new Error('Password must be at least 6 characters.');
    if (err.code === 'auth/invalid-email') throw new Error('Enter a valid email address.');
    throw err;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

export async function getAdminStats(admin) {
  requireAdmin(admin);
  const [total, user, creator, admins, comments, recipesSnap] = await Promise.all([
    countOf(usersCol),
    countOf(query(usersCol, where('role', '==', 'user'))),
    countOf(query(usersCol, where('role', '==', 'creator'))),
    countOf(query(usersCol, where('role', '==', 'admin'))),
    countOf(commentsCol),
    getDocs(recipesCol),
  ]);
  const cuisines = new Set(recipesSnap.docs.map((d) => d.data().cuisine).filter(Boolean));
  return {
    users: { total, user, creator, admin: admins },
    recipes: recipesSnap.size,
    cuisines: cuisines.size,
    comments,
  };
}

export async function adminGetUsers(admin) {
  requireAdmin(admin);
  const [usersSnap, recipesSnap, commentsSnap] = await Promise.all([getDocs(usersCol), getDocs(recipesCol), getDocs(commentsCol)]);
  const tally = (snap, field) => {
    const counts = {};
    snap.forEach((d) => {
      const key = d.data()[field];
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  };
  const recipeCounts = tally(recipesSnap, 'authorId');
  const commentCounts = tally(commentsSnap, 'userId');
  return usersSnap.docs
    .map((d) => ({ id: d.id, ...d.data(), recipeCount: recipeCounts[d.id] || 0, commentCount: commentCounts[d.id] || 0 }))
    .sort((a, b) => new Date(b.joinedAt || 0) - new Date(a.joinedAt || 0));
}

/**
 * Creates a user (Firebase Auth account + profile) when id is null,
 * otherwise updates that user's profile. Another user's email or password
 * can only be changed with the Firebase Admin SDK, so that is refused here.
 */
export async function adminSaveUser(id, data, admin) {
  requireAdmin(admin);
  const name = (data.name || '').trim();
  const email = (data.email || '').trim();
  const password = data.password || '';
  if (name.length < 2) throw new Error('Name must be at least 2 characters.');
  if (!EMAIL_PATTERN.test(email)) throw new Error('Enter a valid email address.');
  if (!ROLES.includes(data.role)) throw new Error('Choose a role.');

  const fields = {
    name,
    role: data.role,
    avatar: (data.avatar || '').trim() || DEFAULT_AVATARS[data.role],
    bio: (data.bio || '').trim(),
  };

  if (!id) {
    if (password.length < 6) throw new Error('Password must be at least 6 characters.');
    const uid = await createAuthAccount(email, password);
    const profile = { ...fields, email, dateOfBirth: '', favourites: [], joinedAt: new Date().toISOString() };
    await setDoc(doc(db, 'users', uid), profile);
    return { id: uid, ...profile };
  }

  const ref = doc(db, 'users', id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('User not found');
  const current = snap.data();
  if (id === admin.id && fields.role !== current.role) throw new Error('You cannot change your own role.');
  if (email.toLowerCase() !== (current.email || '').toLowerCase()) {
    throw new Error('Email addresses can’t be changed from the admin panel.');
  }
  if (password) throw new Error('Passwords can’t be changed from the admin panel. The user can reset theirs from the login page.');

  await setDoc(ref, fields, { merge: true });
  return { id, ...current, ...fields };
}

/**
 * Deletes a user's profile together with their recipes (and the votes and
 * comments on them), their comments and their votes, keeping the counts on
 * other recipes correct. Their Firebase Auth login can only be removed with
 * the Admin SDK or in the Firebase console.
 */
export async function adminDeleteUser(id, admin) {
  requireAdmin(admin);
  if (id === admin.id) throw new Error('You cannot delete your own account.');
  const userRef = doc(db, 'users', id);
  if (!(await getDoc(userRef)).exists()) throw new Error('User not found');

  const [ownRecipes, ownComments, ownVotes] = await Promise.all([
    getDocs(query(recipesCol, where('authorId', '==', id))),
    getDocs(query(commentsCol, where('userId', '==', id))),
    getDocs(query(votesCol, where('userId', '==', id))),
  ]);
  const goneRecipes = new Set(ownRecipes.docs.map((d) => d.id));
  const ops = [];

  // Their recipes, with every vote and comment on them
  for (const recipe of ownRecipes.docs) {
    const [votes, comments] = await Promise.all([
      getDocs(query(votesCol, where('recipeId', '==', recipe.id))),
      getDocs(query(commentsCol, where('recipeId', '==', recipe.id))),
    ]);
    votes.forEach((d) => ops.push((b) => b.delete(d.ref)));
    comments.forEach((d) => ops.push((b) => b.delete(d.ref)));
    ops.push((b) => b.delete(recipe.ref));
  }

  // Their comments and votes on other people's recipes, with the counts adjusted
  const elsewhereComments = ownComments.docs.filter((d) => !goneRecipes.has(d.data().recipeId));
  const elsewhereVotes = ownVotes.docs.filter((d) => !goneRecipes.has(d.data().recipeId));
  const stillThere = await existingRecipeIds([...elsewhereComments, ...elsewhereVotes].map((d) => d.data().recipeId));

  elsewhereComments.forEach((d) => {
    const { recipeId } = d.data();
    ops.push((b) => b.delete(d.ref));
    if (stillThere.has(recipeId)) ops.push((b) => b.update(doc(db, 'recipes', recipeId), { commentCount: increment(-1) }));
  });
  elsewhereVotes.forEach((d) => {
    const { recipeId, value } = d.data();
    ops.push((b) => b.delete(d.ref));
    if (stillThere.has(recipeId)) ops.push((b) => b.update(doc(db, 'recipes', recipeId), { [value === 1 ? 'ups' : 'downs']: increment(-1) }));
  });

  ops.push((b) => b.delete(userRef));
  await commitInChunks(ops);
}

export async function adminGetComments(admin) {
  requireAdmin(admin);
  const [commentsSnap, recipesSnap] = await Promise.all([getDocs(commentsCol), getDocs(recipesCol)]);
  const recipes = Object.fromEntries(recipesSnap.docs.map((d) => [d.id, d.data()]));
  const comments = commentsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((c) => recipes[c.recipeId])
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const authors = await fetchAuthors(comments.map((c) => c.userId));
  return comments.map((c) => ({
    ...c,
    author: authors[c.userId] || { id: c.userId, name: 'Deleted user', avatar: '👤' },
    recipe: { id: c.recipeId, title: recipes[c.recipeId].title, emoji: recipes[c.recipeId].emoji },
  }));
}

export async function adminUpdateComment(id, body, admin) {
  requireAdmin(admin);
  const text = body.trim();
  if (!text) throw new Error('Comment cannot be empty.');
  if (text.length > 1000) throw new Error('Comments are limited to 1000 characters.');
  const ref = doc(db, 'comments', id);
  if (!(await getDoc(ref)).exists()) throw new Error('Comment not found');
  await setDoc(ref, { body: text, editedAt: new Date().toISOString() }, { merge: true });
}

// Auth functions — kept as stubs for backward compatibility.
// Real authentication is handled entirely by AuthContext + Firebase Auth.
export function currentUser() { return null; }
export async function login() { throw new Error('Use AuthContext for login.'); }
export async function register() { throw new Error('Use AuthContext for registration.'); }
export function logout() { /* handled by AuthContext */ }
export async function updateProfile() { throw new Error('Use AuthContext saveProfile.'); }

/** No-op: demo data lives in Firestore now, not localStorage. */
export function resetDemoData() {
  console.warn('resetDemoData: demo data is in Firestore, not localStorage.');
}
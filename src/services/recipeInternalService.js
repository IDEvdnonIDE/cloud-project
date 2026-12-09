import { adminDb, FieldPath, FieldValue } from "../../server/adminDb.js";
import { DIFFICULTIES, MEAL_TYPES } from "../utils/constants.js";
import { forbiddenError, HttpError, unauthorizedError, validationError } from "../../server/httpError.js";

const QUERY_KEYS = new Set([
    "q", "ingredients", "matchAll", "maxTime", "difficulty", "cuisine",
    "mealType", "diets", "authorId", "sort",
]);
const EDITABLE = [
    "title", "description", "emoji", "image", "prepTime", "cookTime",
    "servings", "difficulty", "cuisine", "mealType", "tags", "ingredients", "steps",
];
const SERVER_OWNED = ["id", "authorId", "createdAt", "updatedAt", "ups", "downs", "commentCount", "totalTime", "score"];
const SORTS = new Set(["top", "new", "quick"]);

function firestore() {
    return adminDb();
}

function serverError(error) {
    console.error(error);
    return new HttpError({
        status: 500,
        title: "Internal Server Error",
        detail: "Unexpected server failure.",
        code: "INTERNAL_ERROR",
    });
}

function recipeNotFound() {
    return new HttpError({
        status: 404,
        title: "Not Found",
        detail: "Recipe not found.",
        code: "RECIPE_NOT_FOUND",
    });
}

function userNotFound() {
    return new HttpError({
        status: 404,
        title: "Not Found",
        detail: "User not found.",
        code: "USER_NOT_FOUND",
    });
}

function rethrow(error) {
    if (error instanceof HttpError) throw error;
    throw serverError(error);
}

function asList(value) {
    if (Array.isArray(value)) {
        return value.flatMap((item) => String(item).split(",")).map((item) => item.trim()).filter(Boolean);
    }
    if (typeof value === "string" && value.trim()) {
        return value.split(",").map((item) => item.trim()).filter(Boolean);
    }
    return [];
}

function readInt(value, pointer, min, max, errors) {
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text !== "string" || !/^-?\d+$/.test(text)) {
        errors.push({ pointer, message: `Must be an integer from ${min} to ${max}.` });
        return null;
    }
    const n = Number(text);
    if (n < min || n > max) {
        errors.push({ pointer, message: `Must be an integer from ${min} to ${max}.` });
        return null;
    }
    return n;
}

function parseQuery(filters) {
    const errors = [];
    for (const key of Object.keys(filters)) {
        if (!QUERY_KEYS.has(key)) {
            errors.push({ pointer: `/${key}`, message: "Unknown query parameter." });
        }
    }

    let q = "";
    if (filters.q !== undefined) {
        if (typeof filters.q !== "string" || !filters.q.trim() || filters.q.trim().length > 80) {
            errors.push({ pointer: "/q", message: "Must be 1–80 characters after trim." });
        } else {
            q = filters.q.trim();
        }
    }

    const ingredients = asList(filters.ingredients).map((item) => item.toLowerCase());
    if (filters.ingredients !== undefined && (ingredients.length < 1 || ingredients.length > 10)) {
        errors.push({ pointer: "/ingredients", message: "Provide 1–10 ingredients." });
    }

    let matchAll = false;
    if (filters.matchAll !== undefined) {
        if (filters.matchAll !== "true" && filters.matchAll !== "false") {
            errors.push({ pointer: "/matchAll", message: "Must be true or false." });
        } else {
            matchAll = filters.matchAll === "true";
        }
    }

    let maxTime = 0;
    if (filters.maxTime !== undefined && filters.maxTime !== "" && filters.maxTime !== "0") {
        maxTime = readInt(filters.maxTime, "/maxTime", 1, 720, errors) ?? 0;
    }

    let difficulty = "";
    if (filters.difficulty !== undefined && filters.difficulty !== "" && filters.difficulty !== "Any") {
        if (!DIFFICULTIES.includes(filters.difficulty)) {
            errors.push({ pointer: "/difficulty", message: "Must be Easy, Medium, or Hard." });
        } else {
            difficulty = filters.difficulty;
        }
    }

    const cuisine = typeof filters.cuisine === "string" ? filters.cuisine : "";
    if (filters.cuisine !== undefined && typeof filters.cuisine !== "string") {
        errors.push({ pointer: "/cuisine", message: "Must be a string." });
    }

    let mealType = "";
    if (filters.mealType !== undefined && filters.mealType !== "") {
        if (!MEAL_TYPES.includes(filters.mealType)) {
            errors.push({ pointer: "/mealType", message: "Unknown meal type." });
        } else {
            mealType = filters.mealType;
        }
    }

    const diets = asList(filters.diets);
    let authorId = "";
    if (filters.authorId !== undefined) {
        if (typeof filters.authorId !== "string" || !filters.authorId.trim() || filters.authorId.length > 100) {
            errors.push({ pointer: "/authorId", message: "Must be 1–100 characters." });
        } else {
            authorId = filters.authorId;
        }
    }

    let sort = "top";
    if (filters.sort !== undefined) {
        if (!SORTS.has(filters.sort)) {
            errors.push({ pointer: "/sort", message: "Must be top, new, or quick." });
        } else {
            sort = filters.sort;
        }
    }

    if (errors.length) throw validationError(errors);
    return { q, ingredients, matchAll, maxTime, difficulty, cuisine, mealType, diets, authorId, sort };
}

function rejectFields(data, errors) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
        errors.push({ pointer: "/", message: "JSON object body is required." });
        return;
    }
    for (const key of Object.keys(data)) {
        if (SERVER_OWNED.includes(key)) {
            errors.push({ pointer: `/${key}`, message: "Server-owned field." });
        } else if (!EDITABLE.includes(key)) {
            errors.push({ pointer: `/${key}`, message: "Unknown field." });
        } else if (data[key] === null) {
            errors.push({ pointer: `/${key}`, message: "Null is not allowed." });
        }
    }
}

function readRecipeFields(data) {
    const errors = [];
    rejectFields(data, errors);
    if (errors.some((error) => error.pointer === "/")) throw validationError(errors);

    const recipe = {};
    const given = (key) => data[key] !== undefined && data[key] !== null;
    for (const key of ["title", "description", "cuisine", "ingredients", "steps"]) {
        if (data[key] === undefined) errors.push({ pointer: `/${key}`, message: "Required." });
    }

    if (given("title") && (typeof data.title !== "string" || data.title.trim().length < 3)) {
        errors.push({ pointer: "/title", message: "Must be at least 3 characters after trim." });
    } else if (given("title")) {
        recipe.title = data.title.trim();
    }

    if (given("description") && (typeof data.description !== "string" || data.description.trim().length < 10)) {
        errors.push({ pointer: "/description", message: "Must be at least 10 characters after trim." });
    } else if (given("description")) {
        recipe.description = data.description.trim();
    }

    if (given("emoji")) {
        if (typeof data.emoji !== "string" || !data.emoji) errors.push({ pointer: "/emoji", message: "Must be a non-empty string." });
        else recipe.emoji = data.emoji;
    }
    if (given("image")) {
        if (typeof data.image !== "string") {
            errors.push({ pointer: "/image", message: "Must be a string." });
        } else if (data.image === "") {
            recipe.image = "";
        } else if (data.image.length > 2048) {
            errors.push({ pointer: "/image", message: "Must be at most 2048 characters." });
        } else if (!/^https?:\/\//i.test(data.image)) {
            errors.push({ pointer: "/image", message: "Must be an http(s) URL (upload the file to storage first; data URIs are not allowed)." });
        } else {
            recipe.image = data.image;
        }
    }

    for (const key of ["prepTime", "cookTime"]) {
        if (given(key)) {
            const n = readInt(data[key], `/${key}`, 0, 720, errors);
            if (n !== null) recipe[key] = n;
        }
    }
    if (given("servings")) {
        const n = readInt(data.servings, "/servings", 1, 100, errors);
        if (n !== null) recipe.servings = n;
    }

    if (given("difficulty")) {
        if (!DIFFICULTIES.includes(data.difficulty)) errors.push({ pointer: "/difficulty", message: "Must be Easy, Medium, or Hard." });
        else recipe.difficulty = data.difficulty;
    } else if (data.difficulty === undefined) {
        recipe.difficulty = "Easy";
    }

    if (given("cuisine")) {
        if (typeof data.cuisine !== "string" || !data.cuisine.trim()) errors.push({ pointer: "/cuisine", message: "Required." });
        else recipe.cuisine = data.cuisine.trim();
    }

    if (given("mealType")) {
        if (!MEAL_TYPES.includes(data.mealType)) errors.push({ pointer: "/mealType", message: "Unknown meal type." });
        else recipe.mealType = data.mealType;
    }

    if (given("tags")) {
        if (!Array.isArray(data.tags) || data.tags.some((tag) => typeof tag !== "string")) {
            errors.push({ pointer: "/tags", message: "Must be an array of strings." });
        } else {
            recipe.tags = data.tags;
        }
    }

    if (given("steps")) recipe.steps = readSteps(data.steps, errors);
    const stepCount = Array.isArray(recipe.steps)
        ? recipe.steps.length
        : (Array.isArray(data.steps) ? data.steps.filter((s) => typeof s === "string" && s.trim()).length : 0);
    if (given("ingredients")) recipe.ingredients = readIngredients(data.ingredients, errors, stepCount);

    if (errors.length) throw validationError(errors);
    return recipe;
}

function parseIngredientStepNumbers(step) {
    if (step === null || step === undefined || step === "") return [];
    return String(step)
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => Number(part));
}

function normalizeIngredientStepField(step) {
    const nums = [...new Set(parseIngredientStepNumbers(step).filter((n) => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b);
    return nums.join(",");
}

function readIngredients(ingredients, errors, stepCount = 0) {
    if (!Array.isArray(ingredients)) {
        errors.push({ pointer: "/ingredients", message: "Must be an array." });
        return [];
    }
    if (!ingredients.length) {
        errors.push({ pointer: "/ingredients", message: "Add at least one ingredient." });
    }
    return ingredients.map((ing, index) => {
        const pointer = `/ingredients/${index}`;
        if (!ing || typeof ing !== "object" || Array.isArray(ing)) {
            errors.push({ pointer, message: "Must be an object." });
            return null;
        }
        for (const key of Object.keys(ing)) {
            if (!["qty", "unit", "name", "step"].includes(key)) {
                errors.push({ pointer: `${pointer}/${key}`, message: "Unknown field." });
            }
        }
        if (typeof ing.name !== "string" || !ing.name.trim()) {
            errors.push({ pointer: `${pointer}/name`, message: "Required." });
        }
        let qty = null;
        if (ing.qty !== undefined && ing.qty !== null && ing.qty !== "") {
            qty = readInt(ing.qty, `${pointer}/qty`, 0, 100000, errors);
        }
        if (ing.step === undefined || ing.step === null || ing.step === "") {
            errors.push({ pointer: `${pointer}/step`, message: "Add at least one step number (e.g. 1 or 1,3)." });
        } else if (typeof ing.step !== "string" && typeof ing.step !== "number") {
            errors.push({ pointer: `${pointer}/step`, message: "Must be a string of step numbers (e.g. 1 or 1,3)." });
        } else {
            const nums = parseIngredientStepNumbers(ing.step);
            if (!nums.length || nums.some((n) => !Number.isInteger(n) || n < 1 || n > stepCount)) {
                errors.push({
                    pointer: `${pointer}/step`,
                    message: stepCount
                        ? `Use whole numbers from 1 to ${stepCount}.`
                        : "Add method steps before tagging ingredients.",
                });
            }
        }
        return {
            qty,
            unit: typeof ing.unit === "string" ? ing.unit.trim() : "",
            step: normalizeIngredientStepField(ing.step),
            name: typeof ing.name === "string" ? ing.name.trim() : "",
        };
    }).filter(Boolean);
}

function readSteps(steps, errors) {
    if (!Array.isArray(steps)) {
        errors.push({ pointer: "/steps", message: "Must be an array." });
        return [];
    }
    const cleaned = steps.map((step, index) => {
        if (typeof step !== "string" || !step.trim()) {
            errors.push({ pointer: `/steps/${index}`, message: "Must be a non-empty string." });
            return "";
        }
        return step.trim();
    }).filter(Boolean);
    if (!cleaned.length) errors.push({ pointer: "/steps", message: "Add at least one step." });
    return cleaned;
}

function isAdmin(user) {
    return user?.role === "admin";
}

function isCreator(user) {
    return user?.role === "creator" || isAdmin(user);
}

function requireUser(user) {
    if (!user?.id) throw unauthorizedError();
    return user.id;
}

function requireCreator(user) {
    requireUser(user);
    if (!isCreator(user)) throw forbiddenError();
}

function requireRecipeOwner(user, authorId) {
    requireUser(user);
    if (authorId !== user.id && !isAdmin(user)) throw forbiddenError();
}

async function fetchAuthors(uids) {
    const unique = [...new Set(uids.filter(Boolean))];
    if (!unique.length) return {};
    const map = {};
    const db = firestore();
    for (let i = 0; i < unique.length; i += 30) {
        const batch = unique.slice(i, i + 30);
        const snap = await db.collection("users").where(FieldPath.documentId(), "in", batch).get();
        snap.forEach((d) => {
            const u = d.data();
            map[d.id] = { id: d.id, name: u.name, avatar: u.avatar };
        });
    }
    return map;
}

function present(recipe, authors = {}) {
    const prep = Number(recipe.prepTime) || 0;
    const cook = Number(recipe.cookTime) || 0;
    return {
        ...recipe,
        totalTime: prep + cook,
        score: (recipe.ups || 0) - (recipe.downs || 0),
        commentCount: recipe.commentCount || 0,
        author: authors[recipe.authorId] || { id: recipe.authorId, name: "Unknown chef", avatar: "🧑‍🍳" },
    };
}

export async function listRecipes(queryParams = {}) {
    try {
        const filters = parseQuery(queryParams);
        const snap = await firestore().collection("recipes").get();
        const raw = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const authors = await fetchAuthors(raw.map((r) => r.authorId));
        let list = raw.map((recipe) => present(recipe, authors));

        const tokens = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
        if (tokens.length) {
            list = list.filter((recipe) => {
                const haystack = [
                    recipe.title, recipe.description, recipe.cuisine, recipe.mealType,
                    recipe.author?.name,
                    ...(recipe.tags || []),
                    ...(recipe.ingredients || []).map((item) => item.name),
                ].join(" ").toLowerCase();
                return tokens.every((token) => haystack.includes(token));
            });
        }

        if (filters.ingredients.length) {
            list = list.filter((recipe) => {
                const names = (recipe.ingredients || []).map((item) => item.name.toLowerCase());
                const matched = filters.ingredients.filter((item) => names.some((name) => name.includes(item))).length;
                return filters.matchAll ? matched === filters.ingredients.length : matched > 0;
            });
        }

        if (filters.maxTime) list = list.filter((recipe) => recipe.totalTime <= filters.maxTime);
        if (filters.difficulty) list = list.filter((recipe) => recipe.difficulty === filters.difficulty);
        if (filters.cuisine && filters.cuisine.toLowerCase() !== "any") {
            list = list.filter((recipe) => recipe.cuisine.toLowerCase() === filters.cuisine.toLowerCase());
        }
        if (filters.mealType) list = list.filter((recipe) => recipe.mealType === filters.mealType);
        if (filters.authorId) list = list.filter((recipe) => recipe.authorId === filters.authorId);
        if (filters.diets.length) list = list.filter((recipe) => filters.diets.every((diet) => (recipe.tags || []).includes(diet)));

        const sorters = {
            top: (a, b) => b.score - a.score || (b.ups || 0) - (a.ups || 0),
            new: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
            quick: (a, b) => a.totalTime - b.totalTime,
        };
        list.sort(sorters[filters.sort] || sorters.top);
        return list;
    } catch (error) {
        rethrow(error);
    }
}

export async function getRecipe(id, user = null) {
    try {
        const snap = await firestore().collection("recipes").doc(id).get();
        if (!snap.exists) throw recipeNotFound();
        const recipe = { id: snap.id, ...snap.data() };
        const authors = await fetchAuthors([recipe.authorId]);
        const presented = present(recipe, authors);

        if (user?.id) {
            const db = firestore();
            const [voteSnap, userSnap] = await Promise.all([
                db.collection("votes").doc(`${id}_${user.id}`).get(),
                db.collection("users").doc(user.id).get(),
            ]);
            const favourites = userSnap.exists ? userSnap.data().favourites : [];
            presented.viewer = {
                vote: voteSnap.exists ? voteLabel(voteSnap.data().value) : null,
                favourited: Array.isArray(favourites) && favourites.includes(id),
            };
        } else {
            presented.viewer = null;
        }
        return presented;
    } catch (error) {
        rethrow(error);
    }
}

export async function createRecipe(data, user) {
    try {
        requireCreator(user);
        const fields = readRecipeFields(data);
        const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        const recipe = {
            ...fields,
            emoji: fields.emoji || "🍽️",
            image: fields.image || "",
            prepTime: fields.prepTime ?? 0,
            cookTime: fields.cookTime ?? 0,
            servings: fields.servings ?? 1,
            tags: fields.tags || [],
            authorId: user.id,
            createdAt: new Date().toISOString(),
            ups: 0,
            downs: 0,
            commentCount: 0,
        };
        await firestore().collection("recipes").doc(id).set(recipe);
        const authors = await fetchAuthors([user.id]);
        return present({ id, ...recipe }, authors);
    } catch (error) {
        console.log(error);
        rethrow(error);
    }
}

export async function updateRecipe(id, data, user) {
    try {
        requireUser(user);
        const fields = readRecipeFields(data);
        const ref = firestore().collection("recipes").doc(id);
        const snap = await ref.get();
        if (!snap.exists) throw recipeNotFound();
        const existing = snap.data();
        requireRecipeOwner(user, existing.authorId);
        const recipe = {
            ...fields,
            emoji: fields.emoji || "🍽️",
            image: fields.image || "",
            prepTime: fields.prepTime ?? 0,
            cookTime: fields.cookTime ?? 0,
            servings: fields.servings ?? 1,
            tags: fields.tags || [],
            authorId: existing.authorId,
            createdAt: existing.createdAt,
            ups: existing.ups || 0,
            downs: existing.downs || 0,
            commentCount: existing.commentCount || 0,
            updatedAt: new Date().toISOString(),
        };
        await ref.set(recipe);
        const authors = await fetchAuthors([recipe.authorId]);
        return present({ id, ...recipe }, authors);
    } catch (error) {
        rethrow(error);
    }
}

export async function deleteRecipe(id, user) {
    try {
        requireUser(user);
        const db = firestore();
        const ref = db.collection("recipes").doc(id);
        const snap = await ref.get();
        if (!snap.exists) throw recipeNotFound();
        requireRecipeOwner(user, snap.data().authorId);

        const batch = db.batch();
        const votes = await db.collection("votes").where("recipeId", "==", id).get();
        votes.forEach((vote) => batch.delete(vote.ref));
        const comments = await db.collection("comments").where("recipeId", "==", id).get();
        comments.forEach((comment) => batch.delete(comment.ref));
        batch.delete(ref);
        await batch.commit();
    } catch (error) {
        rethrow(error);
    }
}

function readVoteDirection(vote) {
    const direction = typeof vote === "string" ? vote : vote?.direction;
    if (direction !== "up" && direction !== "down") {
        throw validationError([{ pointer: "/direction", message: "Must be up or down." }]);
    }
    if (vote && typeof vote === "object") {
        for (const key of Object.keys(vote)) {
            if (key !== "direction") {
                throw validationError([{ pointer: `/${key}`, message: "Unknown field." }]);
            }
        }
        if (vote.direction === null) {
            throw validationError([{ pointer: "/direction", message: "Null is not allowed." }]);
        }
    }
    return direction === "up" ? 1 : -1;
}

function voteLabel(value) {
    if (value === 1) return "up";
    if (value === -1) return "down";
    return null;
}

/**
 * Cast or toggle a vote on a recipe.
 * @param {string} id recipe id
 * @param {"up"|"down"|{direction:"up"|"down"}} vote vote cast by the user
 * @param {{id:string}} user signed-in caller
 */
export async function vote(id, vote, user) {
    try {
        const userId = requireUser(user);
        const value = readVoteDirection(vote);
        const db = firestore();
        const recipeRef = db.collection("recipes").doc(id);
        const voteRef = db.collection("votes").doc(`${id}_${userId}`);
        const recipeSnap = await recipeRef.get();
        if (!recipeSnap.exists) throw recipeNotFound();

        const voteSnap = await voteRef.get();
        const batch = db.batch();

        if (voteSnap.exists) {
            const oldValue = voteSnap.data().value;
            if (oldValue === value) {
                batch.delete(voteRef);
                batch.update(recipeRef, { [oldValue === 1 ? "ups" : "downs"]: FieldValue.increment(-1) });
            } else {
                batch.set(voteRef, { recipeId: id, userId, value });
                batch.update(recipeRef, {
                    [oldValue === 1 ? "ups" : "downs"]: FieldValue.increment(-1),
                    [value === 1 ? "ups" : "downs"]: FieldValue.increment(1),
                });
            }
        } else {
            batch.set(voteRef, { recipeId: id, userId, value });
            batch.update(recipeRef, { [value === 1 ? "ups" : "downs"]: FieldValue.increment(1) });
        }

        await batch.commit();

        const updatedRecipe = await recipeRef.get();
        const updatedVote = await voteRef.get();
        const data = updatedRecipe.data() || {};
        return {
            ups: data.ups || 0,
            downs: data.downs || 0,
            vote: updatedVote.exists ? voteLabel(updatedVote.data().value) : null,
        };
    } catch (error) {
        rethrow(error);
    }
}

/**
 * Clear the caller's vote without toggling.
 * @param {string} id recipe id
 * @param {{id:string}} user signed-in caller
 */
export async function undoVote(id, user) {
    try {
        const userId = requireUser(user);
        const db = firestore();
        const recipeRef = db.collection("recipes").doc(id);
        const voteRef = db.collection("votes").doc(`${id}_${userId}`);
        const recipeSnap = await recipeRef.get();
        if (!recipeSnap.exists) throw recipeNotFound();

        const voteSnap = await voteRef.get();
        if (voteSnap.exists) {
            const oldValue = voteSnap.data().value;
            const batch = db.batch();
            batch.delete(voteRef);
            batch.update(recipeRef, { [oldValue === 1 ? "ups" : "downs"]: FieldValue.increment(-1) });
            await batch.commit();
        }

        const updatedRecipe = await recipeRef.get();
        const data = updatedRecipe.data() || {};
        return {
            ups: data.ups || 0,
            downs: data.downs || 0,
            vote: null,
        };
    } catch (error) {
        rethrow(error);
    }
}

function readCommentBody(comment) {
    if (!comment || typeof comment !== "object" || Array.isArray(comment)) {
        throw validationError([{ pointer: "/", message: "JSON object body is required." }]);
    }
    for (const key of Object.keys(comment)) {
        if (key !== "body") {
            throw validationError([{ pointer: `/${key}`, message: key === "id" || key === "authorId" || key === "recipeId" || key === "createdAt" ? "Server-owned field." : "Unknown field." }]);
        }
        if (comment[key] === null) {
            throw validationError([{ pointer: `/${key}`, message: "Null is not allowed." }]);
        }
    }
    if (typeof comment.body !== "string" || !comment.body.trim() || comment.body.trim().length > 1000) {
        throw validationError([{ pointer: "/body", message: "Must be 1–1000 characters after trim." }]);
    }
    return comment.body.trim();
}

/**
 * Add a comment on a recipe and bump commentCount.
 * @param {string} id recipe id
 * @param {{body:string}} comment comment cast by the user
 * @param {{id:string}} user signed-in caller
 */
export async function comment(id, comment, user) {
    try {
        const userId = requireUser(user);
        const body = readCommentBody(comment);
        const db = firestore();
        const recipeRef = db.collection("recipes").doc(id);
        const recipeSnap = await recipeRef.get();
        if (!recipeSnap.exists) throw recipeNotFound();

        const commentId = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        const created = {
            recipeId: id,
            userId,
            body,
            createdAt: new Date().toISOString(),
        };

        const batch = db.batch();
        batch.set(db.collection("comments").doc(commentId), created);
        batch.update(recipeRef, { commentCount: FieldValue.increment(1) });
        await batch.commit();

        const authors = await fetchAuthors([userId]);
        return {
            id: commentId,
            recipeId: id,
            authorId: userId,
            userId,
            body,
            createdAt: created.createdAt,
            author: authors[userId] || { id: userId, name: "Deleted user", avatar: "👤" },
        };
    } catch (error) {
        rethrow(error);
    }
}

export async function listComments(recipeId) {
    try {
        const recipeSnap = await firestore().collection("recipes").doc(recipeId).get();
        if (!recipeSnap.exists) throw recipeNotFound();

        const snap = await firestore().collection("comments").where("recipeId", "==", recipeId).get();
        const comments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        comments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const authors = await fetchAuthors(comments.map((c) => c.userId));
        return comments.map((c) => ({
            id: c.id,
            recipeId: c.recipeId,
            authorId: c.userId,
            userId: c.userId,
            body: c.body,
            createdAt: c.createdAt,
            author: authors[c.userId] || { id: c.userId, name: "Deleted user", avatar: "👤" },
        }));
    } catch (error) {
        rethrow(error);
    }
}

export async function deleteComment(recipeId, commentId, user) {
    try {
        requireUser(user);
        const db = firestore();
        const commentRef = db.collection("comments").doc(commentId);
        const commentSnap = await commentRef.get();
        if (!commentSnap.exists) {
            throw new HttpError({
                status: 404,
                title: "Not Found",
                detail: "Comment not found.",
                code: "COMMENT_NOT_FOUND",
            });
        }

        const existing = commentSnap.data();
        if (existing.recipeId !== recipeId) {
            throw new HttpError({
                status: 404,
                title: "Not Found",
                detail: "Comment not found.",
                code: "COMMENT_NOT_FOUND",
            });
        }

        const recipeRef = db.collection("recipes").doc(recipeId);
        const recipeSnap = await recipeRef.get();
        const recipe = recipeSnap.exists ? recipeSnap.data() : null;
        const allowed = existing.userId === user.id || recipe?.authorId === user.id || isAdmin(user);
        if (!allowed) throw forbiddenError();

        const batch = db.batch();
        batch.delete(commentRef);
        if (recipeSnap.exists) {
            batch.update(recipeRef, { commentCount: FieldValue.increment(-1) });
        }
        await batch.commit();
    } catch (error) {
        rethrow(error);
    }
}

async function requireUserDoc(userId) {
    const ref = firestore().collection("users").doc(userId);
    const snap = await ref.get();
    if (!snap.exists) throw userNotFound();
    return ref;
}

/**
 * Save a recipe on the caller's favourites array. Repeating a save is a no-op.
 * @param {string} recipeId recipe id
 * @param {{id:string}} user signed-in caller
 */
export async function addFavourite(recipeId, user) {
    try {
        const userId = requireUser(user);
        const recipeSnap = await firestore().collection("recipes").doc(recipeId).get();
        if (!recipeSnap.exists) throw recipeNotFound();
        const userRef = await requireUserDoc(userId);
        await userRef.update({ favourites: FieldValue.arrayUnion(recipeId) });
    } catch (error) {
        rethrow(error);
    }
}

/**
 * Remove a recipe from the caller's favourites array. Already absent is a no-op.
 * @param {string} recipeId recipe id
 * @param {{id:string}} user signed-in caller
 */
export async function removeFavourite(recipeId, user) {
    try {
        const userId = requireUser(user);
        const recipeSnap = await firestore().collection("recipes").doc(recipeId).get();
        if (!recipeSnap.exists) throw recipeNotFound();
        const userRef = await requireUserDoc(userId);
        await userRef.update({ favourites: FieldValue.arrayRemove(recipeId) });
    } catch (error) {
        rethrow(error);
    }
}

/**
 * List a user's saved recipes in stored array order. Missing recipe documents are skipped.
 * @param {string} userId profile whose favourites are listed
 * @param {{id:string}} user signed-in caller
 */
export async function listFavourites(userId, user) {
    try {
        requireUser(user);
        const snap = await firestore().collection("users").doc(userId).get();
        if (!snap.exists) throw userNotFound();

        const stored = snap.data().favourites;
        const ids = Array.isArray(stored) ? stored.filter((id) => typeof id === "string" && id) : [];
        if (!ids.length) return [];

        const db = firestore();
        const byId = {};
        for (let i = 0; i < ids.length; i += 30) {
            const batch = [...new Set(ids.slice(i, i + 30))];
            const recipes = await db.collection("recipes").where(FieldPath.documentId(), "in", batch).get();
            recipes.forEach((d) => {
                byId[d.id] = { id: d.id, ...d.data() };
            });
        }

        const ordered = ids.filter((recipeId) => byId[recipeId]).map((recipeId) => byId[recipeId]);
        const authors = await fetchAuthors(ordered.map((recipe) => recipe.authorId));
        return ordered.map((recipe) => present(recipe, authors));
    } catch (error) {
        rethrow(error);
    }
}

import express from "express";
import { listRecipes, getRecipe, createRecipe, updateRecipe, deleteRecipe } from "../src/services/recipeInternalService.js";

const router = express.Router();

/**
 * List recipes
 * @param {object} req.query - The query parameters
 * @returns {Promise<void>}
 */
router.get("/", async (req, res, next) => {
    try {
        const recipes = await listRecipes(req.query);
        res.status(200).json({ data: recipes });
    } catch (error) {
        next(error);
    }
});

/**
 * Create a recipe
 * @param {object} req.body - The recipe to create
 * @returns {Promise<void>}
 */
router.post("/", async (req, res, next) => {
    try {
        const recipe = await createRecipe(req.body);
        res
            .status(201)
            .location(`/api/v1/recipes-internal/${recipe.id}`)
            .json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

/**
 * Get a recipe by ID
 * @param {string} recipeId - The ID of the recipe to get
 * @returns {Promise<void>}
 */
router.get("/:recipeId", async (req, res, next) => {
    try {
        const recipe = await getRecipe(req.params.recipeId);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

/**
 * Update a recipe
 * @param {string} recipeId - The ID of the recipe to update
 * @returns {Promise<void>}
 */
router.put("/:recipeId", async (req, res, next) => {
    try {
        const recipe = await updateRecipe(req.params.recipeId, req.body);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});
/**
 * Delete a recipe
 * @param {string} recipeId - The ID of the recipe to delete
 * @returns {Promise<void>}
 */
router.delete("/:recipeId", async (req, res, next) => {
    try {
        await deleteRecipe(req.params.recipeId);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

export default router;

import express from 'express';
import { getExRecipeById, getExRecipes } from "./recipeService.js";

const router = express.Router();

router.get("/", async (req, res, next) => {
    try {
        const recipes = await getExRecipes(req.query)
        res.status(200).json(recipes);
    } catch (error) {
        next(error);
    }
})

router.get("/:id", async (req, res, next) => {
    try {
        const recipe = await getExRecipeById(req.params.id)
        res.status(200).json(recipe);
    } catch (error) {
        next(error);
    }
})

export default router
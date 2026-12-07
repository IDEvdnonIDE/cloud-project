import express from 'express';
import { getExRecipeById, getExRecipes } from "../src/services/recipeService.js";

const router = express.Router();

//todo: 2 calls are made when running search, see if 2 tokens are used, if so deal with it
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
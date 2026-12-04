import express from 'express';
import { getExRecipeById, getExRecipes } from "./recipeService.js";

const router = express.Router();

//todo: 2 calls are made when running search, see if 2 tokens are used, if so deal with it
router.get("/", async (req, res) => {
    try {
        const recipes = await getExRecipes(req.query)

        res.json(recipes);
    } catch (error) {
        console.log(error);

        res.status(502).json({
            error: 'Failed to get recipes'
        });
    }
})

router.get("/:id", async (req, res) => {
    const recipe = await getExRecipeById(req.params.id)
    res.json(recipe)
})

export default router
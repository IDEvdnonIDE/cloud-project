import express from 'express';

const router = express.Router();

router.get("/", async (req, res, next) => {
    try {
        const recipes = await getRecipes(req.query)
        res.status(200).json(recipes);
    } catch (error) {
        next(error);
    }
})

router.post("/", async (req, res, next) => {
    try {
        const recipe = await createRecipe(req.body)
        res.status(201).json(recipe);
    } catch (error) {
        next(error);
    }
})

router.put("/:id", async (req, res, next) => {
    try {
        const recipe = await updateRecipe(req.params.id, req.body)
        res.status(200).json(recipe);
    } catch (error) {
        next(error);
    }
})

router.delete("/:id", async (req, res, next) => {
    try {
        const recipe = await deleteRecipe(req.params.id)
        res.status(200).json(recipe);
    } catch (error) {
        next(error);
    }
})

export default router
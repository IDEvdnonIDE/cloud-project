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

export default router
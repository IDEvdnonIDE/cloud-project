import express from "express";
import { requireAuth, optionalAuth } from "./auth.js";
import {
    listRecipes,
    getRecipe,
    createRecipe,
    updateRecipe,
    deleteRecipe,
    vote,
    undoVote,
    comment,
    listComments,
    deleteComment,
    addFavourite,
    removeFavourite,
    listFavourites,
} from "../src/services/recipeInternalService.js";

const router = express.Router();

router.get("/recipes", async (req, res, next) => {
    try {
        const recipes = await listRecipes(req.query);
        res.status(200).json({ data: recipes });
    } catch (error) {
        next(error);
    }
});

router.post("/recipes", requireAuth, async (req, res, next) => {
    try {
        const recipe = await createRecipe(req.body, req.user);
        res
            .status(201)
            .location(`/api/v1/recipes/${recipe.id}`)
            .json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

router.get("/recipes/:recipeId/comments", async (req, res, next) => {
    try {
        const comments = await listComments(req.params.recipeId);
        res.status(200).json({ data: comments });
    } catch (error) {
        next(error);
    }
});

router.post("/recipes/:recipeId/comments", requireAuth, async (req, res, next) => {
    try {
        const created = await comment(req.params.recipeId, req.body, req.user);
        res
            .status(201)
            .location(`/api/v1/recipes/${req.params.recipeId}/comments/${created.id}`)
            .json({ data: created });
    } catch (error) {
        next(error);
    }
});

router.delete("/recipes/:recipeId/comments/:commentId", requireAuth, async (req, res, next) => {
    try {
        await deleteComment(req.params.recipeId, req.params.commentId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

router.put("/recipes/:recipeId/votes", requireAuth, async (req, res, next) => {
    try {
        const result = await vote(req.params.recipeId, req.body, req.user);
        res.status(200).json({ data: result });
    } catch (error) {
        next(error);
    }
});

router.delete("/recipes/:recipeId/votes", requireAuth, async (req, res, next) => {
    try {
        const result = await undoVote(req.params.recipeId, req.user);
        res.status(200).json({ data: result });
    } catch (error) {
        next(error);
    }
});

router.get("/recipes/:recipeId", optionalAuth, async (req, res, next) => {
    try {
        const recipe = await getRecipe(req.params.recipeId, req.user);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

router.put("/recipes/:recipeId", requireAuth, async (req, res, next) => {
    try {
        const recipe = await updateRecipe(req.params.recipeId, req.body, req.user);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

router.delete("/recipes/:recipeId", requireAuth, async (req, res, next) => {
    try {
        await deleteRecipe(req.params.recipeId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

router.put("/users/me/favourites/:recipeId", requireAuth, async (req, res, next) => {
    try {
        await addFavourite(req.params.recipeId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

router.delete("/users/me/favourites/:recipeId", requireAuth, async (req, res, next) => {
    try {
        await removeFavourite(req.params.recipeId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

router.get("/users/:userId/favourites", requireAuth, async (req, res, next) => {
    try {
        const recipes = await listFavourites(req.params.userId, req.user);
        res.status(200).json({ data: recipes });
    } catch (error) {
        next(error);
    }
});

export default router;

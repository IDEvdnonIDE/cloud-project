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
} from "../src/services/recipeInternalService.js";

const router = express.Router();

router.get("/", async (req, res, next) => {
    try {
        const recipes = await listRecipes(req.query);
        res.status(200).json({ data: recipes });
    } catch (error) {
        next(error);
    }
});

router.post("/", requireAuth, async (req, res, next) => {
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

router.get("/:recipeId/comments", async (req, res, next) => {
    try {
        const comments = await listComments(req.params.recipeId);
        res.status(200).json({ data: comments });
    } catch (error) {
        next(error);
    }
});

router.post("/:recipeId/comments", requireAuth, async (req, res, next) => {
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

router.delete("/:recipeId/comments/:commentId", requireAuth, async (req, res, next) => {
    try {
        await deleteComment(req.params.recipeId, req.params.commentId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

router.put("/:recipeId/votes", requireAuth, async (req, res, next) => {
    try {
        const result = await vote(req.params.recipeId, req.body, req.user);
        res.status(200).json({ data: result });
    } catch (error) {
        next(error);
    }
});

router.delete("/:recipeId/votes", requireAuth, async (req, res, next) => {
    try {
        const result = await undoVote(req.params.recipeId, req.user);
        res.status(200).json({ data: result });
    } catch (error) {
        next(error);
    }
});

router.get("/:recipeId", optionalAuth, async (req, res, next) => {
    try {
        const recipe = await getRecipe(req.params.recipeId, req.user);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

router.put("/:recipeId", requireAuth, async (req, res, next) => {
    try {
        const recipe = await updateRecipe(req.params.recipeId, req.body, req.user);
        res.status(200).json({ data: recipe });
    } catch (error) {
        next(error);
    }
});

router.delete("/:recipeId", requireAuth, async (req, res, next) => {
    try {
        await deleteRecipe(req.params.recipeId, req.user);
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

export default router;

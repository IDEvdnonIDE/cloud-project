import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import recipeRoutes from "./recipeExternalRoutes.js";
import recipeInternalRoutes from "./recipeInternalRoute.js";
// Health, whoami and stress routes plus JSON 404/error handlers (Docker/Kubernetes, see healthRoutes.js).
import healthRoutes, { notFoundHandler, errorHandler } from "./healthRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Repo-root .env first, then server/.env overrides (neither required).
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, ".env"), override: true });

const app = express();
const PORT = process.env.PORT || 3000

app.use(express.json());

app.use(healthRoutes)

app.use("/api/v1/recipes-external", recipeRoutes)
app.use("/api/v1/recipes", recipeInternalRoutes)

// Must come after all routes: unknown paths -> JSON 404, errors -> JSON 400/500.
app.use(notFoundHandler)
app.use(errorHandler)

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`)
})

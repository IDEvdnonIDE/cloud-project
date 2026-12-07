import express from "express";
import recipeRoutes from "./recipeRoutes.js";
import recipeInternalRoutes from "./recipeInternalRoute.js";
// Health, whoami and stress routes plus JSON 404/error handlers (Docker/Kubernetes, see healthRoutes.js).
import healthRoutes, { notFoundHandler, errorHandler } from "./healthRoutes.js";

const app = express();
const PORT = process.env.PORT || 3000

app.use(express.json());

app.use(healthRoutes)

app.use("/api/v1/recipes-external", recipeRoutes)
app.use("/api/v1/recipes-internal", recipeInternalRoutes)

// Must come after all routes: unknown paths -> JSON 404, errors -> JSON 400/500.
app.use(notFoundHandler)
app.use(errorHandler)

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`)
})

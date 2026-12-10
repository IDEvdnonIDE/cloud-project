import * as api from "./api.js";
import * as externalApi from "./externalApi.js";

export async function searchRecipes(filters) {

    const [internalRecipes, externalRecipes] = await Promise.all([
        api.getRecipes(filters),
        externalApi.getExternalRecipes(filters)
    ]);

    return [
        ...internalRecipes,
        ...externalRecipes.data
    ]
}
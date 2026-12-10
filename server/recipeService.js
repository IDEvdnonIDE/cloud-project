import { normaliseExternalRecipe } from "./utils.js";

let URL = "https://recipeapi.io/api/v1/recipes"

// Function to get external recipes from 3rd party provider fy none or some filters.
export async function getExRecipes(query) {
    let urlQuery = new URLSearchParams(query).toString()

    try {
        const response = await fetch( // Headers with RECIPE-API key
            `${URL}?${urlQuery}`,
            {
                headers: {
                    "Authorization": `Bearer ${process.env.RECIPEAPI_KEY}`
                }
            }
        );

        if (!response.ok) {
            throw new Error(`Recipe API request failed with status ${response.status}`);
        }

        const result = await response.json();

        return {
            data: result.data.map(normaliseExternalRecipe), // Recipes from 3rd party provider has different structure (field names), so normalise
            links: result.links,
            meta: result.meta,
        }
    } catch (error) {
        console.error("External recipe search failed:", error.message);

        // If external recipe search fails, this makes it so user flow is not affected.
        return {
            data: [],
            links: {},
            meta: {}
        };
    }
}

// Function to get external recipe from 3rd party provider identified by ID
export async function getExRecipeById(id) {
    try {
        const response = await fetch(
            `${URL}/${id}`,
            {
                headers: {
                    'Authorization': `Bearer ${process.env.RECIPEAPI_KEY}`,
                }
            }
        );

        if (!response.ok) {
            throw new Error(
                `Recipe API request failed with status ${response.status}`
            );
        }

        const result = await response.json();

        // Recipes from 3rd party provider has different structure (field names), so normalise
        return await normaliseExternalRecipe(result.data);
    } catch (error) {
        console.error("External recipe fetch failed:", error.message);

        return null;
    }

}

import { normaliseExternalRecipe } from "./utils.js";

let URL = "https://recipeapi.io/api/v1/recipes"

export async function getExRecipes(query) {
    let urlQuery = new URLSearchParams(query).toString()

    try {
        const response = await fetch(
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
            data: result.data.map(normaliseExternalRecipe),
            links: result.links,
            meta: result.meta,
        }
    } catch (error) {
        console.error("External recipe search failed:", error.message);

        return {
            data: [],
            links: {},
            meta: {}
        };
    }
}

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

        return await normaliseExternalRecipe(result.data);
    } catch (error) {
        console.error("External recipe fetch failed:", error.message);

        return null;
    }

}

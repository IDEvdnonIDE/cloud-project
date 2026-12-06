let URL = "http://localhost:3000/api/v1/recipes-internal"
import { upstreamError } from "../../server/httpError.js";

export async function listRecipes(query) {
    let urlQuery = new URLSearchParams(query).toString()
    try {
        const response = await fetch(`${URL}?${urlQuery}`, {
            headers: {
                'Authorization': `Bearer ${process.env.RECIPEAPI_KEY}`
            }
        })
        if (response.status === 204 || response.headers.get('content-length') === '0') throw noContentError();
        if (!response.ok) throw upstreamError(new Error(`Recipe API request failed with status ${response.status}`));
        return await response.json();
    } catch (error) {
        throw upstreamError(error);
    }
}

export async function createRecipe(recipe) {
    try {
        const response = await fetch(`${URL}`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.RECIPEAPI_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(recipe)
        })
        if (!response.ok) throw upstreamError(new Error(`Failed to create recipe: ${response.statusText}`));
        return await response.json();
    } catch (error) {
        throw upstreamError(error);
    }
}

export async function updateRecipe(id, recipe) {
    try {
        const response = await fetch(`${URL}/${id}`, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${process.env.RECIPEAPI_KEY}`
            }
        })
        if (!response.ok) throw upstreamError(new Error(`Failed to update recipe: ${response.statusText}`));
        return await response.json();
    } catch (error) {
        throw upstreamError(error);
    }
}

export async function deleteRecipe(id) {
    try {
        const response = await fetch(`${URL}/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${process.env.RECIPEAPI_KEY}`
            }
        })
        if (!response.ok) throw upstreamError(new Error(`Failed to delete recipe: ${response.statusText}`));
        return await response.json();
    } catch (error) {
        throw upstreamError(error);
    }
}   
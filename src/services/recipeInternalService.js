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
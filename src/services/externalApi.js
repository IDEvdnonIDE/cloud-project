import { normaliseExternalRecipe } from "./recipesSearchService.js";

export async function getExternalRecipes(filters) {
    const params = new URLSearchParams();

    if (filters.q) params.set("search", filters.q);

    // todo if (filters.maxTime) filteredQuery[idx++] = `maxTime=${filters.maxTime}`; // Cannot do filter since 3rd API is together
    if (filters.ingredients.length) params.set("ingredients", filters.ingredients.join(","));
    if (filters.difficulty) params.set("difficulty", filters.difficulty.toLowerCase());
    if (filters.cuisine) params.set("cuisine", filters.cuisine.toLowerCase());
    if (filters.mealType) params.set("meal_type", filters.mealType.toLowerCase());
    // todo multiple diary tags not supported
    if (filters.diets.length) params.set("dietary_tags", filters.diets[0].toLowerCase());


    //todo delete cors config in vite file and cors in backend
    try {
        const response = await fetch(`/api/v1/recipes-external?${params.toString()}`);

        if (!response.ok) {
            throw new Error(`External API error: ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        console.log(error);

        return { data: [] }
    }
}

export async function getExternalRecipe(id) {
    const externalId = id.replace("external-", "")

    console.log(externalId)

    const response = await fetch(`/api/v1/recipes-external/${externalId}`);

    //todo: see how this affect app flow
    if (!response.ok) {
        throw new Error("Unable to load external recipe");
    }

    const data = await response.json();

    // todo: Move normalise function somewhere else
    return normaliseExternalRecipe(data.data)
}
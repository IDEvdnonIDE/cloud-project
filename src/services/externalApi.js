// Function to call NodeJS endpoint to fetch recipes by filters
export async function getExternalRecipes(filters) {
    const params = new URLSearchParams();

    if (filters.q) params.set("search", filters.q);
    if (filters.ingredients.length) params.set("ingredients", filters.ingredients.join(","));
    if (filters.difficulty) params.set("difficulty", filters.difficulty.toLowerCase());
    if (filters.cuisine) params.set("cuisine", filters.cuisine.toLowerCase());
    if (filters.mealType) params.set("meal_type", filters.mealType.toLowerCase());
    if (filters.diets.length) params.set("dietary_tags", filters.diets[0].toLowerCase());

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

// Function to call NodeJS endpoint to fetch recipe by ID
export async function getExternalRecipe(id) {
    try {
        const externalId = id.replace("external-", "")
        const response = await fetch(`/api/v1/recipes-external/${externalId}`);

        if (!response.ok) {
            throw new Error("Unable to load external recipe");
        }

        return await response.json()
    } catch (error) {
        console.log(error);
    }

}
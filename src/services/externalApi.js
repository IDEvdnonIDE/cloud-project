export async function getExternalRecipes(filters) {
    const params = new URLSearchParams();

    console.log("These are the filters")
    console.log(filters)
    if (filters.q) params.set("search", filters.q);
    //todo ensure case sensitivity
    // if (filters.maxTime) filteredQuery[idx++] = `maxTime=${filters.maxTime}`; // Cannot do filter since 3rd API is together
    if (filters.ingredients.length) params.set("ingredients", filters.ingredients.join(","));
    if (filters.difficulty) params.set("difficulty", filters.difficulty.toLowerCase());
    if (filters.cuisine) params.set("cuisine", filters.cuisine.toLowerCase());
    if (filters.mealType) params.set("meal_type", filters.mealType.toLowerCase());
    // todo multiple diary tags not supported
    if (filters.diets.length) params.set("dietary_tags", filters.diets[0].toLowerCase());

    console.log("Filters for backend =" + params.toString());

    //todo delete cors config in vite file and cors in backend
    try {
        const response = await fetch(`/api/v1/recipes?${params.toString()}`);

        if (!response.ok) {
            throw new Error(`External API error: ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        console.log(error);

        return { data: [] }
    }
}
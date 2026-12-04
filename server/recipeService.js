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

        return await response.json();
    } catch (error) {
        console.log(error.message);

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

        return await response.json();
    } catch (error) {
        console.log(error.message)

        return {

        }
    }

}

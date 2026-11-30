let URL = "https://recipeapi.io/api/v1/recipes?"

export async function getExRecipes(query) {
    let urlQuery = new URLSearchParams(query).toString()

    try {
        const response = await fetch(
            URL + urlQuery,
            {
                headers: {
                    "Authorization": `Bearer ${process.env.RECIPEAPI_KEY}`
                }
            }
        );

        if (!response.ok) {
            throw new Error(`Recipe API request failed with status ${response.status}`);
        }

        const data = await response.json();

        console.log("These are the foods ===========");
        console.log(data);
        console.log("=====================");

        return data;
    } catch (error) {
        console.log(error.message);

        return {
            data: [],
            links: {},
            meta: {}
        };
    }


}

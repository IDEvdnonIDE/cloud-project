let URL = "https://recipeapi.io/api/v1/recipes?"

export async function getExRecipes(query) {
    let urlQuery = new URLSearchParams(query).toString()
    // console.log(`These are the parameters: -${urlQuery}-`)

    try {
        const response = await fetch(
            URL + urlQuery,
            {
                headers: {
                    "Authorization": `Bearer ${process.env.RECIPEAPI_KEY}`
                }
            }
        );
        const data = await response.json();

        console.log("These are the foods ===========");
        console.log(data);
        console.log("=====================");

        if (!response.ok) {
            throw new Error(`Recipe API error: ${response.status}`);
        }

        return data;
    } catch (error) {
        console.log(error.message);
    }


}

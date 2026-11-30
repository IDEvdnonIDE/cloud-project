import * as api from "./api.js";
import * as externalApi from "./externalApi.js";

// todo Add this to vite config, and see what to do for deployment
// server: {
//     proxy: {
//         '/api': {
//             target: 'http://localhost:3000',
//                 changeOrigin: true
//         }
//     }
// },


const capitalize = (value) =>
    value
        ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
        : "";

// Convert snake_case tags into readable labels
const formatTag = (tag) =>
    tag
        .split("_")
        .map(capitalize)
        .join(" ");

export function normaliseExternalRecipe(recipe) {
    const prepTime = recipe.prep_time ?? 0;
    const cookTime = recipe.cook_time ?? 0;

    return {
        // Unique ID to avoid collisions with Firebase IDs
        id: `external-${recipe.id}`,

        // Engagement data (external API doesn't provide these)
        ups: 0,
        downs: 0,
        commentCount: 0,

        // Basic recipe information
        title: recipe.name,
        description: recipe.description ?? "",
        emoji: "🍽️",

        // Recipe instructions
        steps: recipe.instructions ?? [],

        // Ingredients
        ingredients: (recipe.ingredients ?? []).map((ingredient) => ({
            name: ingredient.name,
            qty: ingredient.quantity ?? null,
            unit: ingredient.unit ?? ""
        })),

        // Recipe metadata
        tags: (recipe.dietary_tags ?? []).map(formatTag),
        servings: recipe.servings ?? 1,
        difficulty: capitalize(recipe.difficulty),
        cuisine: capitalize(recipe.cuisine),
        mealType: capitalize(recipe.meal_type),

        // Timing
        prepTime,
        cookTime,
        totalTime: prepTime + cookTime,

        // Additional information
        image: recipe.image ?? "",
        score: null,

        // External recipes don't have Firebase authors
        authorId: null,
        author: null,

        // External API doesn't provide creation dates
        createdAt: null,

        // Useful for identifying the recipe source
        source: "external"
    };
}

export async function searchRecipes(filters) {

    const [internalRecipes, externalRecipes] = await Promise.all([
        api.getRecipes(filters),
        externalApi.getExternalRecipes(filters)
    ]);

    console.log("=== INTERNAL RECIPES ===")
    console.log(internalRecipes)
    console.log("========================")

    console.log("=== EXTERNAL RECIPES ===")
    console.log(externalRecipes)
    console.log("========================")

    let intKeys = Object.keys(internalRecipes[0]);
    let exKeys = Object.keys(normaliseExternalRecipe(externalRecipes.data[0]));


    console.log('Internal keys:')
    console.log(intKeys);
    console.log('External keys:')
    console.log(exKeys);

    const set2 = new Set(exKeys);
    const uniqueMatches = [...new Set(intKeys)].filter(item => set2.has(item));

    console.log(uniqueMatches.length); // Output: 2 (matches: 3, 4)


    return [
        ...internalRecipes,
        ...externalRecipes.data.map(normaliseExternalRecipe)
    ]
}
import type { MealType } from '../domain/types.ts'
import type { Recipe } from './types.ts'

/**
 * Approximate home-cooked portions. Tags are the source of truth for filters.
 * Stir-fries use coconut aminos so they stay gluten-free and soy-free.
 */
export const RECIPES: Recipe[] = [
  meal('bf-yogurt-berries', 'Greek yogurt with berries', 'breakfast', 340, 28, 42, 6, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free'], ['greek yogurt', 'berries', 'honey', 'pumpkin seeds']),
  meal('bf-eggs-avocado', 'Eggs and avocado', 'breakfast', 420, 24, 12, 30, ['gluten-free', 'vegetarian', 'dairy-free', 'nut-free', 'low-carb'], ['eggs', 'avocado', 'salsa']),
  meal('bf-oats-pb', 'Oats, banana, and peanut butter', 'breakfast', 480, 16, 62, 18, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'egg-free'], ['oats', 'banana', 'peanut butter']),
  meal('bf-cottage', 'Cottage cheese and pineapple', 'breakfast', 310, 32, 28, 6, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free'], ['cottage cheese', 'pineapple']),
  meal('bf-scramble', 'Spinach egg scramble', 'breakfast', 320, 22, 6, 22, ['gluten-free', 'vegetarian', 'dairy-free', 'nut-free', 'low-carb'], ['eggs', 'spinach', 'olive oil']),
  meal('bf-chia', 'Chia pudding with berries', 'breakfast', 360, 10, 38, 18, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'egg-free'], ['chia', 'almond milk', 'berries']),
  meal('bf-salmon', 'Smoked salmon rice cakes', 'breakfast', 410, 26, 32, 18, ['gluten-free', 'pescatarian', 'nut-free', 'egg-free'], ['smoked salmon', 'rice cakes', 'cream cheese', 'cucumber']),
  meal('bf-tacos', 'Egg and bean breakfast tacos', 'breakfast', 520, 28, 48, 22, ['gluten-free', 'vegetarian', 'nut-free'], ['corn tortillas', 'eggs', 'beans', 'cheddar', 'salsa']),
  meal('bf-smoothie', 'Berry yogurt smoothie', 'breakfast', 360, 30, 42, 6, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free'], ['greek yogurt', 'milk', 'berries', 'banana']),
  meal('bf-turkey-eggs', 'Turkey and eggs', 'breakfast', 390, 36, 8, 22, ['gluten-free', 'dairy-free', 'nut-free', 'low-carb'], ['turkey', 'eggs', 'fruit']),

  meal('lu-chicken-rice', 'Chicken, rice, and broccoli', 'lunch', 560, 48, 52, 12, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['chicken breast', 'rice', 'broccoli', 'olive oil']),
  meal('lu-lettuce-wraps', 'Turkey lettuce wraps', 'lunch', 380, 34, 12, 20, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'low-carb', 'soy-free'], ['turkey', 'lettuce', 'tomato', 'mustard']),
  meal('lu-tuna', 'Tuna salad and an apple', 'lunch', 460, 36, 32, 18, ['gluten-free', 'pescatarian', 'dairy-free', 'nut-free', 'soy-free'], ['tuna', 'mayonnaise', 'egg', 'celery', 'apple']),
  meal('lu-taco-bowl', 'Beef taco bowl', 'lunch', 640, 40, 52, 28, ['gluten-free', 'nut-free', 'egg-free', 'soy-free'], ['ground beef', 'rice', 'salsa', 'cheddar', 'lettuce']),
  meal('lu-salmon-quinoa', 'Salmon, quinoa, and asparagus', 'lunch', 580, 42, 38, 26, ['gluten-free', 'pescatarian', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['salmon', 'quinoa', 'asparagus', 'olive oil']),
  meal('lu-lentil', 'Lentil soup and salad', 'lunch', 430, 22, 58, 10, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['lentils', 'carrot', 'celery', 'tomato', 'greens']),
  meal('lu-shrimp', 'Shrimp stir-fry with rice', 'lunch', 520, 38, 48, 14, ['gluten-free', 'pescatarian', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['shrimp', 'rice', 'peppers', 'coconut aminos']),
  meal('lu-fajita', 'Chicken fajita bowl', 'lunch', 600, 46, 48, 22, ['gluten-free', 'nut-free', 'egg-free', 'soy-free'], ['chicken breast', 'peppers', 'rice', 'salsa', 'cheddar']),
  meal('lu-egg-salad', 'Egg salad lettuce cups', 'lunch', 410, 26, 8, 30, ['gluten-free', 'vegetarian', 'dairy-free', 'nut-free', 'low-carb', 'soy-free'], ['eggs', 'mayonnaise', 'lettuce']),
  meal('lu-chili', 'Turkey chili and rice', 'lunch', 560, 40, 54, 16, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['ground turkey', 'beans', 'tomato', 'rice']),

  meal('di-salmon-potato', 'Baked salmon, potato, and green beans', 'dinner', 640, 42, 48, 28, ['gluten-free', 'pescatarian', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['salmon', 'potato', 'green beans', 'olive oil']),
  meal('di-zoodles', 'Turkey meatballs and zucchini noodles', 'dinner', 480, 42, 16, 26, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['ground turkey', 'zucchini', 'marinara']),
  meal('di-stir-fry', 'Chicken stir-fry and rice', 'dinner', 620, 46, 58, 16, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['chicken breast', 'rice', 'broccoli', 'coconut aminos']),
  meal('di-pork', 'Pork tenderloin and sweet potato', 'dinner', 590, 44, 46, 22, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['pork tenderloin', 'sweet potato', 'salad greens']),
  meal('di-pasta', 'Gluten-free pasta with turkey sauce', 'dinner', 700, 42, 78, 22, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['gluten-free pasta', 'ground turkey', 'marinara']),
  meal('di-sheet', 'Sheet-pan chicken and vegetables', 'dinner', 610, 48, 28, 30, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['chicken thighs', 'peppers', 'onion', 'olive oil']),
  meal('di-fish-tacos', 'Fish tacos on corn tortillas', 'dinner', 560, 36, 48, 22, ['gluten-free', 'pescatarian', 'nut-free', 'soy-free'], ['white fish', 'corn tortillas', 'cabbage', 'yogurt sauce']),
  meal('di-steak', 'Steak, potato, and broccoli', 'dinner', 720, 52, 48, 32, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['steak', 'potato', 'broccoli']),
  meal('di-tofu', 'Tofu vegetable curry and rice', 'dinner', 560, 28, 64, 18, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free'], ['tofu', 'coconut milk', 'rice', 'spinach']),
  meal('di-burger', 'Burger bowl and oven fries', 'dinner', 680, 46, 42, 34, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['beef patty', 'potato', 'salad greens', 'tomato']),
  meal('di-enchilada', 'Bean and cheese enchiladas', 'dinner', 640, 26, 72, 24, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'soy-free'], ['corn tortillas', 'beans', 'cheddar', 'enchilada sauce']),
  meal('di-bean-pasta', 'White bean pasta', 'dinner', 620, 28, 84, 16, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['gluten-free pasta', 'white beans', 'marinara', 'spinach']),
  meal('di-peppers', 'Lentil stuffed peppers', 'dinner', 540, 24, 68, 16, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['bell pepper', 'lentils', 'rice', 'tomato']),
  meal('di-veg-stir', 'Vegetable stir-fry and rice', 'dinner', 520, 14, 78, 16, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['broccoli', 'peppers', 'rice', 'coconut aminos']),
  meal('di-potato-bar', 'Baked potato with beans', 'dinner', 560, 22, 86, 14, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'soy-free'], ['potato', 'beans', 'cheddar', 'salsa', 'greens']),

  meal('sn-apple-pb', 'Apple and peanut butter', 'snack', 280, 8, 28, 16, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'egg-free', 'soy-free'], ['apple', 'peanut butter']),
  meal('sn-cottage', 'Cottage cheese and tomatoes', 'snack', 180, 24, 8, 4, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'soy-free'], ['cottage cheese', 'tomato']),
  meal('sn-yogurt', 'Plain Greek yogurt', 'snack', 150, 20, 8, 4, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'soy-free'], ['greek yogurt']),
  meal('sn-hummus', 'Carrots and hummus', 'snack', 190, 6, 22, 8, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['carrots', 'hummus']),
  meal('sn-cheese', 'Cheese and olives', 'snack', 220, 12, 4, 18, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'low-carb', 'soy-free'], ['cheddar', 'olives']),
  meal('sn-banana', 'Banana', 'snack', 105, 1, 27, 0, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['banana']),
  meal('sn-eggs', 'Two boiled eggs', 'snack', 140, 12, 1, 10, ['gluten-free', 'vegetarian', 'dairy-free', 'nut-free', 'low-carb', 'soy-free'], ['eggs']),
  meal('sn-turkey', 'Turkey and rice cakes', 'snack', 200, 18, 22, 4, ['gluten-free', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['turkey', 'rice cakes']),
  meal('sn-popcorn', 'Popcorn', 'snack', 150, 3, 18, 8, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'nut-free', 'egg-free', 'soy-free'], ['popcorn', 'olive oil']),
  meal('sn-berries', 'Berries and yogurt', 'snack', 180, 16, 22, 3, ['gluten-free', 'vegetarian', 'nut-free', 'egg-free', 'soy-free'], ['greek yogurt', 'berries']),
  meal('sn-almonds', 'A handful of almonds', 'snack', 210, 8, 8, 18, ['gluten-free', 'vegetarian', 'vegan', 'dairy-free', 'egg-free', 'soy-free'], ['almonds']),

  meal('bf-bagel', 'Bagel with cream cheese', 'breakfast', 450, 14, 58, 16, ['vegetarian', 'nut-free', 'egg-free'], ['bagel', 'cream cheese'], 'Contains gluten'),
  meal('lu-sandwich', 'Turkey sandwich on wheat', 'lunch', 420, 28, 46, 12, ['dairy-free', 'nut-free', 'egg-free'], ['wheat bread', 'turkey', 'lettuce', 'mustard'], 'Contains gluten'),
  meal('di-spaghetti', 'Spaghetti and meatballs', 'dinner', 740, 36, 82, 26, ['nut-free', 'soy-free'], ['spaghetti', 'beef meatballs', 'marinara'], 'Contains gluten'),
  meal('sn-granola', 'Granola bar', 'snack', 190, 4, 28, 7, ['vegetarian'], ['granola bar'], 'Contains gluten'),
]

function meal(
  id: string,
  name: string,
  slot: MealType,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  tags: string[],
  ingredients: string[],
  note?: string,
): Recipe {
  return { id, name, slot, calories, protein, carbs, fat, tags, ingredients, note }
}

export function getRecipe(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id)
}

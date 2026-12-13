import { addDays } from '../domain/dates.ts'
import { MEAL_ORDER } from '../domain/types.ts'
import type { MealType, PlannedMeal } from '../domain/types.ts'
import { RECIPES } from './library.ts'
import type { GeneratedPlan, MealPlanGenerator, MealPlanRequest, Recipe } from './types.ts'

const SHARES: Record<MealType, number> = {
  breakfast: 0.25,
  lunch: 0.33,
  dinner: 0.32,
  snack: 0.1,
}

const DIET_OK: Record<string, (tags: string[]) => boolean> = {
  'gluten-free': (tags) => tags.includes('gluten-free'),
  'dairy-free': (tags) => tags.includes('dairy-free'),
  vegetarian: (tags) => tags.includes('vegetarian') || tags.includes('vegan'),
  vegan: (tags) => tags.includes('vegan'),
  pescatarian: (tags) => tags.includes('pescatarian') || tags.includes('vegetarian') || tags.includes('vegan'),
  'nut-free': (tags) => tags.includes('nut-free'),
  'egg-free': (tags) => tags.includes('egg-free'),
  'soy-free': (tags) => tags.includes('soy-free'),
  keto: (tags) => tags.includes('keto') || tags.includes('low-carb'),
  'low-carb': (tags) => tags.includes('low-carb') || tags.includes('keto'),
}

const ALIASES: Record<string, string[]> = {
  nuts: ['almond', 'peanut', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut'],
  nut: ['almond', 'peanut', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut'],
  peanuts: ['peanut'],
  peanut: ['peanut'],
  dairy: ['milk', 'cheese', 'yogurt', 'butter', 'cream', 'whey', 'buttermilk'],
  milk: ['milk', 'yogurt', 'cheese', 'cream', 'butter', 'whey', 'buttermilk'],
  gluten: ['wheat', 'bread', 'pasta', 'flour', 'barley', 'rye', 'bagel'],
  wheat: ['wheat', 'bread', 'flour', 'bagel'],
  eggs: ['egg'],
  egg: ['egg'],
  soy: ['soy', 'tofu', 'edamame'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster'],
  fish: ['salmon', 'tuna', 'cod', 'fish', 'anchovy'],
}

const SKIP_WHEN_TAGGED: Record<string, string[]> = {
  'gluten-free': ['wheat', 'bread', 'pasta', 'flour', 'barley', 'rye', 'bagel', 'gluten'],
  'nut-free': ['almond', 'peanut', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut'],
  'dairy-free': ['milk', 'cheese', 'yogurt', 'butter', 'cream', 'whey', 'buttermilk'],
  'egg-free': ['egg'],
  'soy-free': ['soy', 'tofu', 'edamame'],
}

const STOPWORDS = new Set([
  'with', 'from', 'that', 'this', 'have', 'like', 'love', 'food', 'meals', 'meal', 'home',
  'cooked', 'simple', 'trying', 'really', 'prefer', 'enjoy', 'want', 'some', 'more', 'less',
  'very', 'into', 'just', 'diet', 'cutting', 'late', 'night', 'snacks', 'snack',
])

export function recipeAllowed(recipe: Recipe, needs: string[], allergies: string, preferences: string): boolean {
  for (const need of needs) {
    const check = DIET_OK[need.trim().toLowerCase()]
    if (check && !check(recipe.tags)) return false
  }
  const excluded = exclusionTokens(`${allergies}, ${noPhrases(preferences)}`)
  if (!excluded.length) return true
  const skip = new Set<string>()
  for (const tag of recipe.tags) {
    for (const token of SKIP_WHEN_TAGGED[tag] ?? []) skip.add(token)
  }
  const hay = `${recipe.name} ${recipe.ingredients.join(' ')}`.toLowerCase()
  return !excluded.some((token) => !skip.has(token) && hayHas(hay, token))
}

export function generateRulePlan(request: MealPlanRequest, library: Recipe[] = RECIPES): GeneratedPlan {
  const notes: string[] = []
  const used = new Set<string>()
  let repeated = false
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(request.weekStart, index)
    const meals: PlannedMeal[] = []
    for (const slot of MEAL_ORDER) {
      const pool = library.filter((recipe) => recipe.slot === slot && recipeAllowed(recipe, request.dietaryNeeds, request.allergies, request.preferences))
      if (!pool.length) {
        notes.push(`No ${slot} matched this diet.`)
        continue
      }
      const ranked = [...pool].sort((a, b) => score(a, request, slot) - score(b, request, slot) || a.id.localeCompare(b.id))
      const fresh = ranked.find((recipe) => !used.has(recipe.id))
      const pick = fresh ?? ranked[0]
      if (!fresh) repeated = true
      if (pick) {
        used.add(pick.id)
        meals.push(toPlanned(pick, date, slot))
      }
    }
    return { date, meals }
  })
  if (repeated) notes.push('Some meals repeat so the week stays inside the diet.')
  const uniqueNotes = [...new Set(notes)]
  return { days, notes: uniqueNotes }
}

export function mealAlternatives(request: MealPlanRequest, slot: MealType, currentRecipeId: string, library: Recipe[] = RECIPES): Recipe[] {
  return library
    .filter((recipe) => recipe.slot === slot && recipe.id !== currentRecipeId && recipeAllowed(recipe, request.dietaryNeeds, request.allergies, request.preferences))
    .sort((a, b) => score(a, request, slot) - score(b, request, slot) || a.id.localeCompare(b.id))
    .slice(0, 6)
}

export const ruleBasedGenerator: MealPlanGenerator = {
  id: 'rules-v1',
  label: 'Built-in meal library',
  generate(request) {
    return Promise.resolve(generateRulePlan(request))
  },
}

export const MEAL_GENERATORS: MealPlanGenerator[] = [ruleBasedGenerator]

export function getMealGenerator(id: string): MealPlanGenerator {
  return MEAL_GENERATORS.find((generator) => generator.id === id) ?? ruleBasedGenerator
}

function score(recipe: Recipe, request: MealPlanRequest, slot: MealType): number {
  const slotCalories = Math.max(80, request.calorieTarget * SHARES[slot])
  const calorieError = Math.abs(recipe.calories - slotCalories) / slotCalories
  const targetShare = Math.min(0.45, (request.proteinTarget * 4) / Math.max(1, request.calorieTarget))
  const recipeShare = (recipe.protein * 4) / Math.max(1, recipe.calories)
  const proteinError = Math.abs(recipeShare - targetShare)
  const hay = `${recipe.name} ${recipe.ingredients.join(' ')}`.toLowerCase()
  const bonus = preferenceTokens(request.preferences).reduce((sum, token) => sum + (hayHas(hay, token) ? 0.2 : 0), 0)
  return calorieError * 2 + proteinError - bonus
}

function toPlanned(recipe: Recipe, date: string, slot: MealType): PlannedMeal {
  return {
    id: `${date}-${slot}-${recipe.id}`,
    slot,
    recipeId: recipe.id,
    name: recipe.name,
    calories: recipe.calories,
    protein: recipe.protein,
    carbs: recipe.carbs,
    fat: recipe.fat,
    portion: recipe.ingredients.join(', '),
    tags: recipe.tags,
    ingredients: recipe.ingredients,
    note: recipe.note,
  }
}

function exclusionTokens(text: string): string[] {
  const parts = text
    .toLowerCase()
    .split(/[,;/]|\band\b/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3)
  const out = new Set<string>()
  for (const part of parts) {
    const alias = ALIASES[part]
    if (alias) alias.forEach((token) => out.add(token))
    else out.add(part)
  }
  return [...out]
}

function noPhrases(preferences: string): string {
  const found = [...preferences.matchAll(/\b(?:no|without|avoid)\s+([a-z][a-z -]{1,24})/gi)].map((match) => match[1] ?? '')
  return found.join(', ')
}

function preferenceTokens(preferences: string): string[] {
  const withoutNos = preferences.replace(/\b(?:no|without|avoid)\s+[a-z][a-z -]{1,24}/gi, ' ')
  return withoutNos
    .toLowerCase()
    .split(/[^a-z]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token))
}

function hayHas(hay: string, token: string): boolean {
  if (token.length >= 5) return hay.includes(token)
  return new RegExp(`\\b${token}\\b`, 'i').test(hay)
}

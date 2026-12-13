import type { MealType, PlannedMeal } from '../domain/types.ts'

export interface Recipe {
  id: string
  name: string
  slot: MealType
  calories: number
  protein: number
  carbs: number
  fat: number
  tags: string[]
  ingredients: string[]
  note?: string
}

export interface MealPlanRequest {
  weekStart: string
  calorieTarget: number
  proteinTarget: number
  dietaryNeeds: string[]
  allergies: string
  preferences: string
}

export interface GeneratedPlan {
  days: { date: string; meals: PlannedMeal[] }[]
  notes: string[]
}

/** Swap an AI generator in later by implementing this and registering it. */
export interface MealPlanGenerator {
  id: string
  label: string
  generate(request: MealPlanRequest): Promise<GeneratedPlan>
}

import { weekStart } from '../domain/dates.ts'
import type { MealPlan, MealType, PlannedMeal } from '../domain/types.ts'
import { resolveCaptureItem } from './engine.ts'
import type { CaptureItem } from '../capture/protocol.ts'

type Ingredient = [name: string, quantity: number, unit: string]

interface DraftMeal {
  slot: MealType
  name: string
  items: Ingredient[]
}

const DAYS: { date: string; meals: DraftMeal[] }[] = [
  { date: '2026-12-14', meals: [
    { slot: 'breakfast', name: 'Greek Yogurt Bowl with Strawberries, Granola and Peanut Butter', items: [['Greek yogurt', 1.5, 'cup'], ['strawberries', 1, 'cup'], ['granola', 0.25, 'cup'], ['peanut butter', 1, 'tbsp']] },
    { slot: 'snack', name: 'Cottage Cheese and Pineapple', items: [['cottage cheese', 1, 'cup'], ['pineapple', 1, 'cup']] },
    { slot: 'lunch', name: 'Turkey, Avocado and Cheese Sandwich on Gluten-Free Bread', items: [['turkey', 5, 'oz'], ['avocado', 0.25, 'each'], ['cheddar', 1, 'oz'], ['lettuce', 1, 'cup'], ['bread', 2, 'slice'], ['cucumber', 1, 'cup'], ['fruit', 1, 'cup']] },
    { slot: 'snack', name: 'Apple, Peanut Butter and Cheddar', items: [['apple', 1, 'each'], ['peanut butter', 1, 'tbsp'], ['cheddar', 1, 'oz']] },
    { slot: 'dinner', name: 'Mediterranean Chicken Bowl with White Rice', items: [['chicken', 6, 'oz'], ['rice', 0.75, 'cup'], ['cucumber', 1, 'cup'], ['tomato', 1, 'each'], ['feta', 1, 'oz']] },
  ] },
  { date: '2026-12-15', meals: [
    { slot: 'breakfast', name: 'Gluten-Free Bagel with Eggs and Yogurt', items: [['bagel', 1, 'each'], ['cream cheese', 2, 'tbsp'], ['egg', 2, 'each'], ['Greek yogurt', 1, 'cup'], ['fruit', 1, 'cup']] },
    { slot: 'snack', name: 'String Cheese, Apple and Mixed Nuts', items: [['string cheese', 1, 'each'], ['apple', 1, 'each'], ['mixed nuts', 1, 'oz']] },
    { slot: 'lunch', name: 'Leftover Mediterranean Chicken Bowl', items: [['chicken', 6, 'oz'], ['rice', 0.75, 'cup'], ['cucumber', 1, 'cup'], ['tomato', 1, 'each'], ['feta', 1, 'oz']] },
    { slot: 'snack', name: 'Pretzels, Hummus and Turkey', items: [['pretzels', 1, 'oz'], ['hummus', 2, 'tbsp'], ['turkey', 3, 'oz']] },
    { slot: 'dinner', name: 'Shredded Beef Tacos with Avocado and Black Beans', items: [['beef', 6, 'oz'], ['avocado', 0.25, 'each'], ['lettuce', 1, 'cup'], ['black beans', 0.5, 'cup']] },
  ] },
  { date: '2026-12-16', meals: [
    { slot: 'breakfast', name: 'Cinnamon Apple Oatmeal with Walnuts and Cottage Cheese', items: [['oats', 0.5, 'cup'], ['apple', 1, 'each'], ['walnuts', 0.5, 'oz'], ['cottage cheese', 1, 'cup']] },
    { slot: 'snack', name: 'Greek Yogurt with Strawberries', items: [['Greek yogurt', 1, 'cup'], ['strawberries', 1, 'cup']] },
    { slot: 'lunch', name: 'Leftover Beef Taco Bowl', items: [['beef', 6, 'oz'], ['rice', 0.75, 'cup'], ['black beans', 0.5, 'cup'], ['lettuce', 1, 'cup'], ['avocado', 0.25, 'each']] },
    { slot: 'snack', name: 'Bell Peppers, Hummus and Cheddar', items: [['bell pepper', 1, 'cup'], ['hummus', 2, 'tbsp'], ['cheddar', 1, 'oz']] },
    { slot: 'dinner', name: 'Ground Turkey and Zucchini Skillet with Quinoa', items: [['ground turkey', 6, 'oz'], ['zucchini', 1, 'cup'], ['quinoa', 0.75, 'cup']] },
  ] },
  { date: '2026-12-17', meals: [
    { slot: 'breakfast', name: 'Avocado Toast with Cottage Cheese and Turkey Sausage', items: [['bread', 2, 'slice'], ['avocado', 0.25, 'each'], ['cottage cheese', 0.5, 'cup'], ['tomato', 1, 'each'], ['turkey sausage', 2, 'each']] },
    { slot: 'snack', name: 'Apple, Peanut Butter and String Cheese', items: [['apple', 1, 'each'], ['peanut butter', 1, 'tbsp'], ['string cheese', 1, 'each']] },
    { slot: 'lunch', name: 'Leftover Turkey Zucchini Skillet with Quinoa', items: [['ground turkey', 6, 'oz'], ['zucchini', 1, 'cup'], ['quinoa', 0.75, 'cup']] },
    { slot: 'snack', name: 'Turkey, Crackers and Cucumbers', items: [['turkey', 3, 'oz'], ['crackers', 1, 'oz'], ['cucumber', 1, 'cup']] },
    { slot: 'dinner', name: 'Grilled Steak with Asparagus and Potatoes', items: [['steak', 6, 'oz'], ['asparagus', 1, 'cup'], ['potato', 0.75, 'cup']] },
  ] },
  { date: '2026-12-18', meals: [
    { slot: 'breakfast', name: 'Greek Yogurt Bowl with Banana, Peanut Butter and Granola', items: [['Greek yogurt', 1.5, 'cup'], ['banana', 1, 'each'], ['peanut butter', 1, 'tbsp'], ['granola', 0.25, 'cup']] },
    { slot: 'snack', name: 'Hard-Boiled Egg and Clementines', items: [['egg', 1, 'each'], ['clementines', 2, 'each']] },
    { slot: 'lunch', name: 'Leftover Steak, Asparagus and Potatoes', items: [['steak', 6, 'oz'], ['asparagus', 1, 'cup'], ['potato', 0.75, 'cup']] },
    { slot: 'snack', name: 'Turkey and Cheese Roll-Ups with Carrots', items: [['turkey', 3, 'oz'], ['cheddar', 1, 'oz'], ['carrots', 1, 'cup']] },
    { slot: 'dinner', name: 'Chicken and Vegetable Stir Fry with White Rice', items: [['chicken', 6, 'oz'], ['vegetables', 1, 'cup'], ['rice', 0.75, 'cup']] },
  ] },
  { date: '2026-12-19', meals: [
    { slot: 'breakfast', name: 'Turkey Sausage, Egg, Pepper and Potato Skillet', items: [['turkey sausage', 2, 'each'], ['egg', 2, 'each'], ['bell pepper', 0.5, 'cup'], ['potato', 0.75, 'cup']] },
    { slot: 'snack', name: 'Cottage Cheese and Peaches', items: [['cottage cheese', 1, 'cup'], ['peaches', 1, 'cup']] },
    { slot: 'lunch', name: 'Leftover Stir Fry', items: [['chicken', 6, 'oz'], ['vegetables', 1, 'cup'], ['rice', 0.75, 'cup']] },
    { slot: 'snack', name: 'Cheddar, Crackers and Cucumbers', items: [['cheddar', 1, 'oz'], ['crackers', 1, 'oz'], ['cucumber', 1, 'cup']] },
    { slot: 'dinner', name: 'Mediterranean Turkey Burgers with Broccoli', items: [['ground turkey', 6, 'oz'], ['feta', 1, 'oz'], ['broccoli', 1, 'cup'], ['sauce', 1.5, 'tbsp']] },
  ] },
  { date: '2026-12-20', meals: [
    { slot: 'breakfast', name: 'Protein French Toast with Strawberries and Greek Yogurt', items: [['bread', 2, 'slice'], ['egg', 1, 'each'], ['strawberries', 1, 'cup'], ['Greek yogurt', 1, 'cup']] },
    { slot: 'snack', name: 'Grapes, Cheddar and Mixed Nuts', items: [['grapes', 1, 'cup'], ['cheddar', 1, 'oz'], ['mixed nuts', 1, 'oz']] },
    { slot: 'lunch', name: 'Leftover Turkey Burger Bowl', items: [['ground turkey', 6, 'oz'], ['lettuce', 1, 'cup'], ['cucumber', 1, 'cup'], ['tomato', 1, 'each'], ['feta', 1, 'oz'], ['sauce', 1.5, 'tbsp']] },
    { slot: 'snack', name: 'Celery with Peanut Butter and Turkey', items: [['celery', 1, 'cup'], ['peanut butter', 1, 'tbsp'], ['turkey', 3, 'oz']] },
    { slot: 'dinner', name: 'Chicken, Bacon, Avocado and Egg Cobb Salad', items: [['chicken', 6, 'oz'], ['bacon', 2, 'slice'], ['avocado', 0.25, 'each'], ['egg', 1, 'each'], ['lettuce', 2, 'cup']] },
  ] },
  { date: '2026-12-21', meals: [
    { slot: 'breakfast', name: 'Gluten-Free English Muffin with Turkey Sausage, Cheese and Fruit', items: [['english muffin', 1, 'each'], ['turkey sausage', 1, 'each'], ['cheddar', 1, 'oz'], ['fruit', 1, 'cup']] },
    { slot: 'snack', name: 'Greek Yogurt with Strawberries and Walnuts', items: [['Greek yogurt', 1, 'cup'], ['strawberries', 1, 'cup'], ['walnuts', 0.5, 'oz']] },
    { slot: 'lunch', name: 'Leftover Cobb Salad', items: [['chicken', 6, 'oz'], ['bacon', 2, 'slice'], ['avocado', 0.25, 'each'], ['egg', 1, 'each'], ['lettuce', 2, 'cup']] },
    { slot: 'snack', name: 'Cucumbers, Hummus and Cheese', items: [['cucumber', 1, 'cup'], ['hummus', 2, 'tbsp'], ['cheddar', 1, 'oz']] },
    { slot: 'dinner', name: 'Turkey and Spinach Lasagna Soup', items: [['ground turkey', 6, 'oz'], ['spinach', 1, 'cup'], ['pasta', 1, 'cup'], ['ricotta', 0.25, 'cup'], ['parmesan', 1, 'tbsp']] },
  ] },
  { date: '2026-12-22', meals: [
    { slot: 'breakfast', name: 'Banana Cinnamon Oatmeal with Peanut Butter and Cottage Cheese', items: [['oats', 0.5, 'cup'], ['banana', 1, 'each'], ['peanut butter', 1, 'tbsp'], ['cottage cheese', 1, 'cup']] },
    { slot: 'snack', name: 'Greek Yogurt with Pineapple', items: [['Greek yogurt', 1, 'cup'], ['pineapple', 1, 'cup']] },
    { slot: 'lunch', name: 'Leftover Lasagna Soup', items: [['ground turkey', 6, 'oz'], ['spinach', 1, 'cup'], ['pasta', 1, 'cup'], ['ricotta', 0.25, 'cup'], ['parmesan', 1, 'tbsp']] },
    { slot: 'snack', name: 'Turkey and Cheese Roll-Ups with Pretzels', items: [['turkey', 3, 'oz'], ['cheddar', 1, 'oz'], ['pretzels', 1, 'oz']] },
    { slot: 'dinner', name: 'Balsamic Pork Tenderloin with Green Beans and Quinoa', items: [['pork', 6, 'oz'], ['green beans', 1, 'cup'], ['quinoa', 0.75, 'cup']] },
  ] },
  { date: '2026-12-23', meals: [
    { slot: 'breakfast', name: 'Spinach, Tomato and Feta Omelet with Toast', items: [['egg', 2, 'each'], ['spinach', 1, 'cup'], ['tomato', 1, 'each'], ['feta', 1, 'oz'], ['bread', 1, 'slice']] },
    { slot: 'snack', name: 'Banana, Peanut Butter and String Cheese', items: [['banana', 1, 'each'], ['peanut butter', 1, 'tbsp'], ['string cheese', 1, 'each']] },
    { slot: 'lunch', name: 'Leftover Pork, Green Beans and Quinoa', items: [['pork', 6, 'oz'], ['green beans', 1, 'cup'], ['quinoa', 0.75, 'cup']] },
    { slot: 'snack', name: 'Hard-Boiled Egg, Carrots and Hummus', items: [['egg', 1, 'each'], ['carrots', 1, 'cup'], ['hummus', 2, 'tbsp']] },
    { slot: 'dinner', name: 'Italian Dressing Chicken with Carrots and White Rice', items: [['chicken', 6, 'oz'], ['dressing', 1.5, 'tbsp'], ['carrots', 1, 'cup'], ['rice', 0.75, 'cup']] },
  ] },
  { date: '2026-12-24', meals: [
    { slot: 'breakfast', name: 'Breakfast Casserole with Eggs, Turkey Sausage, Potatoes and Fruit', items: [['egg', 2, 'each'], ['turkey sausage', 2, 'each'], ['potato', 0.75, 'cup'], ['bell pepper', 0.5, 'cup'], ['cheddar', 1, 'oz'], ['fruit', 1, 'cup']] },
    { slot: 'snack', name: 'Clementines, Mixed Nuts and Cheddar', items: [['clementines', 2, 'each'], ['mixed nuts', 1, 'oz'], ['cheddar', 1, 'oz']] },
    { slot: 'snack', name: 'Greek Yogurt with Strawberries and Granola', items: [['Greek yogurt', 1, 'cup'], ['strawberries', 1, 'cup'], ['granola', 0.25, 'cup']] },
  ] },
]

function plannedMeal(meal: DraftMeal, date: string): PlannedMeal {
  const resolved = meal.items.map(([name, quantity, unit]) => resolveCaptureItem({
    recordType: 'food', name, basis: 'estimate', confidence: 1, quantity, unit, portionLocked: true,
  }))
  const calories = Math.round(resolved.reduce((sum, item) => sum + (item.calories ?? 0), 0))
  const protein = Math.round(resolved.reduce((sum, item) => sum + (item.protein ?? 0), 0))
  const carbs = Math.round(resolved.reduce((sum, item) => sum + (item.carbs ?? 0), 0))
  const fat = Math.round(resolved.reduce((sum, item) => sum + (item.fat ?? 0), 0) * 10) / 10
  return {
    id: `${date}-${meal.slot}-${meal.name.slice(0, 12)}`,
    slot: meal.slot,
    name: meal.name,
    portion: meal.items.map(([name, quantity, unit]) => `${quantity} ${unit} ${name}`).join(', '),
    ingredients: meal.items.map(([name]) => name),
    calories,
    protein,
    carbs,
    fat,
    note: 'USDA generic totals for these default portions. Not eaten until you confirm.',
  }
}

export const HOUSEHOLD_PLAN_NOTE = 'Dec 14–24 household plan. Gluten-free meals, default portions on this profile only. A planned meal is not logged until you tap Ate this.'

/** One plan per week, for this profile only. Another profile does not receive these portions. */
export function householdMealPlans(profileId: string, weekStartsOn: number, iso: string): MealPlan[] {
  const groups = new Map<string, { date: string; meals: PlannedMeal[] }[]>()
  for (const day of DAYS) {
    const start = weekStart(day.date, weekStartsOn)
    const days = groups.get(start) ?? []
    days.push({ date: day.date, meals: day.meals.map((meal) => plannedMeal(meal, day.date)) })
    groups.set(start, days)
  }
  return [...groups.entries()].map(([start, days]) => ({
    id: `household-${profileId}-${start}`,
    profileId,
    weekStart: start,
    generatorId: 'household-dec-2026',
    calorieTarget: 2050,
    proteinTarget: 170,
    notes: [HOUSEHOLD_PLAN_NOTE],
    days,
    createdAt: iso,
    updatedAt: iso,
  }))
}

export function ingredientsAsCapture(meal: PlannedMeal): CaptureItem[] {
  return meal.ingredients.map((name) => {
    const match = meal.portion.split(', ').find((part) => part.endsWith(name))
    const bits = match?.split(' ') ?? []
    const quantity = Number(bits[0]) || 1
    const unit = bits[1] || 'each'
    return resolveCaptureItem({ recordType: 'food', name, basis: 'estimate', confidence: 1, quantity, unit, portionLocked: true, meal: meal.slot })
  })
}

/** USDA generic servings used when a live database hit is not available yet.
 * Numbers are per one unit. They are not a branded label and not an AI guess.
 */

export interface ReferenceServing {
  keys: string[]
  unit: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

export const REFERENCE_SERVINGS: ReferenceServing[] = [
  { keys: ['greek yogurt', 'nonfat yogurt'], unit: 'cup', calories: 134, protein: 23, carbs: 8, fat: 0.7 },
  { keys: ['strawberries'], unit: 'cup', calories: 49, protein: 1, carbs: 12, fat: 0.5 },
  { keys: ['granola'], unit: 'cup', calories: 480, protein: 12, carbs: 72, fat: 16 },
  { keys: ['peanut butter'], unit: 'tbsp', calories: 94, protein: 4, carbs: 3, fat: 8 },
  { keys: ['cottage cheese'], unit: 'cup', calories: 180, protein: 25, carbs: 8, fat: 5 },
  { keys: ['pineapple'], unit: 'cup', calories: 82, protein: 1, carbs: 22, fat: 0.2 },
  { keys: ['peaches'], unit: 'cup', calories: 60, protein: 1, carbs: 15, fat: 0.4 },
  { keys: ['banana'], unit: 'each', calories: 105, protein: 1.3, carbs: 27, fat: 0.4 },
  { keys: ['apple'], unit: 'each', calories: 95, protein: 0.5, carbs: 25, fat: 0.3 },
  { keys: ['clementine', 'clementines'], unit: 'each', calories: 35, protein: 0.6, carbs: 9, fat: 0.1 },
  { keys: ['grapes'], unit: 'cup', calories: 104, protein: 1, carbs: 27, fat: 0.2 },
  { keys: ['fruit'], unit: 'cup', calories: 80, protein: 1, carbs: 20, fat: 0.3 },
  { keys: ['egg', 'eggs'], unit: 'each', calories: 72, protein: 6, carbs: 0.4, fat: 5 },
  { keys: ['turkey', 'deli turkey'], unit: 'oz', calories: 30, protein: 5.5, carbs: 0.5, fat: 0.4 },
  { keys: ['turkey sausage', 'sausage'], unit: 'each', calories: 100, protein: 6, carbs: 1, fat: 8 },
  { keys: ['chicken'], unit: 'oz', calories: 47, protein: 8, carbs: 0, fat: 1.4 },
  { keys: ['steak', 'beef'], unit: 'oz', calories: 70, protein: 8, carbs: 0, fat: 4 },
  { keys: ['ground turkey'], unit: 'oz', calories: 50, protein: 7, carbs: 0, fat: 2.5 },
  { keys: ['pork'], unit: 'oz', calories: 55, protein: 8, carbs: 0, fat: 2.5 },
  { keys: ['bacon'], unit: 'slice', calories: 43, protein: 3, carbs: 0.1, fat: 3.3 },
  { keys: ['cheddar', 'cheese'], unit: 'oz', calories: 114, protein: 7, carbs: 0.4, fat: 9 },
  { keys: ['string cheese'], unit: 'each', calories: 80, protein: 6, carbs: 1, fat: 6 },
  { keys: ['feta'], unit: 'oz', calories: 75, protein: 4, carbs: 1, fat: 6 },
  { keys: ['parmesan'], unit: 'tbsp', calories: 22, protein: 2, carbs: 0.2, fat: 1.4 },
  { keys: ['ricotta'], unit: 'cup', calories: 340, protein: 28, carbs: 12, fat: 20 },
  { keys: ['cream cheese'], unit: 'tbsp', calories: 51, protein: 1, carbs: 0.8, fat: 5 },
  { keys: ['avocado'], unit: 'each', calories: 234, protein: 3, carbs: 12, fat: 21 },
  { keys: ['hummus'], unit: 'tbsp', calories: 35, protein: 1, carbs: 3, fat: 2 },
  { keys: ['black beans'], unit: 'cup', calories: 227, protein: 15, carbs: 41, fat: 1 },
  { keys: ['rice'], unit: 'cup', calories: 206, protein: 4, carbs: 45, fat: 0.4 },
  { keys: ['quinoa'], unit: 'cup', calories: 222, protein: 8, carbs: 40, fat: 3.6 },
  { keys: ['oats', 'oatmeal'], unit: 'cup', calories: 307, protein: 13, carbs: 54, fat: 5 },
  { keys: ['potato', 'potatoes'], unit: 'cup', calories: 140, protein: 3, carbs: 32, fat: 0.2 },
  { keys: ['pasta'], unit: 'cup', calories: 180, protein: 6, carbs: 36, fat: 1 },
  { keys: ['bread', 'toast'], unit: 'slice', calories: 80, protein: 3, carbs: 15, fat: 1 },
  { keys: ['bagel'], unit: 'each', calories: 250, protein: 9, carbs: 49, fat: 1.5 },
  { keys: ['english muffin'], unit: 'each', calories: 130, protein: 5, carbs: 25, fat: 1 },
  { keys: ['pretzel', 'pretzels'], unit: 'oz', calories: 110, protein: 3, carbs: 23, fat: 1 },
  { keys: ['cracker', 'crackers'], unit: 'oz', calories: 120, protein: 3, carbs: 20, fat: 3 },
  { keys: ['walnuts', 'mixed nuts', 'nuts'], unit: 'oz', calories: 180, protein: 5, carbs: 6, fat: 16 },
  { keys: ['cucumber', 'cucumbers'], unit: 'cup', calories: 16, protein: 1, carbs: 4, fat: 0 },
  { keys: ['lettuce', 'greens'], unit: 'cup', calories: 8, protein: 0.6, carbs: 1.5, fat: 0.1 },
  { keys: ['spinach'], unit: 'cup', calories: 7, protein: 0.9, carbs: 1, fat: 0.1 },
  { keys: ['tomato'], unit: 'each', calories: 22, protein: 1, carbs: 5, fat: 0.2 },
  { keys: ['bell pepper', 'peppers'], unit: 'cup', calories: 30, protein: 1, carbs: 6, fat: 0.3 },
  { keys: ['zucchini'], unit: 'cup', calories: 21, protein: 1.5, carbs: 4, fat: 0.4 },
  { keys: ['asparagus'], unit: 'cup', calories: 27, protein: 3, carbs: 5, fat: 0.2 },
  { keys: ['broccoli'], unit: 'cup', calories: 31, protein: 2.5, carbs: 6, fat: 0.3 },
  { keys: ['green beans'], unit: 'cup', calories: 35, protein: 2, carbs: 8, fat: 0.2 },
  { keys: ['carrots'], unit: 'cup', calories: 52, protein: 1, carbs: 12, fat: 0.3 },
  { keys: ['celery'], unit: 'cup', calories: 14, protein: 0.6, carbs: 3, fat: 0.2 },
  { keys: ['vegetable', 'vegetables'], unit: 'cup', calories: 30, protein: 1.5, carbs: 6, fat: 0.2 },
  { keys: ['olive oil', 'cooking oil', 'oil'], unit: 'tbsp', calories: 119, protein: 0, carbs: 0, fat: 13.5 },
  { keys: ['butter'], unit: 'tbsp', calories: 102, protein: 0.1, carbs: 0, fat: 11.5 },
  { keys: ['dressing', 'sauce'], unit: 'tbsp', calories: 40, protein: 0.2, carbs: 2, fat: 3.5 },
  { keys: ['protein powder'], unit: 'scoop', calories: 120, protein: 24, carbs: 3, fat: 1.5 },
  { keys: ['milk'], unit: 'cup', calories: 90, protein: 8, carbs: 12, fat: 0.2 },
]

export function matchReference(name: string): ReferenceServing | null {
  const text = name.toLowerCase()
  let best: ReferenceServing | null = null
  let length = 0
  for (const row of REFERENCE_SERVINGS) {
    for (const key of row.keys) {
      if (text.includes(key) && key.length > length) {
        best = row
        length = key.length
      }
    }
  }
  return best
}

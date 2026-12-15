/** USDA-style generics, per 100 g, with a gram weight for each household unit.
 * A chip quantity is a count of that unit. It is never a fraction of an unnamed "1 serving".
 */

export type FoodUnit = 'cup' | 'tbsp' | 'tsp' | 'oz' | 'each' | 'slice' | 'scoop' | 'g'

export interface GenericFood {
  id: string
  names: string[]
  per100: { calories: number; protein: number; carbs: number; fat: number }
  grams: Partial<Record<FoodUnit, number>>
}

type Raw = [id: string, names: string, kcal: number, protein: number, carbs: number, fat: number, grams: Partial<Record<FoodUnit, number>>]

const RAW: Raw[] = [
  ['yogurt-whole', 'yogurt plain whole;whole milk yogurt', 61, 3.5, 4.7, 3.3, { cup: 245, tbsp: 15 }],
  ['yogurt-lowfat', 'yogurt;plain yogurt;yogurt plain lowfat;lowfat yogurt', 63, 5.3, 7, 1.6, { cup: 245, tbsp: 15 }],
  ['greek-nonfat', 'greek yogurt;greek yogurt nonfat;nonfat greek yogurt;nonfat plain greek yogurt', 59, 10.3, 3.6, 0.4, { cup: 227, tbsp: 15 }],
  ['greek-2', 'greek yogurt 2%;2% greek yogurt;lowfat greek yogurt', 73, 9.9, 3.9, 1.9, { cup: 227, tbsp: 15 }],
  ['greek-vanilla', 'vanilla greek yogurt;greek yogurt vanilla', 83, 8.5, 11, 0.8, { cup: 227 }],
  ['granola', 'granola;gf granola;gluten free granola;gluten-free granola', 471, 10, 64, 20, { cup: 122, tbsp: 8 }],
  ['peanut-butter', 'peanut butter;pb;nut butter', 588, 25, 20, 50, { tbsp: 16, cup: 258 }],
  ['strawberries', 'strawberry;strawberries;sliced strawberries', 32, 0.7, 7.7, 0.3, { cup: 152, each: 12 }],
  ['blueberries', 'blueberry;blueberries', 57, 0.7, 14, 0.3, { cup: 148 }],
  ['banana', 'banana;bananas', 89, 1.1, 23, 0.3, { each: 118, cup: 150 }],
  ['apple', 'apple;apples', 52, 0.3, 14, 0.2, { each: 182, cup: 125 }],
  ['grapes', 'grape;grapes', 69, 0.7, 18, 0.2, { cup: 151 }],
  ['pineapple', 'pineapple', 50, 0.5, 13, 0.1, { cup: 165 }],
  ['peaches', 'peach;peaches', 39, 0.9, 10, 0.3, { cup: 154, each: 150 }],
  ['clementine', 'clementine;clementines', 47, 0.9, 12, 0.2, { each: 74 }],
  ['orange', 'orange;oranges', 47, 0.9, 12, 0.1, { each: 131 }],
  ['raspberries', 'raspberry;raspberries', 52, 1.2, 12, 0.7, { cup: 123 }],
  ['watermelon', 'watermelon', 30, 0.6, 8, 0.2, { cup: 152 }],
  ['mango', 'mango', 60, 0.8, 15, 0.4, { cup: 165, each: 200 }],
  ['pear', 'pear', 57, 0.4, 15, 0.1, { each: 178 }],
  ['eggs', 'egg;eggs', 143, 13, 0.7, 9.5, { each: 50 }],
  ['egg-whites', 'egg white;egg whites', 52, 11, 0.7, 0.2, { each: 33, cup: 243 }],
  ['chicken-breast', 'chicken breast;chicken', 165, 31, 0, 3.6, { oz: 28 }],
  ['ground-turkey', 'ground turkey', 170, 22, 0, 9, { oz: 28 }],
  ['ground-beef', 'ground beef;beef', 250, 26, 0, 15, { oz: 28 }],
  ['steak', 'steak', 271, 26, 0, 18, { oz: 28 }],
  ['pork', 'pork;pork tenderloin', 143, 26, 0, 3.5, { oz: 28 }],
  ['salmon', 'salmon', 208, 20, 0, 13, { oz: 28 }],
  ['deli-turkey', 'deli turkey;turkey', 104, 17, 2, 2, { oz: 28 }],
  ['turkey-sausage', 'turkey sausage;sausage', 196, 16, 2, 14, { each: 50, oz: 28 }],
  ['bacon', 'bacon', 417, 13, 1, 40, { slice: 8 }],
  ['white-rice', 'white rice;rice', 130, 2.7, 28, 0.3, { cup: 158 }],
  ['brown-rice', 'brown rice', 123, 2.7, 26, 1, { cup: 195 }],
  ['quinoa', 'quinoa', 120, 4.4, 21, 1.9, { cup: 185 }],
  ['oats', 'oats;oatmeal', 379, 13, 68, 6.5, { cup: 81 }],
  ['potatoes', 'potato;potatoes', 87, 2, 20, 0.1, { cup: 150, each: 173 }],
  ['sweet-potato', 'sweet potato;sweet potatoes', 86, 1.6, 20, 0.1, { cup: 200, each: 130 }],
  ['gf-bread', 'gf bread;gluten free bread;gluten-free bread;bread;toast', 250, 5, 46, 5, { slice: 32 }],
  ['gf-bagel', 'gf bagel;gluten free bagel;bagel', 270, 9, 53, 2, { each: 95 }],
  ['tortilla', 'tortilla;tortillas;corn tortilla', 218, 5.7, 45, 2.5, { each: 24 }],
  ['black-beans', 'black beans', 132, 8.9, 24, 0.5, { cup: 172 }],
  ['hummus', 'hummus', 166, 8, 14, 10, { tbsp: 15, cup: 246 }],
  ['cheddar', 'cheddar;cheese', 403, 25, 1.3, 33, { oz: 28 }],
  ['feta', 'feta', 264, 14, 4, 21, { oz: 28 }],
  ['mozzarella', 'mozzarella', 280, 28, 3, 17, { oz: 28 }],
  ['string-cheese', 'string cheese', 280, 25, 2, 20, { each: 28 }],
  ['parmesan', 'parmesan', 431, 38, 4, 29, { tbsp: 5, oz: 28 }],
  ['cottage-2', 'cottage cheese;cottage cheese 2%', 81, 11, 4.3, 2.3, { cup: 226 }],
  ['cream-cheese', 'cream cheese', 342, 6, 4, 34, { tbsp: 14 }],
  ['avocado', 'avocado', 160, 2, 9, 15, { each: 201, cup: 150 }],
  ['olive-oil', 'olive oil;cooking oil;oil', 884, 0, 0, 100, { tbsp: 14 }],
  ['butter', 'butter', 717, 0.9, 0.1, 81, { tbsp: 14 }],
  ['ranch', 'ranch', 430, 1, 6, 44, { tbsp: 15 }],
  ['italian-dressing', 'italian dressing;dressing', 240, 0.2, 8, 23, { tbsp: 15 }],
  ['mixed-nuts', 'mixed nuts;nuts', 607, 20, 21, 54, { oz: 28, cup: 137 }],
  ['almonds', 'almond;almonds', 579, 21, 22, 50, { oz: 28, cup: 143 }],
  ['walnuts', 'walnut;walnuts', 654, 15, 14, 65, { oz: 28, cup: 117 }],
  ['vegetables', 'vegetable;vegetables', 30, 1.5, 6, 0.2, { cup: 90 }],
  ['milk', 'milk', 42, 3.4, 5, 1, { cup: 244, tbsp: 15 }],
  ['whey', 'protein powder;whey;whey protein', 400, 80, 8, 5, { scoop: 30 }],
  ['coke-zero', 'coke zero;diet coke', 0.3, 0, 0, 0, { cup: 240, each: 355 }],
  ['coke', 'coke;cola;soda', 39, 0, 10, 0, { cup: 240, each: 355 }],
  ['coffee', 'coffee', 1, 0.1, 0, 0, { cup: 240 }],
  ['creamer', 'creamer', 200, 1, 20, 12, { tbsp: 15 }],
  ['broccoli', 'broccoli', 34, 2.8, 7, 0.4, { cup: 91 }],
  ['spinach', 'spinach', 23, 2.9, 3.6, 0.4, { cup: 30 }],
  ['lettuce', 'lettuce;greens', 15, 1.4, 2.9, 0.2, { cup: 36 }],
  ['tomato', 'tomato', 18, 0.9, 3.9, 0.2, { each: 123, cup: 180 }],
  ['cucumber', 'cucumber;cucumbers', 15, 0.7, 3.6, 0.1, { cup: 104 }],
  ['carrot', 'carrot;carrots', 41, 0.9, 10, 0.2, { cup: 128 }],
  ['celery', 'celery', 14, 0.7, 3, 0.2, { cup: 101 }],
  ['zucchini', 'zucchini', 17, 1.2, 3.1, 0.3, { cup: 124 }],
  ['asparagus', 'asparagus', 20, 2.2, 3.9, 0.1, { cup: 134 }],
  ['green-beans', 'green beans', 31, 1.8, 7, 0.2, { cup: 125 }],
  ['bell-pepper', 'bell pepper;peppers', 26, 1, 6, 0.3, { cup: 149 }],
  ['onion', 'onion', 40, 1.1, 9, 0.1, { cup: 160, each: 110 }],
  ['mushroom', 'mushroom;mushrooms', 22, 3.1, 3.3, 0.3, { cup: 70 }],
  ['cauliflower', 'cauliflower;romanesco;romanesco broccoli', 25, 1.9, 5, 0.3, { cup: 107 }],
  ['kale', 'kale', 35, 2.9, 4.4, 1.5, { cup: 67 }],
  ['cabbage', 'cabbage', 25, 1.3, 6, 0.1, { cup: 89 }],
  ['corn', 'corn', 86, 3.3, 19, 1.2, { cup: 154 }],
  ['peas', 'peas', 81, 5.4, 14, 0.4, { cup: 160 }],
  ['shrimp', 'shrimp', 99, 24, 0.2, 0.3, { oz: 28 }],
  ['tuna', 'tuna', 132, 29, 0, 1, { oz: 28 }],
  ['cod', 'cod', 82, 18, 0, 0.7, { oz: 28 }],
  ['tilapia', 'tilapia', 96, 20, 0, 1.7, { oz: 28 }],
  ['ham', 'ham', 145, 21, 1.5, 6, { oz: 28 }],
  ['hot-dog', 'hot dog', 290, 10, 2, 26, { each: 45 }],
  ['pasta', 'pasta', 131, 5, 25, 1.1, { cup: 140 }],
  // USDA SR Legacy FDC 169770, "Macaroni and cheese, box mix with cheese sauce, prepared": 164 kcal, 6.68 g protein, 23.1 g carbohydrate, 4.99 g fat per 100 g. 1 cup prepared is 189 g.
  ['mac-cheese', 'mac and cheese;macaroni and cheese;mac cheese;macaroni cheese;baked mac and cheese;baked macaroni and cheese', 164, 6.68, 23.1, 4.99, { cup: 189 }],
  ['gf-pasta', 'gf pasta;gluten free pasta', 150, 4, 32, 1, { cup: 140 }],
  ['english-muffin', 'english muffin', 227, 8, 44, 2, { each: 57 }],
  ['pretzel', 'pretzel;pretzels', 380, 10, 80, 3, { oz: 28 }],
  ['cracker', 'cracker;crackers', 430, 9, 71, 12, { oz: 28 }],
  ['popcorn', 'popcorn', 387, 13, 78, 4, { cup: 8 }],
  ['rice-cake', 'rice cake', 387, 8, 82, 3, { each: 9 }],
  ['bread-wheat', 'wheat bread', 247, 13, 41, 3.4, { slice: 28 }],
  ['sour-cream', 'sour cream', 198, 2.4, 4.6, 19, { tbsp: 12 }],
  ['mayo', 'mayo;mayonnaise', 680, 1, 0.6, 75, { tbsp: 14 }],
  ['ketchup', 'ketchup', 112, 1, 26, 0.2, { tbsp: 17 }],
  ['mustard', 'mustard', 66, 4, 6, 3, { tbsp: 15 }],
  ['salsa', 'salsa', 36, 1.5, 7, 0.2, { tbsp: 16, cup: 259 }],
  ['soy-sauce', 'soy sauce', 53, 8, 5, 0.1, { tbsp: 16 }],
  ['honey', 'honey', 304, 0.3, 82, 0, { tbsp: 21 }],
  ['jam', 'jam;jelly', 250, 0.4, 66, 0.1, { tbsp: 20 }],
  ['maple', 'maple syrup;syrup', 260, 0, 67, 0.1, { tbsp: 20 }],
  ['almond-milk', 'almond milk', 15, 0.6, 0.6, 1.1, { cup: 240 }],
  ['oat-milk', 'oat milk', 48, 1, 7, 1.5, { cup: 240 }],
  ['orange-juice', 'orange juice', 45, 0.7, 10, 0.2, { cup: 248 }],
  ['tofu', 'tofu', 76, 8, 1.9, 4.8, { oz: 28, cup: 252 }],
  ['lentils', 'lentils', 116, 9, 20, 0.4, { cup: 198 }],
  ['chickpeas', 'chickpeas', 164, 8.9, 27, 2.6, { cup: 164 }],
  ['kidney-beans', 'kidney beans', 127, 8.7, 23, 0.5, { cup: 177 }],
  ['edamame', 'edamame', 121, 12, 9, 5, { cup: 155 }],
  ['peanuts', 'peanut;peanuts', 567, 26, 16, 49, { oz: 28 }],
  ['cashews', 'cashew;cashews', 553, 18, 30, 44, { oz: 28 }],
  ['pistachios', 'pistachio;pistachios', 560, 20, 28, 45, { oz: 28 }],
  ['pecans', 'pecan;pecans', 691, 9, 14, 72, { oz: 28 }],
  ['chia', 'chia', 486, 17, 42, 31, { tbsp: 12 }],
  ['flax', 'flax', 534, 18, 29, 42, { tbsp: 10 }],
  ['shrimp-cocktail', 'cocktail sauce', 110, 1, 26, 0.3, { tbsp: 15 }],
  ['ice-cream', 'ice cream', 207, 3.5, 24, 11, { cup: 132 }],
  ['chocolate', 'chocolate', 546, 5, 60, 31, { oz: 28 }],
  ['cookie', 'cookie', 480, 5, 66, 22, { each: 16 }],
  ['pancake', 'pancake', 227, 6, 28, 10, { each: 38 }],
  ['waffle', 'waffle', 291, 7, 33, 14, { each: 33 }],
  ['cereal', 'cereal', 370, 7, 84, 2, { cup: 40 }],
  ['pizza', 'pizza', 266, 11, 33, 10, { slice: 107 }],
  ['fries', 'fries;french fries', 312, 3.4, 41, 15, { cup: 117 }],
  ['bread-white', 'white bread', 265, 9, 49, 3.2, { slice: 25 }],
  ['pita', 'pita', 275, 9, 55, 1.2, { each: 60 }],
  ['naan', 'naan', 291, 9, 50, 6, { each: 90 }],
  ['roll', 'roll;dinner roll', 280, 9, 52, 4, { each: 43 }],
  ['hash-brown', 'hash brown', 265, 3, 35, 12, { cup: 156 }],
  ['sauerkraut', 'sauerkraut', 19, 0.9, 4, 0.1, { cup: 142 }],
  ['pickle', 'pickle', 11, 0.3, 2.3, 0.2, { each: 35 }],
  ['olive', 'olive;olives', 115, 0.8, 6, 11, { each: 4 }],
  ['garlic', 'garlic', 149, 6.4, 33, 0.5, { each: 3 }],
  ['ginger', 'ginger', 80, 1.8, 18, 0.8, { tbsp: 6 }],
  ['basil', 'basil', 23, 3.2, 2.6, 0.6, { cup: 24 }],
  ['cilantro', 'cilantro', 23, 2.1, 3.7, 0.5, { cup: 16 }],
  ['lemon', 'lemon', 29, 1.1, 9, 0.3, { each: 58 }],
  ['lime', 'lime', 30, 0.7, 11, 0.2, { each: 67 }],
  ['kiwi', 'kiwi', 61, 1.1, 15, 0.5, { each: 69 }],
  ['plum', 'plum', 46, 0.7, 11, 0.3, { each: 66 }],
  ['cherry', 'cherry;cherries', 50, 1, 12, 0.3, { cup: 154 }],
  ['cantaloupe', 'cantaloupe', 34, 0.8, 8, 0.2, { cup: 160 }],
  ['honeydew', 'honeydew', 36, 0.5, 9, 0.1, { cup: 170 }],
  ['coconut', 'coconut', 354, 3.3, 15, 33, { cup: 80 }],
  ['raisins', 'raisin;raisins', 299, 3.1, 79, 0.5, { cup: 165 }],
  ['dates', 'date;dates', 282, 2.5, 75, 0.4, { each: 24 }],
  ['fig', 'fig', 74, 0.8, 19, 0.3, { each: 50 }],
  ['applesauce', 'applesauce', 68, 0.2, 18, 0.1, { cup: 244 }],
  ['yogurt-drink', 'kefir', 64, 3.5, 5, 3.5, { cup: 243 }],
  ['swiss', 'swiss cheese', 380, 27, 5, 28, { oz: 28 }],
  ['provolone', 'provolone', 352, 26, 2, 27, { oz: 28 }],
  ['american-cheese', 'american cheese', 330, 16, 8, 27, { slice: 21 }],
  ['ricotta', 'ricotta', 174, 11, 3, 13, { cup: 246 }],
  ['ghee', 'ghee', 876, 0.3, 0, 99, { tbsp: 14 }],
  ['coconut-oil', 'coconut oil', 892, 0, 0, 100, { tbsp: 14 }],
  ['canola', 'canola oil', 884, 0, 0, 100, { tbsp: 14 }],
  ['vinegar', 'vinegar', 18, 0, 0.04, 0, { tbsp: 15 }],
  ['bbq', 'bbq sauce', 172, 0.8, 41, 0.6, { tbsp: 17 }],
  ['alfredo', 'alfredo', 165, 3, 5, 15, { cup: 250 }],
  ['marinara', 'marinara', 50, 1.4, 8, 1.5, { cup: 250 }],
  ['pesto', 'pesto', 418, 6, 6, 42, { tbsp: 16 }],
  ['guacamole', 'guacamole', 157, 2, 8, 14, { tbsp: 15, cup: 232 }],
  ['refried-beans', 'refried beans', 108, 6, 16, 2.5, { cup: 253 }],
  ['corn-chips', 'tortilla chips', 497, 7, 67, 23, { oz: 28 }],
  ['potato-chips', 'potato chips', 536, 7, 53, 35, { oz: 28 }],
  ['protein-bar', 'protein bar', 400, 30, 40, 12, { each: 60 }],
  ['beef-jerky', 'jerky', 410, 33, 11, 26, { oz: 28 }],
  ['turkey-breast', 'turkey breast', 135, 30, 0, 1, { oz: 28 }],
  ['lamb', 'lamb', 258, 25, 0, 17, { oz: 28 }],
  ['bison', 'bison', 143, 28, 0, 2.4, { oz: 28 }],
  ['duck', 'duck', 337, 19, 0, 28, { oz: 28 }],
  ['scallop', 'scallop;scallops', 111, 21, 5, 0.8, { oz: 28 }],
  ['crab', 'crab', 97, 19, 0, 1.5, { oz: 28 }],
  ['lobster', 'lobster', 89, 19, 0, 0.9, { oz: 28 }],
  ['oyster', 'oyster', 68, 7, 4, 2.5, { oz: 28 }],
  ['sardine', 'sardine', 208, 25, 0, 11, { oz: 28 }],
  ['trout', 'trout', 190, 21, 0, 11, { oz: 28 }],
  ['halibut', 'halibut', 111, 23, 0, 1.6, { oz: 28 }],
  ['cabbage-slaw', 'coleslaw', 150, 1, 14, 10, { cup: 120 }],
  ['sweet-corn', 'sweet corn', 96, 3.4, 21, 1.5, { cup: 154 }],
  ['beet', 'beet;beets', 44, 1.7, 10, 0.2, { cup: 136 }],
  ['brussels', 'brussels sprouts', 36, 2.6, 7, 0.5, { cup: 88 }],
  ['eggplant', 'eggplant', 25, 1, 6, 0.2, { cup: 82 }],
  ['squash', 'squash', 16, 1, 3.4, 0.2, { cup: 113 }],
  ['pumpkin', 'pumpkin', 26, 1, 7, 0.1, { cup: 245 }],
  ['radish', 'radish', 16, 0.7, 3.4, 0.1, { cup: 116 }],
  ['turnip', 'turnip', 28, 0.9, 6, 0.1, { cup: 156 }],
  ['artichoke', 'artichoke', 47, 3.3, 11, 0.2, { each: 120 }],
  ['green-onion', 'green onion;scallion', 32, 1.8, 7, 0.2, { cup: 100 }],
  ['leek', 'leek', 61, 1.5, 14, 0.3, { cup: 89 }],
  ['fennel', 'fennel', 31, 1.2, 7, 0.2, { cup: 87 }],
  ['arugula', 'arugula', 25, 2.6, 3.7, 0.7, { cup: 20 }],
  ['romaine', 'romaine', 17, 1.2, 3.3, 0.3, { cup: 47 }],
  ['iceberg', 'iceberg', 14, 0.9, 3, 0.1, { cup: 72 }],
]

function row(entry: Raw): GenericFood {
  return {
    id: entry[0],
    names: entry[1].split(';'),
    per100: { calories: entry[2], protein: entry[3], carbs: entry[4], fat: entry[5] },
    grams: entry[6],
  }
}

export const GENERIC_FOODS: GenericFood[] = RAW.map(row)

export function stem(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((word) => {
    if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
    if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
    return word
  }).join(' ')
}

export function matchGeneric(name: string): GenericFood | null {
  const text = stem(name)
  let best: GenericFood | null = null
  let length = 0
  for (const food of GENERIC_FOODS) {
    for (const alias of food.names) {
      const key = stem(alias)
      if (!key) continue
      if ((text === key || text.includes(key)) && key.length > length) {
        best = food
        length = key.length
      }
    }
  }
  return best
}

const GRAM_FALLBACK: Record<FoodUnit, number> = { cup: 240, tbsp: 15, tsp: 5, oz: 28.35, each: 100, slice: 30, scoop: 30, g: 1 }

export function gramsFor(food: GenericFood, quantity: number, unit: string): number {
  const key = (unit === 'tablespoon' ? 'tbsp' : unit) as FoodUnit
  const each = food.grams[key] ?? GRAM_FALLBACK[key] ?? 100
  return quantity * each
}

export function nutritionFor(food: GenericFood, quantity: number, unit: string): { calories: number; protein: number; carbs: number; fat: number } {
  const factor = gramsFor(food, quantity, unit) / 100
  const round = (value: number) => Math.round(value * factor * 10) / 10
  return {
    calories: round(food.per100.calories),
    protein: round(food.per100.protein),
    carbs: round(food.per100.carbs),
    fat: round(food.per100.fat),
  }
}

/** Per one unit, unrounded. Rounding one gram of a low-protein food to 0.1 g would wipe the protein when the grams are applied later. */
export function perUnit(food: GenericFood, unit: string): { calories: number; protein: number; carbs: number; fat: number } {
  const factor = gramsFor(food, 1, unit) / 100
  return {
    calories: food.per100.calories * factor,
    protein: food.per100.protein * factor,
    carbs: food.per100.carbs * factor,
    fat: food.per100.fat * factor,
  }
}

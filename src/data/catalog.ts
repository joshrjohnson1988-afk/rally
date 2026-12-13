export interface CatalogFood {
  id: string
  name: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  serving: string
  glutenFree: boolean
  category: 'common' | 'fast-food' | 'snack' | 'drink'
}

/** Approximate portions, useful for a fast log. Not a medical database. */
export const CATALOG: CatalogFood[] = [
  item('egg', 'Egg', 70, '1 large', true, 'common', 6, 0, 5),
  item('egg-whites', 'Egg whites', 50, '1/2 cup', true, 'common', 11, 1, 0),
  item('greek-yogurt', 'Greek yogurt, plain', 100, '170 g', true, 'common', 18, 6, 0),
  item('oats', 'Oats, cooked', 150, '1 cup', true, 'common', 5, 27, 3),
  item('banana', 'Banana', 105, '1 medium', true, 'common', 1, 27, 0),
  item('apple', 'Apple', 95, '1 medium', true, 'common', 0, 25, 0),
  item('berries', 'Mixed berries', 70, '1 cup', true, 'common', 1, 17, 0),
  item('avocado', 'Avocado', 240, '1 whole', true, 'common', 3, 12, 22),
  item('peanut-butter', 'Peanut butter', 190, '2 tbsp', true, 'common', 7, 7, 16),
  item('chicken-breast', 'Chicken breast', 185, '4 oz cooked', true, 'common', 35, 0, 4),
  item('turkey', 'Turkey, sliced', 120, '4 oz', true, 'common', 22, 2, 2),
  item('salmon', 'Salmon', 230, '4 oz cooked', true, 'common', 25, 0, 14),
  item('ground-beef', 'Ground beef, 90%', 250, '4 oz cooked', true, 'common', 28, 0, 15),
  item('rice', 'White rice, cooked', 205, '1 cup', true, 'common', 4, 45, 0),
  item('quinoa', 'Quinoa, cooked', 220, '1 cup', true, 'common', 8, 39, 4),
  item('potato', 'Potato, baked', 160, '1 medium', true, 'common', 4, 37, 0),
  item('sweet-potato', 'Sweet potato', 180, '1 medium', true, 'common', 4, 41, 0),
  item('broccoli', 'Broccoli', 55, '1 cup cooked', true, 'common', 4, 11, 0),
  item('salad', 'Green salad', 40, '2 cups', true, 'common', 2, 6, 0),
  item('olive-oil', 'Olive oil', 120, '1 tbsp', true, 'common', 0, 0, 14),
  item('beans', 'Black beans', 230, '1 cup', true, 'common', 15, 41, 1),
  item('lentils', 'Lentils, cooked', 230, '1 cup', true, 'common', 18, 40, 1),
  item('corn-tortilla', 'Corn tortillas', 140, '2 tortillas', true, 'common', 4, 24, 2),
  item('gf-bread', 'Gluten-free bread', 160, '2 slices', true, 'common', 4, 30, 4),
  item('wheat-bread', 'Wheat bread', 140, '2 slices', false, 'common', 6, 24, 2),
  item('cheddar', 'Cheddar cheese', 220, '2 oz', true, 'common', 14, 1, 18),
  item('milk', 'Milk, 2%', 150, '1 cup', true, 'drink', 8, 12, 5),
  item('latte', 'Latte', 190, '12 oz', true, 'drink', 10, 18, 8),
  item('oj', 'Orange juice', 110, '8 oz', true, 'drink', 2, 26, 0),
  item('cola', 'Cola', 140, '12 oz', true, 'drink', 0, 39, 0),
  item('cola-zero', 'Cola, zero sugar', 0, '12 oz', true, 'drink', 0, 0, 0),
  item('beer', 'Beer', 150, '12 oz', false, 'drink', 1, 13, 0),
  item('wine', 'Wine', 125, '5 oz', true, 'drink', 0, 4, 0),
  item('sweet-tea', 'Sweet tea', 150, '16 oz', true, 'drink', 0, 38, 0),
  item('protein-shake', 'Protein shake', 160, '1 scoop with water', true, 'drink', 25, 4, 2),
  item('chips', 'Potato chips', 270, '1.5 oz bag', true, 'snack', 3, 26, 17),
  item('popcorn', 'Popcorn, air-popped', 90, '3 cups', true, 'snack', 3, 18, 1),
  item('ice-cream', 'Ice cream', 270, '1 cup', true, 'snack', 5, 32, 14),
  item('chocolate', 'Dark chocolate', 170, '1 oz', true, 'snack', 2, 13, 12),
  item('almonds', 'Almonds', 210, '1 oz', true, 'snack', 8, 6, 18),
  item('hummus', 'Hummus', 160, '1/4 cup', true, 'snack', 5, 14, 10),
  item('burger', 'Hamburger', 250, '1 plain', false, 'fast-food', 13, 31, 8),
  item('cheeseburger', 'Cheeseburger', 300, '1', false, 'fast-food', 15, 32, 12),
  item('fries', 'French fries, medium', 340, '1 medium', true, 'fast-food', 4, 44, 16),
  item('nuggets', 'Chicken nuggets, 6', 280, '6 pieces', false, 'fast-food', 14, 18, 18),
  item('grilled-nuggets', 'Grilled chicken nuggets, 8', 130, '8 pieces', true, 'fast-food', 25, 2, 3),
  item('chicken-sandwich', 'Fried chicken sandwich', 500, '1', false, 'fast-food', 28, 48, 22),
  item('burrito-bowl', 'Chicken burrito bowl', 700, 'bowl, no tortilla', true, 'fast-food', 45, 70, 22),
  item('protein-style', 'Burger, protein style', 330, 'no bun', true, 'fast-food', 18, 11, 24),
  item('taco', 'Hard taco', 170, '1', false, 'fast-food', 8, 13, 9),
  item('pizza', 'Cheese pizza', 285, '1 slice', false, 'fast-food', 12, 36, 10),
  item('sub', 'Turkey sub, 6 inch', 280, '6 inch', false, 'fast-food', 18, 46, 4),
  item('caesar', 'Chicken Caesar salad', 520, '1 salad with dressing', false, 'fast-food', 32, 24, 32),
  item('hash-browns', 'Hash browns', 150, '1 patty', true, 'fast-food', 1, 15, 9),
]

function item(
  id: string,
  name: string,
  calories: number,
  serving: string,
  glutenFree: boolean,
  category: CatalogFood['category'],
  protein?: number,
  carbs?: number,
  fat?: number,
): CatalogFood {
  return { id, name, calories, serving, glutenFree, category, protein, carbs, fat }
}

export function searchCatalog(query: string, glutenFreeFirst: boolean): CatalogFood[] {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matched = CATALOG.filter((food) => {
    const hay = `${food.name} ${food.category}`.toLowerCase()
    return tokens.every((token) => hay.includes(token))
  })
  if (!glutenFreeFirst) return matched
  return [...matched].sort((a, b) => Number(b.glutenFree) - Number(a.glutenFree) || a.name.localeCompare(b.name))
}

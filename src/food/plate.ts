export interface PlatePart {
  name: string
  role: 'item' | 'side' | 'sauce' | 'drink'
  calories: number
  protein?: number
  carbs?: number
  fat?: number
}

/** One multiply for the serving. Removing a part drops only that part. */
export function plateTotals(parts: PlatePart[], servings = 1): { calories: number; protein: number; carbs: number; fat: number } {
  const factor = servings > 0 ? servings : 1
  const calories = parts.reduce((sum, part) => sum + part.calories, 0)
  const protein = parts.reduce((sum, part) => sum + (part.protein ?? 0), 0)
  const carbs = parts.reduce((sum, part) => sum + (part.carbs ?? 0), 0)
  const fat = parts.reduce((sum, part) => sum + (part.fat ?? 0), 0)
  const round = (value: number) => Math.round(value * factor * 10) / 10
  return {
    calories: Math.round(calories * factor),
    protein: round(protein),
    carbs: round(carbs),
    fat: round(fat),
  }
}

export interface ConfigPart extends PlatePart {
  /** False when this add-on has no database or label numbers. Its calories stay at 0. */
  verified: boolean
}

/** Size is applied once. An unverified add-on does not invent calories. */
export function configuredMeal(parts: ConfigPart[], size: number, removed: string[]): {
  calories: number
  protein: number
  carbs: number
  fat: number
  parts: ConfigPart[]
  estimated: boolean
} {
  let kept = parts
  for (const name of removed) kept = withoutPart(kept, name) as ConfigPart[]
  const totals = plateTotals(kept, size)
  return { ...totals, parts: kept, estimated: kept.some((part) => !part.verified) }
}

export function withoutPart(parts: PlatePart[], name: string): PlatePart[] {
  const needle = name.trim().toLowerCase()
  if (!needle) return parts
  return parts.filter((part) => {
    const label = part.name.trim().toLowerCase()
    return label !== needle && !label.includes(needle)
  })
}

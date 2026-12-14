export interface PlatePart {
  name: string
  role: 'item' | 'side' | 'sauce' | 'drink'
  calories: number
  protein?: number
}

/** One multiply for the serving. Removing a part drops only that part. */
export function plateTotals(parts: PlatePart[], servings = 1): { calories: number; protein: number } {
  const factor = servings > 0 ? servings : 1
  const calories = parts.reduce((sum, part) => sum + part.calories, 0)
  const protein = parts.reduce((sum, part) => sum + (part.protein ?? 0), 0)
  return {
    calories: Math.round(calories * factor),
    protein: Math.round(protein * factor * 10) / 10,
  }
}

export function withoutPart(parts: PlatePart[], name: string): PlatePart[] {
  const needle = name.trim().toLowerCase()
  if (!needle) return parts
  return parts.filter((part) => {
    const label = part.name.trim().toLowerCase()
    return label !== needle && !label.includes(needle)
  })
}

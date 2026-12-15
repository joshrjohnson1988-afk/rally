/** A photo or a measurement can be saved with no weight. An empty form is refused instead of dropped. */
export function checkInBlockReason(input: { weight: string; photoCount: number; details: string[] }): string | null {
  const weight = Number(input.weight)
  const hasWeight = Number.isFinite(weight) && weight > 0
  const hasDetail = input.details.some((value) => value.trim() !== '')
  if (!hasWeight && input.photoCount === 0 && !hasDetail) return 'Add a weight, a measurement, or a photo. Nothing was saved.'
  return null
}

import type { Units } from './types.ts'

export const KG_PER_LB = 0.45359237
export const CM_PER_IN = 2.54
export const ML_PER_FL_OZ = 29.5735295625

export function roundTo(value: number, step: number): number {
  if (step <= 0) return value
  return Math.round(value / step) * step
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB
}

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB
}

export function inToCm(inches: number): number {
  return inches * CM_PER_IN
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_IN
}

export function ozToMl(oz: number): number {
  return oz * ML_PER_FL_OZ
}

export function mlToOz(ml: number): number {
  return ml / ML_PER_FL_OZ
}

export function ftInToCm(feet: number, inches: number): number {
  return inToCm(feet * 12 + inches)
}

export function cmToFtIn(cm: number): { feet: number; inches: number } {
  const total = Math.round(cmToIn(cm))
  return { feet: Math.floor(total / 12), inches: total % 12 }
}

export function formatWeight(kg: number, units: Units, digits = 1): string {
  const value = units === 'us' ? kgToLb(kg) : kg
  const unit = units === 'us' ? 'lb' : 'kg'
  return `${value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits })} ${unit}`
}

export function formatWeightValue(kg: number, units: Units, digits = 1): string {
  const value = units === 'us' ? kgToLb(kg) : kg
  return value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits })
}

export function formatLength(cm: number, units: Units): string {
  if (units === 'metric') return `${round1(cm)} cm`
  return `${round1(cmToIn(cm))} in`
}

export function formatHeight(cm: number, units: Units): string {
  if (units === 'metric') return `${Math.round(cm)} cm`
  const { feet, inches } = cmToFtIn(cm)
  return `${feet}′${inches}″`
}

export function formatWater(ml: number, units: Units): string {
  if (units === 'metric') {
    if (ml >= 1000) return `${(ml / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} L`
    return `${Math.round(ml)} ml`
  }
  return `${Math.round(mlToOz(ml))} oz`
}

export function formatWaterValue(ml: number, units: Units): string {
  if (units === 'metric') return Math.round(ml).toLocaleString()
  return Math.round(mlToOz(ml)).toLocaleString()
}

export function waterUnit(units: Units): string {
  return units === 'metric' ? 'ml' : 'oz'
}

export function weightUnit(units: Units): string {
  return units === 'us' ? 'lb' : 'kg'
}

export function lengthUnit(units: Units): string {
  return units === 'us' ? 'in' : 'cm'
}

export function displayWeightToKg(value: number, units: Units): number {
  return units === 'us' ? lbToKg(value) : value
}

export function displayLengthToCm(value: number, units: Units): number {
  return units === 'us' ? inToCm(value) : value
}

export function displayWaterToMl(value: number, units: Units): number {
  return units === 'us' ? ozToMl(value) : value
}

export function waterQuickAdds(units: Units): { label: string; ml: number }[] {
  if (units === 'metric') {
    return [
      { label: '+250 ml', ml: 250 },
      { label: '+500 ml', ml: 500 },
      { label: '+750 ml', ml: 750 },
    ]
  }
  return [
    { label: '+8 oz', ml: ozToMl(8) },
    { label: '+16 oz', ml: ozToMl(16) },
    { label: '+24 oz', ml: ozToMl(24) },
  ]
}

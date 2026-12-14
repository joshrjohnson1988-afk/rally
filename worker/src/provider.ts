import { DEFAULT_GEMINI_MODEL, MAX_OUTPUT_TOKENS } from '../../src/capture/protocol.ts'

export interface ProviderInput {
  text?: string
  imageBase64?: string
  mime?: string
  today?: string
  extra?: string
}

export interface ProviderOutput {
  text: string
  inputTokens: number
  outputTokens: number
  thoughtTokens: number
}

export interface GeminiEnv {
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
}

/**
 * Thin adapter. Gemini 3.5 Flash-Lite is the default. Swap the model with GEMINI_MODEL.
 * A second provider would be another function with this same return shape.
 */
export async function generateCapture(env: GeminiEnv, input: ProviderInput): Promise<ProviderOutput> {
  if (!env.GEMINI_API_KEY) {
    throw new ProviderError('The AI provider key is not configured on the worker.', 503)
  }
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  const parts: Record<string, unknown>[] = [{ text: buildPrompt(input.today, input.extra) }]
  if (input.text) parts.push({ text: input.text })
  if (input.imageBase64) {
    parts.push({ inlineData: { mimeType: input.mime || 'image/jpeg', data: input.imageBase64 } })
  }
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.1,
        // Gemini 3.x rejects thinkingBudget (400); only 2.5 models accept it.
        ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    }),
  })
  if (!response.ok) {
    await response.arrayBuffer().catch(() => undefined)
    if (response.status === 429) {
      throw new ProviderError('AI is busy, try again in a minute.', 429, response.headers.get('retry-after') ?? undefined)
    }
    if (response.status >= 500) throw new ProviderError('AI service unavailable.', 503)
    throw new ProviderError('The model request failed. Nothing was saved.', 502)
  }
  const payload = await response.json() as {
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  if (!text) throw new ProviderError('The model returned an empty response. Try again.', 502)
  return {
    text,
    inputTokens: payload.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
    thoughtTokens: payload.usageMetadata?.thoughtsTokenCount ?? 0,
  }
}

export class ProviderError extends Error {
  status: number
  retryAfter?: string
  constructor(message: string, status: number, retryAfter?: string) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

function buildPrompt(today: string | undefined, extra: string | undefined): string {
  const day = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : 'unknown'
  return `${PROMPT}
Today is ${day}. If a date shows no year, use the most recent such month and day on or before today. A date up to two days after today still belongs to this year.
Copy the date shown on any screenshot, including the year when it is printed. Leave date empty only when no date is visible.
A smart scale may also show body fat percent, muscle, body water percent, bone, visceral fat, and BMI. Put muscle in muscleLb and bone in boneLb when the unit is pounds. Include every value you can see.
Do not invent calories for a photo of food. A nutrition label's printed numbers are the only food calories you may return.
${extra ?? ''}`
}

const PROMPT = `You classify one health note or image for a private tracker. Return only JSON.
Shape: {"format":"rally-capture","kind":"...","confidence":0-1,"question":"optional","items":[...]}.
kind is one of: food, drink, label, workout, steps, sleep, body, multiple, unknown.
Each item needs recordType (food, drink, workout, steps, sleep, weight, measurement), name, basis, confidence.
basis is "estimate" for a photo of food or a guessed portion. basis is "extracted" when the number is printed on a label or screenshot.
For every food item, quantity, unit, qtyLow, and qtyHigh are required. quantity is your best portion estimate in that unit. qtyLow and qtyHigh are the range. unit is cup, tbsp, oz, each, slice, or scoop. Do not calculate calories, protein, carbs, or fat for a photo. Include brand when you can see it, form ("base" or "topping"), visibility "visible" or "hidden_possible", and questions as one short string separated by semicolons. A bowl base such as yogurt, oats, or rice is about 1 cup, not a spoonful. Granola on top is about 1/4 cup. Nut butter is about 1 tbsp. Berries are about 1/2 to 1 cup. For a record that is not food, set quantity to 1, unit to each, and qtyLow and qtyHigh to 1.
A plate with several foods but one meal is kind "food" and lists each food as its own item. Use "multiple" only when different record types appear (for example food plus a workout).
A nutrition label's printed calories, protein, carbs, and fat are extracted. Copy those numbers. Do not adjust them.
If several records are visible, kind is "multiple" and items lists each one.
A daily step total sets stepsAreDailyTotal true. A single walk or run with a duration is a workout, not steps added onto a day.
"16-ounce Coke Zero" is recordType drink, drinkKind "soda-zero". Regular Coke is drinkKind "soda".
Weight in pounds uses weightLb. Keep the unit you can see.
If you cannot tell what it is, kind is "unknown", items is [], and question asks the person. Do not invent a record.
Use ONLY these item field names (omit what you cannot see): recordType, name, basis, confidence, date (YYYY-MM-DD), meal (breakfast|lunch|dinner|snack), calories, caloriesLow, caloriesHigh, protein, carbs, fat, portion (text), quantity (number), brand, form, unit, qtyLow, qtyHigh, visibility, questions, drinkKind (soda|soda-zero|water|other), amountMl, workoutType (walk|run|gym|bike|hike|swim|sport|home|yoga|other), minutes, distanceMi, activeCalories, steps, stepsAreDailyTotal, weightLb, weightKg, bodyFatPct, muscleLb, waterPct, boneLb, visceralFat, bmi, waistIn, bedtime, notes.
Workout length is minutes, never duration. Distance in miles is distanceMi. Active calories for a workout are activeCalories, not the food calories field. A step count goes in steps, never count. Body fat percent is bodyFatPct. Muscle mass in pounds is muscleLb. Body water percent is waterPct. Omit any measurement you cannot see. Do not write 0 for a missing measurement.
Do not include image bytes.`

const ITEM_FIELDS = ['recordType', 'name', 'basis', 'confidence', 'date', 'meal', 'calories', 'caloriesLow', 'caloriesHigh', 'protein', 'carbs', 'fat', 'portion', 'quantity', 'brand', 'form', 'unit', 'qtyLow', 'qtyHigh', 'visibility', 'questions', 'drinkKind', 'amountMl', 'workoutType', 'minutes', 'distanceMi', 'activeCalories', 'steps', 'stepsAreDailyTotal', 'weightLb', 'weightKg', 'bodyFatPct', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi', 'waistIn', 'bedtime', 'notes']

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['format', 'kind', 'confidence', 'items'],
  propertyOrdering: ['format', 'kind', 'confidence', 'question', 'items'],
  properties: {
    format: { type: 'STRING' },
    kind: { type: 'STRING', enum: ['food', 'drink', 'label', 'workout', 'steps', 'sleep', 'body', 'multiple', 'unknown'] },
    confidence: { type: 'NUMBER' },
    question: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['recordType', 'name', 'basis', 'confidence', 'quantity', 'unit', 'qtyLow', 'qtyHigh'],
        propertyOrdering: ITEM_FIELDS,
        properties: {
          recordType: { type: 'STRING', enum: ['food', 'drink', 'workout', 'steps', 'sleep', 'weight', 'measurement'] },
          name: { type: 'STRING' },
          basis: { type: 'STRING', enum: ['estimate', 'extracted'] },
          confidence: { type: 'NUMBER' },
          date: { type: 'STRING', description: 'YYYY-MM-DD shown on the screenshot or stated in the note. If the year is missing, use the most recent such date on or before today, allowing up to two days after today. Omit only when no date is visible.' },
          meal: { type: 'STRING', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
          calories: { type: 'NUMBER', description: 'Only when printed on a nutrition label. Omit for a photo of food.' },
          caloriesLow: { type: 'NUMBER' },
          caloriesHigh: { type: 'NUMBER' },
          protein: { type: 'NUMBER', description: 'Grams, only when printed on a label.' },
          carbs: { type: 'NUMBER', description: 'Grams, only when printed on a label.' },
          fat: { type: 'NUMBER', description: 'Grams, only when printed on a label.' },
          portion: { type: 'STRING' },
          quantity: { type: 'NUMBER' },
          brand: { type: 'STRING' },
          form: { type: 'STRING' },
          unit: { type: 'STRING', description: 'cup, tbsp, oz, each, slice, or scoop.' },
          qtyLow: { type: 'NUMBER' },
          qtyHigh: { type: 'NUMBER' },
          visibility: { type: 'STRING', enum: ['visible', 'hidden_possible'] },
          questions: { type: 'STRING', description: 'Short clarification questions separated by semicolons. Omit when nothing material is uncertain.' },
          drinkKind: { type: 'STRING', enum: ['soda', 'soda-zero', 'water', 'other'] },
          amountMl: { type: 'NUMBER' },
          workoutType: { type: 'STRING', enum: ['walk', 'run', 'gym', 'bike', 'hike', 'swim', 'sport', 'home', 'yoga', 'other'] },
          minutes: { type: 'NUMBER' },
          distanceMi: { type: 'NUMBER', description: 'Distance in miles when printed. Omit when it is not shown.' },
          activeCalories: { type: 'NUMBER', description: 'Active calories for this workout. Omit when it is not shown. Never use 0 as a placeholder.' },
          steps: { type: 'NUMBER' },
          stepsAreDailyTotal: { type: 'BOOLEAN' },
          weightLb: { type: 'NUMBER' },
          weightKg: { type: 'NUMBER' },
          bodyFatPct: { type: 'NUMBER' },
          muscleLb: { type: 'NUMBER' },
          waterPct: { type: 'NUMBER' },
          boneLb: { type: 'NUMBER' },
          visceralFat: { type: 'NUMBER' },
          bmi: { type: 'NUMBER' },
          waistIn: { type: 'NUMBER' },
          bedtime: { type: 'STRING' },
          notes: { type: 'STRING' },
        },
      },
    },
  },
}

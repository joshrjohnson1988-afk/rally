import { DEFAULT_GEMINI_MODEL, MAX_OUTPUT_TOKENS, TRANSCRIBE_MODEL } from '../../src/capture/protocol.ts'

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
        temperature: 0,
        // Gemini 3.x rejects thinkingBudget (400); only 2.5 models accept it.
        ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    }),
  })
  if (!response.ok) await failProvider(response, model)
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

const TRANSCRIBE_PROMPT = 'Transcribe this short spoken note about food, a drink, a workout, or a measurement. Return only the words you hear. Do not add calories or commentary.'

/** Audio is not logged and is not part of the returned text. */
export async function transcribeAudio(env: GeminiEnv, audioBase64: string, mime: string): Promise<ProviderOutput> {
  if (!env.GEMINI_API_KEY) throw new ProviderError('The AI provider key is not configured on the worker.', 503)
  const model = TRANSCRIBE_MODEL
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [
        { text: TRANSCRIBE_PROMPT },
        { inlineData: { mimeType: mime, data: audioBase64 } },
      ] }],
      generationConfig: { temperature: 0, maxOutputTokens: 256 },
    }),
  })
  if (!response.ok) await failProvider(response, model)
  const payload = await response.json() as {
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = (payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '').trim()
  if (!text) throw new ProviderError('No speech was heard.', 502)
  return {
    text,
    inputTokens: payload.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
    thoughtTokens: payload.usageMetadata?.thoughtsTokenCount ?? 0,
  }
}

/** A retired or unknown model is a configuration error. The person only hears that nothing was saved. */
export function providerFailure(status: number, body: string): { status: number; message: string; configuration: boolean } {
  const configuration = status === 404 || /no longer available|not found|is not found|unknown model/i.test(body)
  if (status === 429) return { status: 429, message: 'AI is busy, try again in a minute.', configuration: false }
  if (status >= 500) return { status: 503, message: 'AI service unavailable.', configuration }
  return { status: 502, message: 'The model request failed. Nothing was saved.', configuration }
}

async function failProvider(response: Response, model: string): Promise<never> {
  const body = await response.text().catch(() => '')
  const failure = providerFailure(response.status, body)
  if (failure.configuration) console.error('gemini_model_config', model, response.status)
  throw new ProviderError(failure.message, failure.status, response.headers.get('retry-after') ?? undefined)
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
Do not calculate calories, protein, carbs, or fat for a photo. Include brand when you can see it, form ("base" or "topping"), visibility "visible" or "hidden_possible", and questions as one short string separated by semicolons.
For a photo of food, do not choose a household serving and do not fill quantity or unit. Describe the portion you can see: visibleCount (how many separate pieces; 1 for a pile or scoop), sizeClass (crumb, bite, small, medium, large, or heap, compared with a usual piece or scoop of that food), and plateFraction (about how much of the plate that food covers, from 0.05 to 0.9). If the piece count is uncertain, set qtyLow and qtyHigh to that count range. A typed amount such as "two eggs" or "1 cup" goes in quantity and unit. For a record that is not food, set quantity to 1, unit to each, and qtyLow and qtyHigh to 1.
A plate with several foods but one meal is kind "food" and lists each food as its own item. A bowl of Greek yogurt with strawberries and granola is three foods, not one blended name. Do not join visible foods with "with". Use "multiple" only when different record types appear (for example food plus a workout).
A nutrition label's printed calories, protein, carbs, and fat are extracted. Copy those numbers. Do not adjust them.
If several records are visible, kind is "multiple" and items lists each one.
A daily step total sets stepsAreDailyTotal true. A single walk or run with a duration is a workout, not steps added onto a day.
"16-ounce Coke Zero" is recordType drink, drinkKind "soda-zero". Regular Coke is drinkKind "soda".
Weight in pounds uses weightLb. Keep the unit you can see.
If you cannot tell what it is, kind is "unknown", items is [], and question asks the person. Do not invent a record.
Use ONLY these item field names (omit what you cannot see): recordType, name, basis, confidence, date (YYYY-MM-DD), meal (breakfast|lunch|dinner|snack), calories, caloriesLow, caloriesHigh, protein, carbs, fat, portion (text), quantity (number), brand, form, unit, qtyLow, qtyHigh, visibleCount, sizeClass, plateFraction, visibility, questions, drinkKind (soda|soda-zero|water|other), amountMl, workoutType (walk|run|gym|bike|hike|swim|sport|home|yoga|other), minutes, distanceMi, activeCalories, steps, stepsAreDailyTotal, weightLb, weightKg, bodyFatPct, muscleLb, waterPct, boneLb, visceralFat, bmi, waistIn, bedtime, notes.
Workout length is minutes, never duration. Distance in miles is distanceMi. Active calories for a workout are activeCalories, not the food calories field. A step count goes in steps, never count. Body fat percent is bodyFatPct. Muscle mass in pounds is muscleLb. Body water percent is waterPct. Omit any measurement you cannot see. Do not write 0 for a missing measurement.
Do not include image bytes.`

const ITEM_FIELDS = ['recordType', 'name', 'basis', 'confidence', 'date', 'meal', 'calories', 'caloriesLow', 'caloriesHigh', 'protein', 'carbs', 'fat', 'portion', 'quantity', 'brand', 'form', 'unit', 'qtyLow', 'qtyHigh', 'visibleCount', 'sizeClass', 'plateFraction', 'visibility', 'questions', 'drinkKind', 'amountMl', 'workoutType', 'minutes', 'distanceMi', 'activeCalories', 'steps', 'stepsAreDailyTotal', 'weightLb', 'weightKg', 'bodyFatPct', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi', 'waistIn', 'bedtime', 'notes']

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
        required: ['recordType', 'name', 'basis', 'confidence'],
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
          qtyLow: { type: 'NUMBER', description: 'Low end of a piece-count range, when the count is uncertain. Not a cup amount.' },
          qtyHigh: { type: 'NUMBER', description: 'High end of a piece-count range, when the count is uncertain.' },
          visibleCount: { type: 'NUMBER', description: 'How many separate pieces are visible. 1 for a pile or scoop.' },
          sizeClass: { type: 'STRING', enum: ['crumb', 'bite', 'small', 'medium', 'large', 'heap'], description: 'Size of one piece or scoop compared with a usual one of that food.' },
          plateFraction: { type: 'NUMBER', description: 'About how much of the plate this food covers, from 0.05 to 0.9.' },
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

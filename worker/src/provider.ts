import { DEFAULT_GEMINI_MODEL } from '../../src/capture/protocol.ts'

export interface ProviderInput {
  text?: string
  imageBase64?: string
  mime?: string
}

export interface ProviderOutput {
  text: string
  inputTokens: number
  outputTokens: number
}

export interface GeminiEnv {
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
}

/**
 * Thin adapter. Gemini 2.5 Flash is the default. Swap the model with GEMINI_MODEL.
 * A second provider would be another function with this same return shape.
 */
export async function generateCapture(env: GeminiEnv, input: ProviderInput): Promise<ProviderOutput> {
  if (!env.GEMINI_API_KEY) {
    throw new ProviderError('The AI provider key is not configured on the worker.', 503)
  }
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  const parts: Record<string, unknown>[] = [{ text: PROMPT }]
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
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  })
  if (!response.ok) throw new ProviderError('The model request failed. Nothing was saved.', 502)
  const payload = await response.json() as {
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  if (!text) throw new ProviderError('The model returned an empty response. Try again.', 502)
  return {
    text,
    inputTokens: payload.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
  }
}

export class ProviderError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const PROMPT = `You classify one health note or image for a private tracker. Return only JSON.
Shape: {"format":"rally-capture","kind":"...","confidence":0-1,"question":"optional","items":[...]}.
kind is one of: food, drink, label, workout, steps, sleep, body, multiple, unknown.
Each item needs recordType (food, drink, workout, steps, sleep, weight, measurement), name, basis, confidence.
basis is "estimate" for a photo of food or a guessed portion. basis is "extracted" when the number is printed on a label or screenshot.
Photo food always includes caloriesLow and caloriesHigh. Never present a photo guess as exact.
A nutrition label's printed calories are extracted, not estimated.
If several records are visible, kind is "multiple" and items lists each one.
A daily step total sets stepsAreDailyTotal true. A single walk or run with a duration is a workout, not steps added onto a day.
"16-ounce Coke Zero" is recordType drink, drinkKind "soda-zero". Regular Coke is drinkKind "soda".
Weight in pounds uses weightLb. Keep the unit you can see.
If you cannot tell what it is, kind is "unknown", items is [], and question asks the person. Do not invent a record.
Do not include image bytes.`

export const MAX_LABEL_BYTES = 5 * 1024 * 1024;
export const LABEL_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
import type { LabelExtraction, LabelIngredient, ScanError, ScanResponse } from "./scan-label.types";
import { canOpenFarmerReview } from "./scan-label.types";
export type {
  LabelExtraction,
  LabelExtractionStatus,
  LabelIngredient,
  ScanError,
  ScanResponse,
} from "./scan-label.types";
export type ScanEnv = {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
};
export type Fetcher = typeof fetch;

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const prompt = `Transcribe only text visibly printed on this pesticide label. Return JSON only with brand (string|null; a prominent standalone brand/trade mark may be the brand even when the label does not literally say Brand, but only when its label placement/context supports that role; never infer a brand from an active ingredient, manufacturer, crop, or formulation), product_name (string|null; the printed product or trade name; keep it as a separate field and it may equal brand when the same visible trade name serves both roles), manufacturer (string|null; preserve the specific legal entity printed and do not substitute a parent company or local subsidiary), active_ingredients (array of {name:string,confidence:number}), formulation (string|null), strength (string|null), registration_number (string|null; null when absent, unreadable, or uncertain; never derive one), crop_claims (string[]), other_text (string[]), supporting_text (string[] of short verbatim label excerpts supporting extracted values), uncertainties (string[] naming unclear or missing fields and why), confidence (number from 0 to 1), readable (boolean). Never invent or infer missing values. readable means the label text can be transcribed, not that every field is complete. This is transcription only, not an approval or safety decision.`;

export async function handleScanRequest(
  request: Request,
  env: ScanEnv,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const respond = (body: ScanResponse, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  let form: FormData;
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_LABEL_BYTES + 1024)
      return respond({ error: "invalid_image_size", readable: false }, 413);
    form = await request.formData();
  } catch {
    return respond({ error: "invalid_multipart", readable: false }, 400);
  }
  const image = form.get("label");
  if (!(image instanceof File)) return respond({ error: "image_required", readable: false }, 400);
  if (!(LABEL_MIME_TYPES as readonly string[]).includes(image.type))
    return respond({ error: "unsupported_image_type", readable: false }, 415);
  if (!image.size || image.size > MAX_LABEL_BYTES)
    return respond({ error: "invalid_image_size", readable: false }, image.size ? 413 : 400);
  if (!env["GEMINI_API_KEY"] && !env["GROQ_API_KEY"])
    return respond({ error: "scanner_not_configured", readable: false }, 503);

  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const base64 = btoa(binary);
  const calls: Array<() => Promise<unknown>> = [];
  const hasObsoleteGeminiModel = Boolean(
    env["GEMINI_API_KEY"] && env["GEMINI_MODEL"] && env["GEMINI_MODEL"] !== GEMINI_MODEL,
  );
  if (hasObsoleteGeminiModel && !env["GROQ_API_KEY"])
    return respond({ error: "invalid_provider_configuration", readable: false }, 503);
  if (env["GEMINI_API_KEY"] && !hasObsoleteGeminiModel)
    calls.push(() => gemini(env, image.type, base64, fetcher));
  if (env["GROQ_API_KEY"]) calls.push(() => groq(env, image.type, base64, fetcher));
  let error: ScanError = hasObsoleteGeminiModel
    ? "invalid_provider_configuration"
    : "provider_unavailable";
  for (const call of calls) {
    try {
      const extraction = normalize(await call());
      if (!extraction.readable) return respond({ ...extraction, readable: false });
      return respond(extraction);
    } catch (cause) {
      error = isScanError(cause) ? cause.message : "provider_unavailable";
    }
  }
  return respond({ error, readable: false }, error === "invalid_provider_credentials" ? 502 : 503);
}

async function post(fetcher: Fetcher, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    if (response.status === 401 || response.status === 403)
      throw new Error("invalid_provider_credentials");
    if (!response.ok) throw new Error("provider_unavailable");
    return response;
  } catch (cause) {
    if (isScanError(cause)) throw cause;
    if (cause instanceof DOMException && cause.name === "AbortError")
      throw new Error("provider_timeout");
    throw new Error("provider_unavailable");
  } finally {
    clearTimeout(timer);
  }
}

async function gemini(env: ScanEnv, mime: string, data: string, fetcher: Fetcher) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
  const response = await post(fetcher, url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env["GEMINI_API_KEY"]!,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data } }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return parseJson(
    payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "",
  );
}

async function groq(env: ScanEnv, mime: string, data: string, fetcher: Fetcher) {
  const response = await post(fetcher, "https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env["GROQ_API_KEY"]}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env["GROQ_MODEL"] || "qwen/qwen3.8-27b",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mime};base64,${data}` } },
          ],
        },
      ],
    }),
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return parseJson(payload.choices?.[0]?.message?.content ?? "");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("invalid_provider_response");
  }
}

function normalize(value: unknown): LabelExtraction {
  if (!value || typeof value !== "object") throw new Error("invalid_provider_response");
  const raw = value as Record<string, unknown>;
  const ingredients: LabelIngredient[] = Array.isArray(raw["active_ingredients"])
    ? raw["active_ingredients"].flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const ingredient = item as Record<string, unknown>;
        if (typeof ingredient["name"] !== "string" || !ingredient["name"].trim()) return [];
        const confidence = Number(ingredient["confidence"]);
        return [
          {
            name: ingredient["name"].slice(0, 160),
            confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
          },
        ];
      })
    : [];
  const stringOrNull = (v: unknown, max: number) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
  const stringList = (v: unknown, max: number) =>
    Array.isArray(v)
      ? v
          .filter((item): item is string => typeof item === "string")
          .slice(0, max)
          .map((item) => item.trim().slice(0, 240))
          .filter(Boolean)
      : [];
  const confidence = Number(raw["confidence"]);
  const brand = stringOrNull(raw["brand"], 160);
  const productName = stringOrNull(raw["product_name"], 160);
  const supportingText = stringList(raw["supporting_text"], 20);
  const manufacturer = normalizeManufacturer(
    stringOrNull(raw["manufacturer"], 160),
    supportingText,
  );
  const uncertainties = stringList(raw["uncertainties"], 20);
  const normalizedConfidence = Number.isFinite(confidence)
    ? Math.max(0, Math.min(1, confidence))
    : 0;
  const extraction: LabelExtraction = {
    brand,
    product_name: productName,
    manufacturer,
    active_ingredients: ingredients,
    formulation: stringOrNull(raw["formulation"], 80),
    strength: stringOrNull(raw["strength"], 120),
    registration_number: stringOrNull(raw["registration_number"], 100),
    crop_claims: stringList(raw["crop_claims"], 20),
    other_text: stringList(raw["other_text"], 30),
    supporting_text: supportingText,
    uncertainties,
    confidence: normalizedConfidence,
    extraction_status: "incomplete",
    readable: raw["readable"] === true,
  };
  const reviewable = canOpenFarmerReview(extraction);
  extraction.readable = reviewable;
  extraction.extraction_status = !reviewable
    ? "incomplete"
    : normalizedConfidence < 0.75 ||
        uncertainties.length > 0 ||
        ingredients.some((ingredient) => ingredient.confidence < 0.55)
      ? "uncertain"
      : "detected";
  return extraction;
}

function normalizeManufacturer(value: string | null, supportingText: string[]): string | null {
  if (!value) return null;

  // Canonicalize only the Indian legal entity when the same entity is explicitly
  // present in the supporting label text. A parent-company name is left intact.
  const indiaEntity = /\bSumitomo\s+Chemical\s+India\s+(?:Ltd|Limited)\.?(?![A-Za-z])/i;
  if (indiaEntity.test(value) && supportingText.some((line) => indiaEntity.test(line))) {
    return "Sumitomo Chemical India Ltd.";
  }

  return value;
}

function isScanError(error: unknown): error is Error & { message: ScanError } {
  return (
    error instanceof Error &&
    [
      "invalid_provider_credentials",
      "invalid_provider_configuration",
      "provider_timeout",
      "provider_unavailable",
      "invalid_provider_response",
      "unreadable_label",
    ].includes(error.message)
  );
}

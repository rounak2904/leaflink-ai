import type { PaddleOcrLine } from "./paddle-ocr.types";

export type ExtractionStatus = "detected" | "uncertain" | "missing";

export type ExtractedField<T> = {
  value: T | null;
  /** Confidence in the deterministic extraction pattern, not OCR or identity confidence. */
  confidence: number;
  /** Mean OCR line confidence for the evidence that supports this field. */
  ocrConfidence: number | null;
  supportingText: string[];
  status: ExtractionStatus;
};

export type StructuredLabel = {
  productName: ExtractedField<string>;
  activeIngredients: ExtractedField<string[]>;
  strength: ExtractedField<string>;
  formulation: ExtractedField<string>;
  registrationNumber: ExtractedField<string>;
  manufacturer: ExtractedField<string>;
};

const MISSING: ExtractedField<never> = {
  value: null,
  confidence: 0,
  ocrConfidence: null,
  supportingText: [],
  status: "missing",
};

function field<T>(
  value: T | null,
  evidence: PaddleOcrLine[],
  extractionConfidence: number,
): ExtractedField<T> {
  if (value === null || (typeof value === "string" && !value.trim())) {
    return { ...MISSING, value } as ExtractedField<T>;
  }
  const ocrConfidence = evidence.length
    ? evidence.reduce((sum, line) => sum + line.confidence, 0) / evidence.length
    : null;
  const confidence = clamp(extractionConfidence);
  return {
    value,
    confidence,
    ocrConfidence,
    supportingText: evidence.map((line) => line.text),
    status:
      confidence < 0.75 || (ocrConfidence !== null && ocrConfidence < 0.55)
        ? "uncertain"
        : "detected",
  };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function taggedValue(
  lines: PaddleOcrLine[],
  pattern: RegExp,
): { value: string; line: PaddleOcrLine } | undefined {
  for (const line of lines) {
    const match = line.text.match(pattern);
    if (match?.[1]?.trim()) return { value: match[1].trim(), line };
  }
  return undefined;
}

function extractStrengthText(text: string): string | null {
  const match = text.match(
    /\b\d+(?:[.,]\d+)?\s*(?:%|g\s*\/\s*(?:l|kg)|gm\s*\/\s*kg|mg\s*\/\s*l)(?:\s*\+\s*\d+(?:[.,]\d+)?\s*(?:%|g\s*\/\s*(?:l|kg)|gm\s*\/\s*kg|mg\s*\/\s*l))*(?:\s*(?:(?:m|w|v)\s*\/\s*(?:m|w|v)))?(?:\s*\([^)]{1,48}\))?/i,
  );
  return match?.[0]?.trim() ?? null;
}

function formulationFromText(text: string): string | null {
  const names: Array<[RegExp, string]> = [
    [/\bemulsifiable\s+concentrate\b/i, "EC"],
    [/\bsuspension\s+concentrate\b/i, "SC"],
    [/\bwater\s+dispersible\s+granules?\b/i, "WG"],
    [/\bwater\s+soluble\s+powder\b/i, "SP"],
    [/\bgranules?\b/i, "GR"],
    [/\bsoluble\s+liquid\b/i, "SL"],
    [/\bwettable\s+powder\b/i, "WP"],
    [/\b(?:EC|SC|WG|WDG|SP|GR|SL|WP|AS|EW|CS|SE|FS|DP|UL)\b/i, ""],
  ];
  for (const [pattern, canonical] of names) {
    const match = text.match(pattern);
    if (match) return canonical || match[0].toUpperCase();
  }
  return null;
}

function cleanIngredient(value: string): string {
  return value
    .replace(/\b(?:a\.?i\.?|active\s+ingredient)\b.*$/i, "")
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:%|g\s*\/\s*(?:l|kg)|gm\s*\/\s*kg).*$/i, "")
    .replace(/[,:;()]+$/g, "")
    .trim();
}

function ingredientsFromText(text: string): string[] {
  const withoutIntro = text
    .replace(
      /^\s*(?:active\s+ingredients?|active\s+constituents?|chemical\s+composition|composition|contains?)\s*[:-]?\s*/i,
      "",
    )
    .replace(
      /^\s*\d+(?:[.,]\d+)?\s*(?:g\s*\/\s*(?:l|kg)|gm\s*\/\s*kg|%\s*(?:(?:m|w|v)\s*\/\s*(?:m|w|v))?)\s*/i,
      "",
    );
  const entries = withoutIntro.split(/\s*\+\s*|\s+and\s+/i);
  return entries
    .map((entry) => {
      const beforeFormula = entry.split(/[([]|\bper\b|\bformulation\b/i)[0] ?? "";
      const beforeStrength =
        beforeFormula.split(/\s+\d+(?:[.,]\d+)?\s*(?:%|g\s*\/\s*(?:l|kg)|gm\s*\/\s*kg)/i)[0] ?? "";
      return cleanIngredient(beforeStrength);
    })
    .filter((ingredient) => ingredient.length > 1 && /[a-z]/i.test(ingredient));
}

function ingredientEvidence(
  lines: PaddleOcrLine[],
): { value: string[]; lines: PaddleOcrLine[]; confidence: number } | undefined {
  for (const line of lines) {
    const explicit =
      /\b(?:active\s+ingredients?|active\s+constituents?|chemical\s+composition|composition)\s*[:-]?\s*(.+)$/i.exec(
        line.text,
      );
    if (explicit?.[1]) {
      const parsed = ingredientsFromText(explicit[0]);
      if (parsed.length) return { value: parsed, lines: [line], confidence: 0.9 };
    }

    const contains = /\bcontains?\s+(.+)$/i.exec(line.text);
    if (contains?.[1]) {
      const parsed = ingredientsFromText(contains[0]);
      if (parsed.length) return { value: parsed, lines: [line], confidence: 0.84 };
    }

    const heading = /^([A-Z][A-Za-z-]*(?:\s+[A-Z][A-Za-z-]*)?)\s+\d+(?:[.,]\d+)?\s*%\b/.exec(
      line.text.trim(),
    );
    if (heading?.[1] && !/^(?:score|group|fungicide|insecticide|herbicide)$/i.test(heading[1])) {
      return { value: [heading[1].trim()], lines: [line], confidence: 0.7 };
    }
  }
  return undefined;
}

export function extractLabelFields(lines: PaddleOcrLine[]): StructuredLabel {
  const product = taggedValue(lines, /\b(?:brand|trade\s+name|product\s+name)\s*[:#-]?\s*(.+)$/i);
  const title = product
    ? undefined
    : lines.find((line) => {
        const text = line.text.trim();
        return (
          text.length >= 3 &&
          text.length <= 48 &&
          /[a-z]/i.test(text) &&
          /\d|[®™]/.test(text) &&
          !/\b(?:group|fungicide|insecticide|herbicide|for use|professional use|not a real|demo test)\b/i.test(
            text,
          )
        );
      });

  const active = ingredientEvidence(lines);
  const explicitStrength = taggedValue(lines, /\b(?:concentration|strength)\s*[:#-]?\s*(.+)$/i);
  const strengthLine =
    explicitStrength?.line ?? lines.find((line) => extractStrengthText(line.text));
  const strengthValue = explicitStrength
    ? (extractStrengthText(explicitStrength.value) ?? explicitStrength.value)
    : strengthLine
      ? extractStrengthText(strengthLine.text)
      : null;

  const explicitFormulation = taggedValue(lines, /\bformulation(?:\s+type)?\s*[:#-]?\s*(.+)$/i);
  const formulationLine =
    explicitFormulation?.line ?? lines.find((line) => formulationFromText(line.text));
  const formulationValue = explicitFormulation
    ? (formulationFromText(explicitFormulation.value) ?? explicitFormulation.value)
    : formulationLine
      ? formulationFromText(formulationLine.text)
      : null;

  const registration =
    taggedValue(
      lines,
      /\b(?:registration(?:\s*(?:no\.?|number))?|reg\.?\s*(?:no\.?)?|cib\s*\/\s*rc)\s*[:#.,-]?\s*([A-Z0-9][A-Z0-9/-]{2,})/i,
    ) ?? taggedValue(lines, /\bPCS\s*(?:N[o0]\.?\s*)?[,.:#-]*\s*(\d{3,})/i);
  const manufacturer = taggedValue(
    lines,
    /\b(?:manufacturer|manufactured\s+by|registrant|authori[sz]ation\s+holder)\s*[:#-]?\s*(.+)$/i,
  );

  const result: StructuredLabel = {
    productName: product
      ? field(product.value, [product.line], 0.94)
      : title
        ? field(title.text.trim(), [title], 0.58)
        : { ...MISSING, value: null },
    activeIngredients: active
      ? field(active.value, active.lines, active.confidence)
      : { ...MISSING, value: null },
    strength: strengthValue
      ? field(strengthValue, strengthLine ? [strengthLine] : [], explicitStrength ? 0.94 : 0.78)
      : { ...MISSING, value: null },
    formulation: formulationValue
      ? field(
          formulationValue,
          formulationLine ? [formulationLine] : [],
          explicitFormulation ? 0.94 : 0.74,
        )
      : { ...MISSING, value: null },
    registrationNumber: registration
      ? field(registration.value, [registration.line], 0.9)
      : { ...MISSING, value: null },
    manufacturer: manufacturer
      ? field(manufacturer.value.replace(/[.;,]+$/, ""), [manufacturer.line], 0.9)
      : { ...MISSING, value: null },
  };

  // Header-only ingredients are weak evidence when an explicit OCR score is low.
  if (result.activeIngredients.status !== "missing" && active?.confidence === 0.7) {
    result.activeIngredients.status = "uncertain";
  }
  return result;
}

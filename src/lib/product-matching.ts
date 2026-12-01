import type { PesticideRow } from "./pesticide";
import {
  hasVerifiedIdentityEvidence,
  type CatalogueReviewState,
  type CatalogueSourceDocument,
} from "./catalogue-governance";

export type PesticideReference = PesticideRow & {
  id?: number;
  is_demo?: boolean;
  /** Optional identity metadata for future reference sources; absent from current DB schema. */
  product_name?: string | null;
  registration_number?: string | null;
  registration_jurisdiction?: string | null;
  manufacturer?: string | null;
  review_status?: CatalogueReviewState | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  source_documents?: CatalogueSourceDocument[] | null;
};

export type ProductIdentityInput = {
  productName?: string | null;
  activeIngredients: string[];
  strength?: string | null;
  formulation?: string | null;
  registrationNumber?: string | null;
  registrationJurisdiction?: string | null;
  manufacturer?: string | null;
};

export type IdentityMatchStatus = "exact" | "possible" | "conflict" | "unmatched";
export type RegulatoryVerificationStatus = "unknown";

export type ProductMatchCandidate = {
  reference: PesticideReference;
  status: Exclude<IdentityMatchStatus, "unmatched">;
  identityConfidence: number;
  matchedFields: Array<
    | "productName"
    | "registrationNumber"
    | "registrationJurisdiction"
    | "activeIngredients"
    | "strength"
    | "formulation"
    | "manufacturer"
  >;
  conflictingFields: Array<
    | "productName"
    | "registrationNumber"
    | "registrationJurisdiction"
    | "activeIngredients"
    | "strength"
    | "formulation"
    | "manufacturer"
  >;
  sourcePage: number | null;
  isDemo: boolean;
  reviewStatus: CatalogueReviewState | "unreviewed";
};

export type ProductMatchResult = {
  status: IdentityMatchStatus;
  identityConfidence: number;
  regulatoryVerificationStatus: RegulatoryVerificationStatus;
  candidates: ProductMatchCandidate[];
};

/** True only for a complete, non-conflicting text match against a local demo entry. */
export function hasCompleteDemoIdentityMatch(result: ProductMatchResult): boolean {
  if (result.status === "conflict") return false;
  const requiredFields: ProductMatchCandidate["matchedFields"][number][] = [
    "productName",
    "activeIngredients",
    "strength",
    "formulation",
  ];

  return result.candidates.some(
    (candidate) =>
      candidate.isDemo &&
      candidate.conflictingFields.length === 0 &&
      requiredFields.every((field) => candidate.matchedFields.includes(field)),
  );
}

function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[®™]/g, "")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s*([/%+,:;()])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeIngredient(value: string): string {
  return normalizeText(value)
    .replace(/\b(?:a\.?i\.?|active ingredient)\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ingredientParts(value: string): string[] {
  return value
    .split(/\s*\+\s*|\s*,\s*|\s+and\s+/i)
    .map(normalizeIngredient)
    .filter(Boolean)
    .sort();
}

function normalizeFormulation(value: string): string {
  const normalized = normalizeText(value).replace(/[().]/g, " ").replace(/\s+/g, " ").trim();
  const aliases: Array<[RegExp, string]> = [
    [/\b(?:ec|emulsifiable concentrate)\b/i, "ec"],
    [/\b(?:sc|suspension concentrate)\b/i, "sc"],
    [/\b(?:wg|wdg|water dispersible granules?)\b/i, "wg"],
    [/\b(?:wp|wettable powder)\b/i, "wp"],
    [/\b(?:sl|soluble liquid)\b/i, "sl"],
    [/\b(?:gr|granules?)\b/i, "gr"],
  ];
  return aliases.find(([pattern]) => pattern.test(normalized))?.[1] ?? normalized;
}

function normalizeStrength(value: string): string {
  return normalizeText(value)
    .replace(/\bgrams?\s*\/\s*lit(?:er|re)s?\b/g, "g/l")
    .replace(/\bgrams?\s*\/\s*kilograms?\b/g, "g/kg")
    .replace(/\bgm\s*\/\s*kg\b/g, "g/kg")
    .replace(/\s+/g, "")
    .trim();
}

function equalOptional(
  input: string | null | undefined,
  reference: string | null | undefined,
  normalizer: (value: string) => string,
): boolean {
  return Boolean(input?.trim() && reference?.trim() && normalizer(input) === normalizer(reference));
}

function sortedEqual(left: string[], right: string[]): boolean {
  return (
    left.length > 0 &&
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function compareCandidate(
  input: ProductIdentityInput,
  reference: PesticideReference,
): ProductMatchCandidate | null {
  if (reference.review_status === "rejected" || reference.review_status === "retired") {
    return null;
  }
  const inputIngredients = input.activeIngredients.map(normalizeIngredient).filter(Boolean).sort();
  const referenceIngredients = ingredientParts(reference.active_ingredient);
  const ingredientsMatch = sortedEqual(inputIngredients, referenceIngredients);
  const ingredientOverlap = inputIngredients.some((ingredient) =>
    referenceIngredients.includes(ingredient),
  );
  const nameMatch = equalOptional(input.productName, reference.product_name, normalizeText);
  const registrationNumberMatch = equalOptional(
    input.registrationNumber,
    reference.registration_number,
    normalizeText,
  );
  const registrationJurisdictionMatch = equalOptional(
    input.registrationJurisdiction,
    reference.registration_jurisdiction,
    normalizeText,
  );
  const registrationMatch =
    registrationNumberMatch &&
    !(
      input.registrationJurisdiction &&
      reference.registration_jurisdiction &&
      !registrationJurisdictionMatch
    );
  const manufacturerMatch = equalOptional(
    input.manufacturer,
    reference.manufacturer,
    normalizeText,
  );
  const identityAnchor = nameMatch || registrationMatch;

  const matchedFields: ProductMatchCandidate["matchedFields"] = [];
  const conflictingFields: ProductMatchCandidate["conflictingFields"] = [];
  if (nameMatch) matchedFields.push("productName");
  if (registrationNumberMatch) matchedFields.push("registrationNumber");
  else if (nameMatch && input.registrationNumber && reference.registration_number) {
    conflictingFields.push("registrationNumber");
  }
  if (registrationJurisdictionMatch) matchedFields.push("registrationJurisdiction");
  else if (nameMatch && input.registrationJurisdiction && reference.registration_jurisdiction) {
    conflictingFields.push("registrationJurisdiction");
  }
  if (ingredientsMatch) matchedFields.push("activeIngredients");
  else if (inputIngredients.length && ingredientOverlap)
    conflictingFields.push("activeIngredients");
  if (equalOptional(input.strength, reference.strength, normalizeStrength))
    matchedFields.push("strength");
  else if (input.strength && reference.strength) conflictingFields.push("strength");
  if (equalOptional(input.formulation, reference.formulation, normalizeFormulation))
    matchedFields.push("formulation");
  else if (input.formulation && reference.formulation) conflictingFields.push("formulation");
  if (manufacturerMatch) matchedFields.push("manufacturer");
  else if (identityAnchor && input.manufacturer && reference.manufacturer) {
    conflictingFields.push("manufacturer");
  }

  if (!ingredientsMatch) {
    if (!identityAnchor) return null;
    conflictingFields.push("activeIngredients");
  }

  const technicalFields = [
    ["strength", input.strength, reference.strength, normalizeStrength],
    ["formulation", input.formulation, reference.formulation, normalizeFormulation],
  ] as const;
  for (const [name, value, candidateValue, normalizer] of technicalFields) {
    if (
      value &&
      candidateValue &&
      normalizer(value) !== normalizer(candidateValue) &&
      !conflictingFields.includes(name)
    ) {
      conflictingFields.push(name);
    }
  }

  if (!identityAnchor && !ingredientsMatch) return null;
  if (!identityAnchor && (!input.strength || !input.formulation || !ingredientsMatch)) {
    // Ingredient-only hints are too broad to link to a product identity.
    return null;
  }

  const hasTechnicalConflict = conflictingFields.some(
    (name) => name === "activeIngredients" || name === "strength" || name === "formulation",
  );
  if (!identityAnchor && hasTechnicalConflict) return null;
  const hasIdentityConflict = conflictingFields.some(
    (name) =>
      name === "registrationNumber" ||
      name === "registrationJurisdiction" ||
      name === "manufacturer",
  );
  const allTechnicalFieldsMatch =
    ingredientsMatch &&
    equalOptional(input.strength, reference.strength, normalizeStrength) &&
    equalOptional(input.formulation, reference.formulation, normalizeFormulation);
  const identityComplete =
    Boolean(input.productName || input.registrationNumber) &&
    (!input.productName || nameMatch) &&
    (!input.registrationNumber || registrationMatch) &&
    (!input.registrationJurisdiction || registrationJurisdictionMatch);

  const verifiedIdentity = hasVerifiedIdentityEvidence(reference);
  const status: ProductMatchCandidate["status"] =
    hasTechnicalConflict || hasIdentityConflict
      ? "conflict"
      : verifiedIdentity && identityAnchor && identityComplete && allTechnicalFieldsMatch
        ? "exact"
        : "possible";
  const identityConfidence = status === "exact" ? 0.99 : status === "possible" ? 0.68 : 0.55;

  return {
    reference,
    status,
    identityConfidence,
    matchedFields,
    conflictingFields,
    sourcePage: reference.source_page,
    isDemo: reference.is_demo ?? false,
    // The current table has no reviewed/verified flag; never infer it from source_page or is_demo.
    reviewStatus: reference.review_status ?? "unreviewed",
  };
}

/**
 * Identity matching is informational only. It deliberately never returns an approval verdict.
 * Exact identity requires reviewed, non-demo catalogue metadata and source evidence. The current
 * approved_pesticides schema lacks that metadata, so its rows can only produce possible matches.
 */
export function matchPesticideIdentity(
  input: ProductIdentityInput,
  references: PesticideReference[],
): ProductMatchResult {
  const candidates = references
    .map((reference) => compareCandidate(input, reference))
    .filter((candidate): candidate is ProductMatchCandidate => candidate !== null)
    .sort((left, right) => {
      const rank = { exact: 0, conflict: 1, possible: 2 };
      return (
        rank[left.status] - rank[right.status] || right.identityConfidence - left.identityConfidence
      );
    });
  const selected = candidates[0];
  return {
    status: selected?.status ?? "unmatched",
    identityConfidence: selected?.identityConfidence ?? 0,
    regulatoryVerificationStatus: "unknown",
    candidates,
  };
}

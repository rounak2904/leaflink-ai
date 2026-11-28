export type PesticideRow = {
  active_ingredient: string;
  formulation: string;
  strength: string;
  is_combination: boolean;
  waiting_period_days: number | null;
  source_page: number | null;
};

export type Verdict = "APPROVED" | "NOT_APPROVED" | "UNREADABLE";

export const PESTICIDE_CSV_HEADER = [
  "active_ingredient",
  "formulation",
  "strength",
  "is_combination",
  "waiting_period_days",
  "source_page",
] as const;

export function containsParaquat(value: string): boolean {
  return /\bparaquat(?:\s+dichloride)?\b/i.test(value);
}

export function validatePesticideRow(row: PesticideRow, rowNumber: number): string[] {
  const errors: string[] = [];
  if (!row.active_ingredient.trim())
    errors.push(`Row ${rowNumber}: active ingredient is required.`);
  if (containsParaquat(row.active_ingredient)) {
    errors.push(`Row ${rowNumber}: Paraquat Dichloride was withdrawn and cannot be imported.`);
  }
  if (
    row.waiting_period_days !== null &&
    (!Number.isInteger(row.waiting_period_days) || row.waiting_period_days < 0)
  ) {
    errors.push(`Row ${rowNumber}: waiting period must be a non-negative whole number or blank.`);
  }
  if (row.source_page !== null && (!Number.isInteger(row.source_page) || row.source_page <= 0)) {
    errors.push(`Row ${rowNumber}: source page must be a positive whole number or blank.`);
  }
  return errors;
}

/**
 * The candidate list is deliberately incomplete. An absence can never become a
 * negative decision until an operator has verified a complete authoritative dataset.
 */
export function checkPesticide(
  input: Pick<PesticideRow, "active_ingredient" | "formulation" | "strength">,
  candidates: PesticideRow[],
  datasetComplete: boolean,
): { verdict: Verdict; possibleMatch?: PesticideRow; reason: string } {
  const name = normalise(input.active_ingredient);
  const possibleMatch = candidates.find(
    (candidate) => normalise(candidate.active_ingredient) === name,
  );

  if (!input.formulation.trim() || !input.strength.trim()) {
    return possibleMatch
      ? {
          verdict: "UNREADABLE",
          possibleMatch,
          reason: "Formulation and strength are required to identify a product.",
        }
      : {
          verdict: "UNREADABLE",
          reason: "Formulation and strength are required to identify a product.",
        };
  }
  if (!datasetComplete) {
    return possibleMatch
      ? {
          verdict: "UNREADABLE",
          possibleMatch,
          reason: "Possible candidate match found, but this dataset is unverified and incomplete.",
        }
      : {
          verdict: "UNREADABLE",
          reason:
            "The candidate dataset is unverified and incomplete; no approval decision can be made.",
        };
  }
  const exactMatch = candidates.find(
    (candidate) =>
      normalise(candidate.active_ingredient) === name &&
      normalise(candidate.formulation) === normalise(input.formulation) &&
      normalise(candidate.strength) === normalise(input.strength),
  );
  return exactMatch
    ? {
        verdict: "APPROVED",
        possibleMatch: exactMatch,
        reason: "Exact product identity matched the reviewed dataset.",
      }
    : {
        verdict: "NOT_APPROVED",
        reason: "No exact product identity matched the reviewed complete dataset.",
      };
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

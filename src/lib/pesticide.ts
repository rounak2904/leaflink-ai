/** Raw candidate-row shape retained for CSV validation and legacy catalogue reads. */
export type PesticideRow = {
  active_ingredient: string;
  formulation: string;
  strength: string;
  is_combination: boolean;
  waiting_period_days: number | null;
  source_page: number | null;
};

export const PESTICIDE_CSV_HEADER = [
  "active_ingredient",
  "formulation",
  "strength",
  "is_combination",
  "waiting_period_days",
  "source_page",
] as const;

/** Validate source-row shape only; this never verifies identity or regulatory status. */
export function validatePesticideRow(row: PesticideRow, rowNumber: number): string[] {
  const errors: string[] = [];
  if (!row.active_ingredient.trim())
    errors.push(`Row ${rowNumber}: active ingredient is required.`);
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

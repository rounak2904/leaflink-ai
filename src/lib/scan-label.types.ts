export type LabelIngredient = { name: string; confidence: number };
export type LabelExtractionStatus = "detected" | "uncertain" | "incomplete";
export type LabelExtraction = {
  brand: string | null;
  product_name: string | null;
  manufacturer: string | null;
  active_ingredients: LabelIngredient[];
  formulation: string | null;
  strength: string | null;
  registration_number: string | null;
  crop_claims: string[];
  other_text: string[];
  supporting_text: string[];
  uncertainties: string[];
  confidence: number;
  extraction_status: LabelExtractionStatus;
  readable: boolean;
};

export function canOpenFarmerReview(
  extraction: Pick<LabelExtraction, "brand" | "product_name" | "active_ingredients" | "readable">,
): boolean {
  const hasProductIdentity = Boolean(extraction.product_name?.trim() || extraction.brand?.trim());
  const hasIngredientEvidence = extraction.active_ingredients.some((ingredient) =>
    ingredient.name.trim(),
  );
  return extraction.readable && hasProductIdentity && hasIngredientEvidence;
}

export type ScanError =
  | "invalid_multipart"
  | "image_required"
  | "unsupported_image_type"
  | "invalid_image_size"
  | "scanner_not_configured"
  | "invalid_provider_configuration"
  | "invalid_provider_credentials"
  | "provider_timeout"
  | "provider_unavailable"
  | "invalid_provider_response"
  | "unreadable_label";
export type ScanResponse = LabelExtraction | { error: ScanError; readable: false };

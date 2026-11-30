export type LabelIngredient = { name: string; confidence: number };
export type LabelExtraction = {
  brand: string | null;
  manufacturer: string | null;
  active_ingredients: LabelIngredient[];
  formulation: string | null;
  strength: string | null;
  registration_number: string | null;
  crop_claims: string[];
  other_text: string[];
  confidence: number;
  readable: boolean;
};
export type ScanError =
  | "invalid_multipart"
  | "image_required"
  | "unsupported_image_type"
  | "invalid_image_size"
  | "scanner_not_configured"
  | "invalid_provider_credentials"
  | "provider_timeout"
  | "provider_unavailable"
  | "invalid_provider_response"
  | "unreadable_label";
export type ScanResponse = LabelExtraction | { error: ScanError; readable: false };

import type { StructuredLabel } from "./label-extraction";

export type LabelReviewValues = {
  productName: string;
  activeIngredients: string;
  strength: string;
  formulation: string;
  registrationNumber: string;
  manufacturer: string;
};

export type LabelReviewFieldName = keyof LabelReviewValues;

export function createLabelReviewValues(fields: StructuredLabel): LabelReviewValues {
  return {
    productName: fields.productName.value ?? "",
    activeIngredients: fields.activeIngredients.value?.join(" + ") ?? "",
    strength: fields.strength.value ?? "",
    formulation: fields.formulation.value ?? "",
    registrationNumber: fields.registrationNumber.value ?? "",
    manufacturer: fields.manufacturer.value ?? "",
  };
}

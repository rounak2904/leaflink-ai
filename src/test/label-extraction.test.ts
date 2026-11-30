import { describe, expect, it } from "vitest";

import { extractLabelFields } from "@/lib/label-extraction";

// Synthetic OCR lines for deterministic parser tests; they are not regulatory evidence.
describe("deterministic label field extraction", () => {
  it("extracts labelled product, ingredients, strength, formulation, registration, and maker", () => {
    const fields = extractLabelFields([
      { text: "Product name: LeafMix 25 EC", confidence: 0.92 },
      { text: "Active ingredients: Chlorpyrifos 50% + Cypermethrin 5%", confidence: 0.88 },
      { text: "Strength: 50% + 5% w/w", confidence: 0.9 },
      { text: "Formulation: Emulsifiable concentrate (EC)", confidence: 0.91 },
      { text: "Registration No: REG-12345", confidence: 0.85 },
      { text: "Manufactured by: Example Agro Ltd.", confidence: 0.9 },
    ]);

    expect(fields.productName).toMatchObject({ value: "LeafMix 25 EC", status: "detected" });
    expect(fields.activeIngredients).toMatchObject({
      value: ["Chlorpyrifos", "Cypermethrin"],
      status: "detected",
    });
    expect(fields.strength.value).toBe("50% + 5% w/w");
    expect(fields.formulation.value).toBe("EC");
    expect(fields.registrationNumber.value).toBe("REG-12345");
    expect(fields.manufacturer.value).toBe("Example Agro Ltd");
    expect(fields.activeIngredients.supportingText).toEqual([
      "Active ingredients: Chlorpyrifos 50% + Cypermethrin 5%",
    ]);
    expect(fields.activeIngredients.confidence).toBeGreaterThan(0);
    expect(fields.activeIngredients.ocrConfidence).toBe(0.88);
  });

  it("marks low-confidence evidence uncertain and keeps OCR confidence separate", () => {
    const fields = extractLabelFields([
      { text: "Composition: Difenoc0nazole 25% EC", confidence: 0.42 },
    ]);

    expect(fields.activeIngredients.status).toBe("uncertain");
    expect(fields.activeIngredients.confidence).not.toBe(fields.activeIngredients.ocrConfidence);
    expect(fields.activeIngredients.value).toEqual(["Difenoc0nazole"]);
  });

  it("preserves absent fields as missing instead of guessing", () => {
    const fields = extractLabelFields([{ text: "LeafMix 25 EC", confidence: 0.97 }]);

    expect(fields.productName.status).toBe("uncertain");
    expect(fields.activeIngredients).toMatchObject({
      value: null,
      confidence: 0,
      ocrConfidence: null,
      supportingText: [],
      status: "missing",
    });
    expect(fields.registrationNumber.value).toBeNull();
    expect(fields.manufacturer.value).toBeNull();
  });
});

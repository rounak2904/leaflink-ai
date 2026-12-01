import { describe, expect, it } from "vitest";

import type { CatalogueSourceDocument } from "@/lib/catalogue-governance";
import {
  hasCompleteDemoIdentityMatch,
  matchPesticideIdentity,
  type PesticideReference,
} from "@/lib/product-matching";
import { BORNEO_DEMO_REFERENCE } from "@/lib/demo-pesticide-catalogue";

// Clearly synthetic test-only reference data; never use it for a regulatory decision.
const syntheticEvidence: CatalogueSourceDocument = {
  document_title: "Synthetic pesticide label fixture",
  issuing_authority: "Example test issuer",
  original_url: "https://example.invalid/label-fixture.pdf",
  publication_date: "2026-01-01",
  document_version: "Fixture 1",
  relevant_page_or_section: "Page 1",
  retrieved_at: "2026-01-02T00:00:00.000Z",
  document_hash: "synthetic-fixture-hash",
};

const syntheticReference = (overrides: Partial<PesticideReference> = {}): PesticideReference => ({
  id: 701,
  product_name: "LeafMix 25 EC",
  registration_number: "REG-12345",
  registration_jurisdiction: "India",
  manufacturer: "Example Agro Ltd",
  active_ingredient: "Chlorpyrifos + Cypermethrin",
  formulation: "Emulsifiable concentrate",
  strength: "50% + 5% w/w",
  is_combination: true,
  waiting_period_days: null,
  source_page: 12,
  is_demo: false,
  review_status: "verified_identity",
  reviewed_by: "synthetic-reviewer",
  reviewed_at: "2026-01-03T00:00:00.000Z",
  source_documents: [syntheticEvidence],
  ...overrides,
});

const syntheticInput = {
  productName: "leafmix 25 ec",
  registrationNumber: "REG-12345",
  registrationJurisdiction: "India",
  manufacturer: "Example Agro Ltd",
  activeIngredients: ["Cypermethrin", "Chlorpyrifos"],
  strength: "50 % + 5 % W/W",
  formulation: "EC",
};

describe("multi-field pesticide identity matching", () => {
  it("matches identity only when identity anchors and all supplied technical fields agree", () => {
    const result = matchPesticideIdentity(syntheticInput, [syntheticReference()]);

    expect(result.status).toBe("exact");
    expect(result.identityConfidence).toBeGreaterThan(0.9);
    expect(result.regulatoryVerificationStatus).toBe("unknown");
    expect(result.candidates[0]).toMatchObject({
      sourcePage: 12,
      isDemo: false,
      reviewStatus: "verified_identity",
    });
    expect(result).not.toHaveProperty("verdict");
  });

  it("does not match a similar product name when the active ingredients differ", () => {
    const result = matchPesticideIdentity(
      {
        ...syntheticInput,
        productName: "LeafMix 25 EC Plus",
        registrationNumber: null,
        activeIngredients: ["Mancozeb"],
      },
      [syntheticReference()],
    );

    expect(result.status).toBe("unmatched");
    expect(result.candidates).toHaveLength(0);
  });

  it("flags an incorrect strength as a conflict for the same identified product", () => {
    const result = matchPesticideIdentity({ ...syntheticInput, strength: "25% w/w" }, [
      syntheticReference(),
    ]);

    expect(result.status).toBe("conflict");
    expect(result.candidates[0]?.conflictingFields).toContain("strength");
  });

  it("flags a different formulation rather than matching it as the same identity", () => {
    const result = matchPesticideIdentity({ ...syntheticInput, formulation: "SC" }, [
      syntheticReference(),
    ]);

    expect(result.status).toBe("conflict");
    expect(result.candidates[0]?.conflictingFields).toContain("formulation");
  });

  it("handles combination ingredients regardless of their ordering", () => {
    const result = matchPesticideIdentity(syntheticInput, [syntheticReference()]);

    expect(result.status).toBe("exact");
    expect(result.candidates[0]?.matchedFields).toContain("activeIngredients");
  });

  it("returns only a possible technical match when registration metadata is missing", () => {
    const result = matchPesticideIdentity(
      {
        ...syntheticInput,
        productName: null,
        registrationNumber: null,
        manufacturer: null,
      },
      [syntheticReference({ product_name: null, registration_number: null, manufacturer: null })],
    );

    expect(result.status).toBe("possible");
    expect(result.identityConfidence).toBeLessThan(0.8);
    expect(result.regulatoryVerificationStatus).toBe("unknown");
  });

  it("does not call an unreviewed identity exact even when all text matches", () => {
    const result = matchPesticideIdentity(syntheticInput, [
      syntheticReference({ review_status: "pending_review", reviewed_by: null, reviewed_at: null }),
    ]);

    expect(result.status).toBe("possible");
    expect(result.candidates[0]?.reviewStatus).toBe("pending_review");
    expect(result.regulatoryVerificationStatus).toBe("unknown");
  });
  it("keeps a BORNEO candidate with no registration evidence unverified and non-green", () => {
    const result = matchPesticideIdentity(
      {
        productName: "BORNEO",
        activeIngredients: ["Etoxazole"],
        strength: "10%",
        formulation: "SC",
        registrationNumber: null,
        manufacturer: "SUMITOMO CHEMICAL CO., LTD.",
      },
      [
        syntheticReference({
          product_name: "BORNEO",
          registration_number: null,
          manufacturer: "SUMITOMO CHEMICAL CO., LTD.",
          active_ingredient: "Etoxazole",
          formulation: "SC",
          strength: "10%",
          is_combination: false,
          review_status: "candidate",
          reviewed_by: null,
          reviewed_at: null,
        }),
      ],
    );

    expect(result.status).toBe("possible");
    expect(result.candidates[0]?.reviewStatus).toBe("candidate");
    expect(result.regulatoryVerificationStatus).toBe("unknown");
    expect(JSON.stringify(result)).not.toContain("GREEN");
  });

  it("does not call a reviewed identity exact when supporting source documentation is missing", () => {
    const result = matchPesticideIdentity(syntheticInput, [
      syntheticReference({ source_documents: [] }),
    ]);

    expect(result.status).toBe("possible");
  });

  it("keeps demo identities unverified even if review metadata is mistakenly populated", () => {
    const result = matchPesticideIdentity(syntheticInput, [syntheticReference({ is_demo: true })]);

    expect(result.status).toBe("possible");
    expect(result.candidates[0]?.isDemo).toBe(true);
  });

  it("does not match retired or rejected identities", () => {
    for (const review_status of ["retired", "rejected"] as const) {
      const result = matchPesticideIdentity(syntheticInput, [
        syntheticReference({ review_status }),
      ]);
      expect(result.status).toBe("unmatched");
      expect(result.candidates).toHaveLength(0);
    }
  });

  it("marks registration conflicts when the product name anchors the reference", () => {
    const result = matchPesticideIdentity({ ...syntheticInput, registrationNumber: "REG-99999" }, [
      syntheticReference(),
    ]);

    expect(result.status).toBe("conflict");
    expect(result.candidates[0]?.conflictingFields).toContain("registrationNumber");
  });

  it("treats a registration number from a different jurisdiction as conflicting", () => {
    const result = matchPesticideIdentity(
      { ...syntheticInput, registrationJurisdiction: "Nepal" },
      [syntheticReference()],
    );

    expect(result.status).toBe("conflict");
    expect(result.candidates[0]?.conflictingFields).toContain("registrationJurisdiction");
  });

  it("keeps an empty or incomplete reference list unmatched and unverified", () => {
    const result = matchPesticideIdentity(syntheticInput, []);

    expect(result).toEqual({
      status: "unmatched",
      identityConfidence: 0,
      regulatoryVerificationStatus: "unknown",
      candidates: [],
    });
  });

  it("selects the matching formulation when several candidate formulations exist", () => {
    const result = matchPesticideIdentity(syntheticInput, [
      syntheticReference({ formulation: "SC", source_page: 4 }),
      syntheticReference({ formulation: "EC", source_page: 12 }),
    ]);

    expect(result.status).toBe("exact");
    expect(result.candidates[0]?.sourcePage).toBe(12);
  });

  it("distinguishes duplicate brand names by registration identity", () => {
    const result = matchPesticideIdentity(syntheticInput, [
      syntheticReference({ registration_number: "REG-OTHER", source_page: 5 }),
      syntheticReference({ registration_number: "REG-12345", source_page: 12 }),
    ]);

    expect(result.status).toBe("exact");
    expect(result.candidates[0]?.reference.registration_number).toBe("REG-12345");
    expect(result.candidates.some((candidate) => candidate.status === "conflict")).toBe(true);
  });

  it("matches BORNEO demo identity fields while leaving regulatory status CHECK NEEDED", () => {
    const result = matchPesticideIdentity(
      {
        productName: "BORNEO",
        activeIngredients: ["Etoxazole"],
        strength: "10%",
        formulation: "SC",
        registrationNumber: null,
      },
      [BORNEO_DEMO_REFERENCE],
    );

    expect(result.status).toBe("possible");
    expect(result.candidates[0]?.matchedFields).toEqual(
      expect.arrayContaining(["productName", "activeIngredients", "strength", "formulation"]),
    );
    expect(hasCompleteDemoIdentityMatch(result)).toBe(true);
    expect(result.regulatoryVerificationStatus).toBe("unknown");
    expect(result.candidates[0]).toMatchObject({ isDemo: true, reviewStatus: "candidate" });
  });
});

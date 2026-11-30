import { describe, expect, it } from "vitest";

import {
  hasVerifiedIdentityEvidence,
  preserveLegacyPesticideRecord,
  type CatalogueSourceDocument,
} from "@/lib/catalogue-governance";

// Synthetic governance fixtures only; not pesticide data or an official source.
const syntheticSource: CatalogueSourceDocument = {
  document_title: "Synthetic source fixture",
  issuing_authority: "Example test issuer",
  original_url: "https://example.invalid/source.pdf",
  publication_date: null,
  document_version: null,
  relevant_page_or_section: "Page 4",
  retrieved_at: "2026-01-02T00:00:00.000Z",
  document_hash: null,
};

describe("catalogue governance safeguards", () => {
  it("requires a non-demo verified review, reviewer, date and traceable evidence", () => {
    expect(
      hasVerifiedIdentityEvidence({
        is_demo: false,
        review_status: "verified_identity",
        reviewed_by: "synthetic-admin",
        reviewed_at: "2026-01-03T00:00:00.000Z",
        source_documents: [syntheticSource],
      }),
    ).toBe(true);
  });

  it("rejects evidence with missing source identity or retrieval details", () => {
    expect(
      hasVerifiedIdentityEvidence({
        is_demo: false,
        review_status: "verified_identity",
        reviewed_by: "synthetic-admin",
        reviewed_at: "2026-01-03T00:00:00.000Z",
        source_documents: [{ ...syntheticSource, original_url: null }],
      }),
    ).toBe(false);
  });

  it("preserves a demo legacy row losslessly as an unverified candidate", () => {
    const legacyRecord = {
      id: 23,
      active_ingredient: "DEMO ingredient A + DEMO ingredient B — illustrative only",
      formulation: "DEMO combination",
      strength: "DEMO strength",
      is_combination: true,
      waiting_period_days: null,
      source_page: null,
      is_demo: true,
    };

    expect(preserveLegacyPesticideRecord(legacyRecord)).toEqual({
      source_kind: "approved_pesticides_legacy",
      source_locator: "23",
      review_status: "candidate",
      is_demo: true,
      raw_record: {
        active_ingredient: legacyRecord.active_ingredient,
        formulation: legacyRecord.formulation,
        strength: legacyRecord.strength,
        is_combination: true,
        waiting_period_days: null,
        source_page: null,
        is_demo: true,
      },
    });
  });
});

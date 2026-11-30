/** Catalogue metadata expected after the Lovable-managed schema migration. */
export const CATALOGUE_REVIEW_STATES = [
  "candidate",
  "pending_review",
  "verified_identity",
  "rejected",
  "retired",
] as const;

export type CatalogueReviewState = (typeof CATALOGUE_REVIEW_STATES)[number];

export type CatalogueSourceDocument = {
  document_title: string | null;
  issuing_authority: string | null;
  original_url: string | null;
  publication_date: string | null;
  document_version: string | null;
  relevant_page_or_section: string | null;
  retrieved_at: string | null;
  document_hash: string | null;
};

export type CatalogueReviewMetadata = {
  review_status?: CatalogueReviewState | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  source_documents?: CatalogueSourceDocument[] | null;
};

export type LegacyPesticideRecord = {
  id: number;
  active_ingredient: string;
  formulation: string;
  strength: string;
  is_combination: boolean;
  waiting_period_days: number | null;
  source_page: number | null;
  is_demo: boolean;
};

/** Lossless staging shape for a later additive Lovable migration; no identity is inferred. */
export function preserveLegacyPesticideRecord(record: LegacyPesticideRecord) {
  return {
    source_kind: "approved_pesticides_legacy" as const,
    source_locator: String(record.id),
    review_status: "candidate" as const,
    is_demo: record.is_demo,
    raw_record: {
      active_ingredient: record.active_ingredient,
      formulation: record.formulation,
      strength: record.strength,
      is_combination: record.is_combination,
      waiting_period_days: record.waiting_period_days,
      source_page: record.source_page,
      is_demo: record.is_demo,
    },
  };
}

/**
 * Exact identity is allowed only for a non-demo record with a completed review
 * and traceable source. This says nothing about regulatory approval.
 */
export function hasVerifiedIdentityEvidence(
  record: CatalogueReviewMetadata & { is_demo?: boolean | null },
): boolean {
  if (
    record.is_demo !== false ||
    record.review_status !== "verified_identity" ||
    !record.reviewed_by?.trim() ||
    !isValidTimestamp(record.reviewed_at)
  ) {
    return false;
  }

  return (record.source_documents ?? []).some(isTraceableSourceDocument);
}

function isTraceableSourceDocument(document: CatalogueSourceDocument): boolean {
  if (
    !document.document_title?.trim() ||
    !document.issuing_authority?.trim() ||
    !document.relevant_page_or_section?.trim() ||
    !isValidTimestamp(document.retrieved_at)
  ) {
    return false;
  }

  try {
    const url = new URL(document.original_url ?? "");
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidTimestamp(value: string | null | undefined): boolean {
  return Boolean(value && Number.isFinite(Date.parse(value)));
}

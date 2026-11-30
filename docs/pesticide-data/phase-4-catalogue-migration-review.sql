-- REVIEW DRAFT ONLY. NOT APPLIED.
-- This file is documentation, not a Lovable migration. Do not execute until the user
-- explicitly approves the revised plan and the scanner read-path cutover is coordinated.
-- No DROP TABLE, TRUNCATE, DELETE, or call to replace_approved_pesticides is included.

BEGIN;

-- Explicit preflight: do not install, relocate, or silently substitute pgcrypto.
-- Abort unless the expected Supabase extensions.digest(bytea,text) is available.
DO $_phase4_digest_preflight$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_extension e
       JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
       WHERE e.extname = 'pgcrypto' AND n.nspname = 'extensions'
     )
     OR pg_catalog.to_regprocedure('extensions.digest(bytea,text)') IS NULL THEN
    RAISE EXCEPTION 'Phase 4 stopped: pgcrypto extensions.digest(bytea,text) is unavailable in schema extensions';
  END IF;
END
$_phase4_digest_preflight$;

CREATE TYPE public.catalogue_review_state AS ENUM (
  'candidate', 'pending_review', 'verified_identity', 'rejected', 'retired'
);

CREATE TABLE public.catalogue_manufacturers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_name text NOT NULL CHECK (char_length(trim(canonical_name)) BETWEEN 1 AND 200),
  country_code text CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (canonical_name)
);

CREATE TABLE public.catalogue_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_name text NOT NULL CHECK (char_length(trim(brand_name)) BETWEEN 1 AND 200),
  manufacturer_id uuid REFERENCES public.catalogue_manufacturers(id) ON DELETE RESTRICT,
  manufacturer_as_printed text,
  is_demo boolean NOT NULL DEFAULT false,
  review_status public.catalogue_review_state NOT NULL DEFAULT 'candidate',
  review_reason text,
  reviewed_by uuid,
  reviewer_present boolean GENERATED ALWAYS AS (reviewed_by IS NOT NULL) STORED,
  reviewed_at timestamptz,
  published_at timestamptz,
  publication_reason text,
  published_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((published_at IS NULL) = (published_by IS NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);
COMMENT ON COLUMN public.catalogue_products.reviewed_by IS
  'Supabase auth user UUID from auth.uid(); intentionally not an FK so audit identity survives account deletion.';

CREATE TABLE public.catalogue_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  formulation_code text,
  formulation_as_printed text,
  strength_as_printed text,
  review_status public.catalogue_review_state NOT NULL DEFAULT 'candidate',
  review_reason text,
  reviewed_by uuid,
  reviewer_present boolean GENERATED ALWAYS AS (reviewed_by IS NOT NULL) STORED,
  reviewed_at timestamptz,
  published_at timestamptz,
  publication_reason text,
  published_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((published_at IS NULL) = (published_by IS NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);

CREATE TABLE public.catalogue_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_name text NOT NULL CHECK (char_length(trim(canonical_name)) BETWEEN 1 AND 200),
  registry_identifier text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (canonical_name)
);

CREATE TABLE public.catalogue_variant_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.catalogue_variants(id) ON DELETE RESTRICT,
  ingredient_id uuid NOT NULL REFERENCES public.catalogue_ingredients(id) ON DELETE RESTRICT,
  ordinal smallint NOT NULL CHECK (ordinal > 0),
  concentration_value numeric CHECK (concentration_value IS NULL OR concentration_value > 0),
  concentration_unit text,
  concentration_basis text,
  declaration_as_printed text NOT NULL CHECK (char_length(trim(declaration_as_printed)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (variant_id, ordinal),
  UNIQUE (variant_id, ingredient_id)
);

CREATE TABLE public.catalogue_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.catalogue_variants(id) ON DELETE RESTRICT,
  jurisdiction_code text NOT NULL CHECK (char_length(trim(jurisdiction_code)) > 0),
  jurisdiction_name text NOT NULL CHECK (char_length(trim(jurisdiction_name)) > 0),
  registration_number_as_printed text NOT NULL CHECK (char_length(trim(registration_number_as_printed)) > 0),
  registration_number_normalized text,
  review_status public.catalogue_review_state NOT NULL DEFAULT 'candidate',
  review_reason text,
  reviewed_by uuid,
  reviewer_present boolean GENERATED ALWAYS AS (reviewed_by IS NOT NULL) STORED,
  reviewed_at timestamptz,
  published_at timestamptz,
  publication_reason text,
  published_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((published_at IS NULL) = (published_by IS NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);
CREATE UNIQUE INDEX catalogue_registration_jurisdiction_number_uq
  ON public.catalogue_registrations (jurisdiction_code, registration_number_normalized)
  WHERE registration_number_normalized IS NOT NULL;

CREATE TABLE public.catalogue_source_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_title text NOT NULL CHECK (char_length(trim(document_title)) > 0),
  issuing_authority text NOT NULL CHECK (char_length(trim(issuing_authority)) > 0),
  original_url text NOT NULL CHECK (original_url ~ '^https://[^[:space:]]+$'),
  publication_date date,
  document_version text,
  retrieved_at timestamptz NOT NULL,
  document_sha256 text CHECK (document_sha256 IS NULL OR document_sha256 ~ '^[0-9a-fA-F]{64}$'),
  content_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.catalogue_product_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  source_document_id uuid NOT NULL REFERENCES public.catalogue_source_documents(id) ON DELETE RESTRICT,
  relevant_page_or_section text NOT NULL CHECK (char_length(trim(relevant_page_or_section)) > 0),
  evidence_fields text[] NOT NULL CHECK (cardinality(evidence_fields) > 0 AND evidence_fields <@ ARRAY['brand_name','manufacturer','formulation','strength','active_ingredients','registration_number','registration_jurisdiction']),
  excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, source_document_id, relevant_page_or_section)
);

CREATE TABLE public.catalogue_variant_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.catalogue_variants(id) ON DELETE RESTRICT,
  source_document_id uuid NOT NULL REFERENCES public.catalogue_source_documents(id) ON DELETE RESTRICT,
  relevant_page_or_section text NOT NULL CHECK (char_length(trim(relevant_page_or_section)) > 0),
  evidence_fields text[] NOT NULL CHECK (cardinality(evidence_fields) > 0 AND evidence_fields <@ ARRAY['brand_name','manufacturer','formulation','strength','active_ingredients','registration_number','registration_jurisdiction']),
  excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (variant_id, source_document_id, relevant_page_or_section)
);

CREATE TABLE public.catalogue_registration_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES public.catalogue_registrations(id) ON DELETE RESTRICT,
  source_document_id uuid NOT NULL REFERENCES public.catalogue_source_documents(id) ON DELETE RESTRICT,
  relevant_page_or_section text NOT NULL CHECK (char_length(trim(relevant_page_or_section)) > 0),
  evidence_fields text[] NOT NULL CHECK (cardinality(evidence_fields) > 0 AND evidence_fields <@ ARRAY['brand_name','manufacturer','formulation','strength','active_ingredients','registration_number','registration_jurisdiction']),
  excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, source_document_id, relevant_page_or_section)
);

-- Per-ingredient citations make review granular: every linked active ingredient must have
-- at least one cited document/page and an explicit administrator confirmation before its
-- parent variant can be verified.
CREATE TABLE public.catalogue_variant_ingredient_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_ingredient_id uuid NOT NULL REFERENCES public.catalogue_variant_ingredients(id) ON DELETE RESTRICT,
  source_document_id uuid NOT NULL REFERENCES public.catalogue_source_documents(id) ON DELETE RESTRICT,
  relevant_page_or_section text NOT NULL CHECK (char_length(trim(relevant_page_or_section)) > 0),
  source_excerpt text NOT NULL CHECK (char_length(trim(source_excerpt)) > 0),
  reviewer_confirmed boolean NOT NULL DEFAULT false,
  review_reason text,
  reviewed_by uuid,
  reviewer_present boolean GENERATED ALWAYS AS (reviewed_by IS NOT NULL) STORED,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (reviewer_confirmed AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND review_reason IS NOT NULL AND char_length(trim(review_reason)) > 0)
    OR
    (NOT reviewer_confirmed AND reviewed_by IS NULL AND reviewed_at IS NULL
      AND (review_reason IS NULL OR char_length(trim(review_reason)) > 0))
  ),
  UNIQUE (variant_ingredient_id, source_document_id, relevant_page_or_section)
);

-- Generic UUID target by design: one audit table covers multiple target tables without
-- cascading away history. target_table is restricted to this exact allowlist; target_id is
-- intentionally not an FK. Writes are trigger-only and events are immutable to clients.
CREATE TABLE public.catalogue_review_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_table text NOT NULL,
  target_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'REVIEW', 'PUBLISH', 'UNPUBLISH', 'INGREDIENT_CHECK')),
  reason text,
  actor_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous_state text,
  next_state text,
  before_snapshot jsonb,
  after_snapshot jsonb,
  CHECK (target_table IN (
    'catalogue_manufacturers','catalogue_products','catalogue_variants',
    'catalogue_ingredients','catalogue_variant_ingredients','catalogue_registrations',
    'catalogue_source_documents','catalogue_product_sources','catalogue_variant_sources',
    'catalogue_registration_sources','catalogue_variant_ingredient_sources',
    'catalogue_staging_records'
  )),
  CHECK (action NOT IN ('REVIEW','PUBLISH','UNPUBLISH','INGREDIENT_CHECK') OR
         (reason IS NOT NULL AND char_length(trim(reason)) > 0))
);

CREATE TABLE public.catalogue_staging_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_kind text NOT NULL CHECK (source_kind IN ('approved_pesticides_legacy', 'candidate_csv')),
  source_locator text NOT NULL,
  raw_source_text text NOT NULL,
  raw_record jsonb NOT NULL CHECK (jsonb_typeof(raw_record) = 'object'),
  row_sha256 text NOT NULL CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
  source_batch_sha256 text CHECK (source_batch_sha256 IS NULL OR source_batch_sha256 ~ '^[0-9a-fA-F]{64}$'),
  review_status public.catalogue_review_state NOT NULL DEFAULT 'candidate'
    CHECK (review_status = 'candidate'),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_kind, source_locator)
);

CREATE INDEX catalogue_products_review_publish_idx
  ON public.catalogue_products (review_status, published_at);
CREATE INDEX catalogue_variants_product_review_idx
  ON public.catalogue_variants (product_id, review_status, published_at);
CREATE INDEX catalogue_variant_ingredients_variant_idx
  ON public.catalogue_variant_ingredients (variant_id, ordinal);
CREATE INDEX catalogue_variant_ingredient_sources_fk_idx
  ON public.catalogue_variant_ingredient_sources (variant_ingredient_id, source_document_id);
CREATE INDEX catalogue_registrations_variant_review_idx
  ON public.catalogue_registrations (variant_id, review_status, published_at);
CREATE INDEX catalogue_staging_source_idx
  ON public.catalogue_staging_records (source_kind, source_locator);

-- Trusted administrator check: app_metadata is server-managed. Do not read user_metadata.
CREATE OR REPLACE FUNCTION public.is_catalogue_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role' = 'catalogue_admin', false)
$$;
REVOKE ALL ON FUNCTION public.is_catalogue_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_catalogue_admin() TO anon, authenticated;

-- The trigger functions below are SECURITY DEFINER only to write audit rows and inspect
-- linked evidence despite caller RLS. They use no unqualified object names, check the trusted
-- admin claim before lifecycle transitions, and are not executable directly by client roles.
CREATE OR REPLACE FUNCTION public.catalogue_guard_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_product_id uuid;
  v_has_evidence boolean := false;
  v_review_changed boolean := false;
  v_publication_changed boolean := false;
BEGIN
  IF NOT public.is_catalogue_admin() THEN
    RAISE EXCEPTION 'catalogue administrator required' USING ERRCODE = '42501';
  END IF;

  v_id := NEW.id;
  IF TG_TABLE_NAME = 'catalogue_variants' THEN v_product_id := NEW.product_id; END IF;
  IF TG_TABLE_NAME = 'catalogue_registrations' THEN
    SELECT v.product_id INTO v_product_id
    FROM public.catalogue_variants AS v WHERE v.id = NEW.variant_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.review_status <> 'candidate' THEN
      RAISE EXCEPTION 'new catalogue records must start as candidates' USING ERRCODE = '23514';
    END IF;
    IF NEW.published_at IS NOT NULL OR NEW.published_by IS NOT NULL THEN
      RAISE EXCEPTION 'new catalogue records cannot be published on insert' USING ERRCODE = '23514';
    END IF;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.review_reason := NULL;
    NEW.publication_reason := NULL;
  ELSE
    v_review_changed := NEW.review_status IS DISTINCT FROM OLD.review_status;
    v_publication_changed := NEW.published_at IS DISTINCT FROM OLD.published_at
      OR NEW.published_by IS DISTINCT FROM OLD.published_by;
    IF v_review_changed AND v_publication_changed THEN
      RAISE EXCEPTION 'review and publication are separate operations; use separate UPDATE statements'
        USING ERRCODE = '23514';
    END IF;

    IF v_review_changed THEN
      IF NEW.review_reason IS NULL OR char_length(trim(NEW.review_reason)) = 0 THEN
        RAISE EXCEPTION 'a non-empty review reason is required' USING ERRCODE = '23514';
      END IF;
      IF NEW.review_status = 'candidate' THEN
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
      ELSE
        NEW.reviewed_by := auth.uid();
        NEW.reviewed_at := clock_timestamp();
      END IF;
    ELSE
      NEW.reviewed_by := OLD.reviewed_by;
      NEW.reviewed_at := OLD.reviewed_at;
      NEW.review_reason := OLD.review_reason;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.review_status = 'verified_identity'
     AND NEW.review_status = OLD.review_status
     AND (to_jsonb(NEW) - ARRAY['review_status','reviewed_by','reviewed_at','published_at','published_by','updated_at'])
         IS DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['review_status','reviewed_by','reviewed_at','published_at','published_by','updated_at']) THEN
    NEW.review_status := 'pending_review';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.review_reason := 'Identity or linked evidence changed; review reset automatically.';
    NEW.published_at := NULL;
    NEW.published_by := NULL;
    NEW.publication_reason := 'Automatically unpublished because identity or linked evidence changed.';
  END IF;

  IF NEW.review_status = 'verified_identity' THEN
    IF TG_TABLE_NAME = 'catalogue_products' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.catalogue_product_sources AS e
        JOIN public.catalogue_source_documents AS d ON d.id = e.source_document_id
        WHERE e.product_id = v_id AND e.evidence_fields @> ARRAY['brand_name']
          AND char_length(trim(e.relevant_page_or_section)) > 0
          AND char_length(trim(d.document_title)) > 0 AND char_length(trim(d.issuing_authority)) > 0
          AND d.original_url LIKE 'https://%' AND d.retrieved_at IS NOT NULL
          AND (NEW.manufacturer_id IS NULL AND NULLIF(btrim(COALESCE(NEW.manufacturer_as_printed, '')), '') IS NULL
               OR e.evidence_fields @> ARRAY['manufacturer'])
      ) INTO v_has_evidence;
    ELSIF TG_TABLE_NAME = 'catalogue_variants' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.catalogue_products AS p
        WHERE p.id = NEW.product_id AND p.review_status = 'verified_identity'
      ) AND EXISTS (
        SELECT 1 FROM public.catalogue_variant_ingredients AS vi WHERE vi.variant_id = v_id
      ) AND (
        (NULLIF(btrim(COALESCE(NEW.formulation_code, '')), '') IS NULL
          AND NULLIF(btrim(COALESCE(NEW.formulation_as_printed, '')), '') IS NULL)
        OR EXISTS (
          SELECT 1 FROM public.catalogue_variant_sources AS e
          JOIN public.catalogue_source_documents AS d ON d.id = e.source_document_id
          WHERE e.variant_id = v_id AND e.evidence_fields @> ARRAY['formulation']
            AND char_length(trim(e.relevant_page_or_section)) > 0
            AND char_length(trim(d.document_title)) > 0
            AND char_length(trim(d.issuing_authority)) > 0
            AND d.original_url LIKE 'https://%' AND d.retrieved_at IS NOT NULL
        )
      ) AND (
        NULLIF(btrim(COALESCE(NEW.strength_as_printed, '')), '') IS NULL
        OR EXISTS (
          SELECT 1 FROM public.catalogue_variant_sources AS e
          JOIN public.catalogue_source_documents AS d ON d.id = e.source_document_id
          WHERE e.variant_id = v_id AND e.evidence_fields @> ARRAY['strength']
            AND char_length(trim(e.relevant_page_or_section)) > 0
            AND char_length(trim(d.document_title)) > 0
            AND char_length(trim(d.issuing_authority)) > 0
            AND d.original_url LIKE 'https://%' AND d.retrieved_at IS NOT NULL
        )
      ) AND NOT EXISTS (
        SELECT 1 FROM public.catalogue_variant_ingredients AS vi
        WHERE vi.variant_id = v_id AND NOT EXISTS (
          SELECT 1 FROM public.catalogue_variant_ingredient_sources AS ies
          JOIN public.catalogue_source_documents AS d ON d.id = ies.source_document_id
          WHERE ies.variant_ingredient_id = vi.id
            AND ies.reviewer_confirmed
            AND char_length(trim(ies.relevant_page_or_section)) > 0
            AND char_length(trim(ies.source_excerpt)) > 0
            AND char_length(trim(d.document_title)) > 0
            AND char_length(trim(d.issuing_authority)) > 0
            AND d.original_url LIKE 'https://%' AND d.retrieved_at IS NOT NULL
        )
      ) INTO v_has_evidence;
    ELSIF TG_TABLE_NAME = 'catalogue_registrations' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.catalogue_variants AS v
        JOIN public.catalogue_products AS p ON p.id = v.product_id
        WHERE v.id = NEW.variant_id AND v.review_status = 'verified_identity'
          AND p.review_status = 'verified_identity'
      ) AND EXISTS (
        SELECT 1 FROM public.catalogue_registration_sources AS e
        JOIN public.catalogue_source_documents AS d ON d.id = e.source_document_id
        WHERE e.registration_id = v_id
          AND e.evidence_fields @> ARRAY['registration_number','registration_jurisdiction']
          AND char_length(trim(e.relevant_page_or_section)) > 0
          AND char_length(trim(d.document_title)) > 0 AND char_length(trim(d.issuing_authority)) > 0
          AND d.original_url LIKE 'https://%' AND d.retrieved_at IS NOT NULL
      ) INTO v_has_evidence;
    END IF;
    IF NOT v_has_evidence OR (TG_TABLE_NAME = 'catalogue_products' AND NEW.is_demo) THEN
      RAISE EXCEPTION 'verified identity requires complete linked evidence and a non-demo record'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND v_publication_changed THEN
    IF NEW.published_at IS NOT NULL THEN
      IF NEW.publication_reason IS NULL OR char_length(trim(NEW.publication_reason)) = 0 THEN
        RAISE EXCEPTION 'a non-empty publication reason is required' USING ERRCODE = '23514';
      END IF;
      IF NEW.review_status <> 'verified_identity' THEN
        RAISE EXCEPTION 'only a verified identity can be published' USING ERRCODE = '23514';
      END IF;
      IF TG_TABLE_NAME = 'catalogue_variants' AND NOT EXISTS (
        SELECT 1 FROM public.catalogue_products AS p
        WHERE p.id = NEW.product_id AND p.review_status = 'verified_identity'
          AND p.published_at IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'publish the verified parent product first' USING ERRCODE = '23514';
      END IF;
      IF TG_TABLE_NAME = 'catalogue_registrations' AND NOT EXISTS (
        SELECT 1 FROM public.catalogue_variants AS v
        JOIN public.catalogue_products AS p ON p.id = v.product_id
        WHERE v.id = NEW.variant_id AND v.review_status = 'verified_identity'
          AND v.published_at IS NOT NULL AND p.review_status = 'verified_identity'
          AND p.published_at IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'publish the verified parent product and variant first' USING ERRCODE = '23514';
      END IF;
      NEW.published_at := clock_timestamp();
      NEW.published_by := auth.uid();
    ELSE
      IF NEW.publication_reason IS NULL OR char_length(trim(NEW.publication_reason)) = 0 THEN
        RAISE EXCEPTION 'a non-empty unpublication reason is required' USING ERRCODE = '23514';
      END IF;
      NEW.published_by := NULL;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.published_at IS NOT NULL AND NEW.review_status <> 'verified_identity' THEN
    NEW.published_at := NULL;
    NEW.published_by := NULL;
    IF NEW.publication_reason IS NULL OR NEW.publication_reason IS NOT DISTINCT FROM OLD.publication_reason THEN
      NEW.publication_reason := 'Automatically unpublished because identity review status changed.';
    END IF;
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.catalogue_append_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_target uuid;
  v_review_changed boolean := false;
  v_publication_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_after := to_jsonb(NEW);
    v_target := (v_after ->> 'id')::uuid;
    INSERT INTO public.catalogue_review_events (
      target_table, target_id, action, actor_id, next_state, after_snapshot
    ) VALUES (TG_TABLE_NAME, v_target, 'INSERT', auth.uid(), v_after ->> 'review_status', v_after);
  ELSE
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    v_target := (v_after ->> 'id')::uuid;
    v_review_changed := v_before ->> 'review_status' IS DISTINCT FROM v_after ->> 'review_status';
    v_publication_changed := v_before ->> 'published_at' IS DISTINCT FROM v_after ->> 'published_at'
      OR v_before ->> 'published_by' IS DISTINCT FROM v_after ->> 'published_by';

    IF v_review_changed THEN
      INSERT INTO public.catalogue_review_events (
        target_table, target_id, action, actor_id, previous_state, next_state, reason,
        before_snapshot, after_snapshot
      ) VALUES (TG_TABLE_NAME, v_target, 'REVIEW', auth.uid(), v_before ->> 'review_status',
        v_after ->> 'review_status', v_after ->> 'review_reason', v_before, v_after);
    END IF;
    IF v_publication_changed THEN
      INSERT INTO public.catalogue_review_events (
        target_table, target_id, action, actor_id, previous_state, next_state, reason,
        before_snapshot, after_snapshot
      ) VALUES (TG_TABLE_NAME, v_target,
        CASE WHEN v_after ->> 'published_at' IS NULL THEN 'UNPUBLISH' ELSE 'PUBLISH' END,
        auth.uid(), v_before ->> 'published_at', v_after ->> 'published_at',
        v_after ->> 'publication_reason', v_before, v_after);
    END IF;
    IF NOT v_review_changed AND NOT v_publication_changed THEN
      INSERT INTO public.catalogue_review_events (
        target_table, target_id, action, actor_id, previous_state, next_state,
        before_snapshot, after_snapshot
      ) VALUES (TG_TABLE_NAME, v_target, 'UPDATE', auth.uid(),
        v_before ->> 'review_status', v_after ->> 'review_status', v_before, v_after);
    END IF;
    IF v_after ? 'reviewer_confirmed'
       AND v_before ->> 'reviewer_confirmed' IS DISTINCT FROM v_after ->> 'reviewer_confirmed' THEN
      INSERT INTO public.catalogue_review_events (
        target_table, target_id, action, actor_id, previous_state, next_state, reason,
        before_snapshot, after_snapshot
      ) VALUES (TG_TABLE_NAME, v_target, 'INGREDIENT_CHECK', auth.uid(),
        v_before ->> 'reviewer_confirmed', v_after ->> 'reviewer_confirmed',
        v_after ->> 'review_reason', v_before, v_after);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Invalidate every verified child when its parent identity is changed or re-reviewed.
-- Reverification of a parent does not restore a child's status or publication: each child
-- must receive its own evidence review and distinct publish operation again.
CREATE OR REPLACE FUNCTION public.catalogue_cascade_identity_recheck()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changed boolean := false;
BEGIN
  IF NOT public.is_catalogue_admin() THEN
    RAISE EXCEPTION 'catalogue administrator required' USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME = 'catalogue_products' THEN
    v_changed := OLD.review_status IS DISTINCT FROM NEW.review_status
      OR OLD.brand_name IS DISTINCT FROM NEW.brand_name
      OR OLD.manufacturer_id IS DISTINCT FROM NEW.manufacturer_id
      OR OLD.manufacturer_as_printed IS DISTINCT FROM NEW.manufacturer_as_printed
      OR OLD.is_demo IS DISTINCT FROM NEW.is_demo;
    IF v_changed THEN
      UPDATE public.catalogue_variants AS v
      SET review_status = 'pending_review',
          review_reason = 'Parent product identity changed or was re-reviewed; variant review is required again.',
          publication_reason = 'Variant unpublished because its parent product identity changed or was re-reviewed.'
      WHERE v.product_id = NEW.id AND v.review_status = 'verified_identity';

      UPDATE public.catalogue_registrations AS r
      SET review_status = 'pending_review',
          review_reason = 'Parent product identity changed or was re-reviewed; registration review is required again.',
          publication_reason = 'Registration unpublished because its parent product identity changed or was re-reviewed.'
      FROM public.catalogue_variants AS v
      WHERE v.id = r.variant_id AND v.product_id = NEW.id
        AND r.review_status = 'verified_identity';
    END IF;
  ELSIF TG_TABLE_NAME = 'catalogue_variants' THEN
    v_changed := OLD.review_status IS DISTINCT FROM NEW.review_status
      OR OLD.product_id IS DISTINCT FROM NEW.product_id
      OR OLD.formulation_code IS DISTINCT FROM NEW.formulation_code
      OR OLD.formulation_as_printed IS DISTINCT FROM NEW.formulation_as_printed
      OR OLD.strength_as_printed IS DISTINCT FROM NEW.strength_as_printed;
    IF v_changed THEN
      UPDATE public.catalogue_registrations AS r
      SET review_status = 'pending_review',
          review_reason = 'Parent variant identity changed or was re-reviewed; registration review is required again.',
          publication_reason = 'Registration unpublished because its parent variant identity changed or was re-reviewed.'
      WHERE r.variant_id = NEW.id AND r.review_status = 'verified_identity';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- The citation is attached first. A separate administrator confirmation records who checked
-- the specific ingredient against the cited passage. Editing citation text clears that check.
CREATE OR REPLACE FUNCTION public.catalogue_guard_ingredient_source_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_catalogue_admin() THEN
    RAISE EXCEPTION 'catalogue administrator required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.reviewer_confirmed OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_reason IS NOT NULL THEN
      RAISE EXCEPTION 'attach the ingredient citation before a separate reviewer confirmation' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.variant_ingredient_id IS DISTINCT FROM OLD.variant_ingredient_id
       OR NEW.source_document_id IS DISTINCT FROM OLD.source_document_id THEN
      RAISE EXCEPTION 'ingredient citation target and primary key are immutable' USING ERRCODE = '23514';
    END IF;

    IF NEW.relevant_page_or_section IS DISTINCT FROM OLD.relevant_page_or_section
       OR NEW.source_excerpt IS DISTINCT FROM OLD.source_excerpt THEN
      IF OLD.reviewer_confirmed THEN
        NEW.review_reason := 'Citation changed; ingredient evidence must be reviewed again.';
      ELSE
        NEW.review_reason := NULL;
      END IF;
      NEW.reviewer_confirmed := false;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    ELSIF NEW.reviewer_confirmed IS DISTINCT FROM OLD.reviewer_confirmed THEN
      IF NEW.review_reason IS NULL OR char_length(trim(NEW.review_reason)) = 0 THEN
        RAISE EXCEPTION 'a non-empty ingredient citation review reason is required' USING ERRCODE = '23514';
      END IF;
      IF NEW.reviewer_confirmed THEN
        NEW.reviewed_by := auth.uid();
        NEW.reviewed_at := clock_timestamp();
      ELSE
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
      END IF;
    ELSE
      NEW.reviewer_confirmed := OLD.reviewer_confirmed;
      NEW.reviewed_by := OLD.reviewed_by;
      NEW.reviewed_at := OLD.reviewed_at;
      NEW.review_reason := OLD.review_reason;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Evidence, source, manufacturer and ingredient facts cannot be changed underneath a
-- verified/published identity. An administrator must first move every affected identity
-- back to pending_review/unpublished; that transition itself is audited.
CREATE OR REPLACE FUNCTION public.catalogue_target_locked(p_kind text, p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p_kind
    WHEN 'product' THEN EXISTS (
      SELECT 1 FROM public.catalogue_products p WHERE p.id = p_id
        AND (p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variants v WHERE v.product_id = p_id
        AND (v.review_status = 'verified_identity' OR v.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_registrations r
      JOIN public.catalogue_variants v ON v.id = r.variant_id
      WHERE v.product_id = p_id
        AND (r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    )
    WHEN 'variant' THEN EXISTS (
      SELECT 1 FROM public.catalogue_variants v WHERE v.id = p_id
        AND (v.review_status = 'verified_identity' OR v.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_registrations r WHERE r.variant_id = p_id
        AND (r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    )
    WHEN 'registration' THEN EXISTS (
      SELECT 1 FROM public.catalogue_registrations r WHERE r.id = p_id
        AND (r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    )
    WHEN 'manufacturer' THEN EXISTS (
      SELECT 1 FROM public.catalogue_products p WHERE p.manufacturer_id = p_id
        AND (p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variants v
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE p.manufacturer_id = p_id AND (
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_registrations r
      JOIN public.catalogue_variants v ON v.id = r.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE p.manufacturer_id = p_id AND (
        r.review_status = 'verified_identity' OR r.published_at IS NOT NULL OR
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    )
    WHEN 'ingredient' THEN EXISTS (
      SELECT 1 FROM public.catalogue_variant_ingredients vi
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      WHERE vi.ingredient_id = p_id
        AND (v.review_status = 'verified_identity' OR v.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variant_ingredients vi
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      JOIN public.catalogue_registrations r ON r.variant_id = v.id
      WHERE vi.ingredient_id = p_id AND (
        r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    )
    WHEN 'source_document' THEN EXISTS (
      SELECT 1 FROM public.catalogue_product_sources e
      JOIN public.catalogue_products p ON p.id = e.product_id
      WHERE e.source_document_id = p_id
        AND (p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_product_sources e
      JOIN public.catalogue_variants v ON v.product_id = e.product_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE e.source_document_id = p_id AND (
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_product_sources e
      JOIN public.catalogue_variants v ON v.product_id = e.product_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      JOIN public.catalogue_registrations r ON r.variant_id = v.id
      WHERE e.source_document_id = p_id AND (
        r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variant_sources e
      JOIN public.catalogue_variants v ON v.id = e.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE e.source_document_id = p_id AND (
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variant_sources e
      JOIN public.catalogue_variants v ON v.id = e.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      JOIN public.catalogue_registrations r ON r.variant_id = v.id
      WHERE e.source_document_id = p_id AND (
        r.review_status = 'verified_identity' OR r.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_registration_sources e
      JOIN public.catalogue_registrations r ON r.id = e.registration_id
      JOIN public.catalogue_variants v ON v.id = r.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE e.source_document_id = p_id AND (
        r.review_status = 'verified_identity' OR r.published_at IS NOT NULL OR
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    ) OR EXISTS (
      SELECT 1 FROM public.catalogue_variant_ingredient_sources ies
      JOIN public.catalogue_variant_ingredients vi ON vi.id = ies.variant_ingredient_id
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE ies.source_document_id = p_id AND (
        v.review_status = 'verified_identity' OR v.published_at IS NOT NULL OR
        p.review_status = 'verified_identity' OR p.published_at IS NOT NULL)
    )
    ELSE true
  END
$$;

CREATE OR REPLACE FUNCTION public.catalogue_guard_support_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind text;
  v_id uuid;
  v_old_id uuid;
BEGIN
  IF NOT public.is_catalogue_admin() THEN
    RAISE EXCEPTION 'catalogue administrator required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'catalogue primary keys are immutable' USING ERRCODE = '23514';
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'catalogue_manufacturers' THEN v_kind := 'manufacturer'; v_id := NEW.id;
    WHEN 'catalogue_ingredients' THEN v_kind := 'ingredient'; v_id := NEW.id;
    WHEN 'catalogue_source_documents' THEN v_kind := 'source_document'; v_id := NEW.id;
    WHEN 'catalogue_product_sources' THEN v_kind := 'product'; v_id := NEW.product_id;
    WHEN 'catalogue_variant_sources' THEN v_kind := 'variant'; v_id := NEW.variant_id;
    WHEN 'catalogue_registration_sources' THEN v_kind := 'registration'; v_id := NEW.registration_id;
    WHEN 'catalogue_variant_ingredients' THEN v_kind := 'variant'; v_id := NEW.variant_id;
    WHEN 'catalogue_variant_ingredient_sources' THEN
      v_kind := 'variant';
      SELECT vi.variant_id INTO v_id
      FROM public.catalogue_variant_ingredients AS vi WHERE vi.id = NEW.variant_ingredient_id;
    ELSE RAISE EXCEPTION 'unsupported catalogue support table';
  END CASE;
  IF public.catalogue_target_locked(v_kind, v_id) THEN
    RAISE EXCEPTION 'unpublish and return all linked identities to pending_review before changing evidence or identity facts'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    CASE TG_TABLE_NAME
      WHEN 'catalogue_product_sources' THEN v_old_id := OLD.product_id;
      WHEN 'catalogue_variant_sources' THEN v_old_id := OLD.variant_id;
      WHEN 'catalogue_registration_sources' THEN v_old_id := OLD.registration_id;
      WHEN 'catalogue_variant_ingredients' THEN v_old_id := OLD.variant_id;
      WHEN 'catalogue_variant_ingredient_sources' THEN
        SELECT vi.variant_id INTO v_old_id
        FROM public.catalogue_variant_ingredients AS vi WHERE vi.id = OLD.variant_ingredient_id;
      ELSE v_old_id := OLD.id;
    END CASE;
    IF v_old_id IS DISTINCT FROM v_id AND public.catalogue_target_locked(v_kind, v_old_id) THEN
      RAISE EXCEPTION 'unpublish and return the previous linked identity to pending_review before changing evidence or identity facts'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.catalogue_guard_lifecycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_append_audit_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_target_locked(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_guard_support_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_cascade_identity_recheck() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_guard_ingredient_source_review() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalogue_guard_lifecycle() FROM service_role;
REVOKE ALL ON FUNCTION public.catalogue_append_audit_event() FROM service_role;
REVOKE ALL ON FUNCTION public.catalogue_target_locked(text, uuid) FROM service_role;
REVOKE ALL ON FUNCTION public.catalogue_guard_support_change() FROM service_role;
REVOKE ALL ON FUNCTION public.catalogue_cascade_identity_recheck() FROM service_role;
REVOKE ALL ON FUNCTION public.catalogue_guard_ingredient_source_review() FROM service_role;
-- The blanket service_role revokes below are intentional for this client-facing catalogue:
-- the application uses JWT-authenticated, app_metadata-authorized admin actions, not the
-- service key. Future trusted server-side catalogue/regulatory jobs must be added as an
-- explicit narrow RPC with SECURITY DEFINER, SET search_path = '', qualified references,
-- input validation, an audit reason, and EXECUTE granted only to service_role (or a dedicated
-- trusted role). Do not restore broad table DML or expose a service key to the browser.

CREATE TRIGGER catalogue_products_guard BEFORE INSERT OR UPDATE ON public.catalogue_products
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_guard_lifecycle();
CREATE TRIGGER catalogue_variants_guard BEFORE INSERT OR UPDATE ON public.catalogue_variants
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_guard_lifecycle();
CREATE TRIGGER catalogue_registrations_guard BEFORE INSERT OR UPDATE ON public.catalogue_registrations
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_guard_lifecycle();
CREATE TRIGGER catalogue_products_identity_cascade
  AFTER UPDATE OF review_status, brand_name, manufacturer_id, manufacturer_as_printed, is_demo
  ON public.catalogue_products
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_cascade_identity_recheck();
CREATE TRIGGER catalogue_variants_identity_cascade
  AFTER UPDATE OF review_status, product_id, formulation_code, formulation_as_printed, strength_as_printed
  ON public.catalogue_variants
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_cascade_identity_recheck();
CREATE TRIGGER catalogue_variant_ingredient_sources_review_guard
  BEFORE INSERT OR UPDATE ON public.catalogue_variant_ingredient_sources
  FOR EACH ROW EXECUTE FUNCTION public.catalogue_guard_ingredient_source_review();
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'catalogue_manufacturers','catalogue_ingredients','catalogue_source_documents',
    'catalogue_product_sources','catalogue_variant_sources',
    'catalogue_registration_sources','catalogue_variant_ingredients',
    'catalogue_variant_ingredient_sources'
  ] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.catalogue_guard_support_change()', t || '_support_guard', t);
  END LOOP;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'catalogue_manufacturers','catalogue_products','catalogue_variants',
    'catalogue_ingredients','catalogue_variant_ingredients','catalogue_registrations',
    'catalogue_source_documents','catalogue_product_sources','catalogue_variant_sources',
    'catalogue_registration_sources','catalogue_variant_ingredient_sources',
    'catalogue_staging_records'
  ] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.catalogue_append_audit_event()', t || '_audit', t);
  END LOOP;
END $$;

-- Explicit privileges. SELECT on base tables is needed by the security-invoker view;
-- RLS below limits each role to published verified rows. No client delete privileges.
REVOKE ALL ON TABLE
  public.catalogue_manufacturers, public.catalogue_products, public.catalogue_variants,
  public.catalogue_ingredients, public.catalogue_variant_ingredients,
  public.catalogue_registrations, public.catalogue_source_documents,
  public.catalogue_product_sources, public.catalogue_variant_sources,
  public.catalogue_registration_sources, public.catalogue_variant_ingredient_sources,
  public.catalogue_review_events,
  public.catalogue_staging_records
FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TYPE public.catalogue_review_state FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON TYPE public.catalogue_review_state TO anon, authenticated;
REVOKE ALL ON SEQUENCE public.catalogue_review_events_id_seq
  FROM PUBLIC, anon, authenticated, service_role;

-- Column grants let the security-invoker view and RLS predicates read public fields while
-- keeping reviewer UUIDs private even through direct base-table queries.
GRANT SELECT (id, canonical_name)
  ON public.catalogue_manufacturers TO anon, authenticated;
GRANT SELECT (id, brand_name, manufacturer_id, is_demo, review_status, published_at, reviewed_at, reviewer_present)
  ON public.catalogue_products TO anon, authenticated;
GRANT SELECT (id, product_id, formulation_code, formulation_as_printed, strength_as_printed,
              review_status, published_at, reviewed_at, reviewer_present)
  ON public.catalogue_variants TO anon, authenticated;
GRANT SELECT (id, canonical_name)
  ON public.catalogue_ingredients TO anon, authenticated;
GRANT SELECT (id, variant_id, ingredient_id, ordinal, concentration_value, concentration_unit,
              concentration_basis, declaration_as_printed)
  ON public.catalogue_variant_ingredients TO anon, authenticated;
GRANT SELECT (id, variant_id, jurisdiction_code, jurisdiction_name, registration_number_as_printed,
              review_status, published_at)
  ON public.catalogue_registrations TO anon, authenticated;
GRANT SELECT (id, document_title, issuing_authority, original_url, publication_date, document_version,
              retrieved_at, document_sha256)
  ON public.catalogue_source_documents TO anon, authenticated;
GRANT SELECT (id, product_id, source_document_id, relevant_page_or_section, evidence_fields, excerpt)
  ON public.catalogue_product_sources TO anon, authenticated;
GRANT SELECT (id, variant_id, source_document_id, relevant_page_or_section, evidence_fields, excerpt)
  ON public.catalogue_variant_sources TO anon, authenticated;
GRANT SELECT (id, registration_id, source_document_id, relevant_page_or_section, evidence_fields, excerpt)
  ON public.catalogue_registration_sources TO anon, authenticated;
GRANT SELECT (id, variant_ingredient_id, source_document_id, relevant_page_or_section,
              source_excerpt, reviewer_confirmed)
  ON public.catalogue_variant_ingredient_sources TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE
  public.catalogue_manufacturers, public.catalogue_products, public.catalogue_variants,
  public.catalogue_ingredients, public.catalogue_variant_ingredients,
  public.catalogue_registrations, public.catalogue_source_documents,
  public.catalogue_product_sources, public.catalogue_variant_sources,
  public.catalogue_registration_sources, public.catalogue_variant_ingredient_sources
TO authenticated;
GRANT SELECT ON TABLE public.catalogue_review_events TO authenticated;
GRANT SELECT ON TABLE public.catalogue_staging_records TO authenticated;
-- No direct INSERT/UPDATE/DELETE grants on catalogue_review_events.

-- Enable RLS on every catalogue table.
ALTER TABLE public.catalogue_manufacturers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_variant_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_source_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_product_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_variant_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_registration_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_variant_ingredient_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_staging_records ENABLE ROW LEVEL SECURITY;

-- Admin policies provide private candidate access and restrict all writes to trusted claims.
CREATE POLICY catalogue_manufacturers_admin ON public.catalogue_manufacturers
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_products_admin ON public.catalogue_products
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_variants_admin ON public.catalogue_variants
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_ingredients_admin ON public.catalogue_ingredients
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_variant_ingredients_admin ON public.catalogue_variant_ingredients
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_registrations_admin ON public.catalogue_registrations
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_source_documents_admin ON public.catalogue_source_documents
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_product_sources_admin ON public.catalogue_product_sources
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_variant_sources_admin ON public.catalogue_variant_sources
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_registration_sources_admin ON public.catalogue_registration_sources
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_variant_ingredient_sources_admin
  ON public.catalogue_variant_ingredient_sources
  FOR ALL TO authenticated USING (public.is_catalogue_admin()) WITH CHECK (public.is_catalogue_admin());
CREATE POLICY catalogue_review_events_admin_read ON public.catalogue_review_events
  FOR SELECT TO authenticated USING (public.is_catalogue_admin());
CREATE POLICY catalogue_staging_admin_read ON public.catalogue_staging_records
  FOR SELECT TO authenticated USING (public.is_catalogue_admin());

-- Public/farmer SELECT policies: each table is filtered to a published verified chain.
CREATE POLICY catalogue_products_published_read ON public.catalogue_products
  FOR SELECT TO anon, authenticated USING (
    review_status = 'verified_identity' AND published_at IS NOT NULL AND NOT is_demo
  );
CREATE POLICY catalogue_variants_published_read ON public.catalogue_variants
  FOR SELECT TO anon, authenticated USING (
    review_status = 'verified_identity' AND published_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.catalogue_products p WHERE p.id = product_id
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo
    )
  );
CREATE POLICY catalogue_manufacturers_published_read ON public.catalogue_manufacturers
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_products p
      WHERE p.manufacturer_id = public.catalogue_manufacturers.id
      AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_variant_ingredients_published_read ON public.catalogue_variant_ingredients
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_variants v JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE v.id = variant_id AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_ingredients_published_read ON public.catalogue_ingredients
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_variant_ingredients vi
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE vi.ingredient_id = public.catalogue_ingredients.id AND v.review_status = 'verified_identity'
        AND v.published_at IS NOT NULL AND p.review_status = 'verified_identity'
        AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_registrations_published_read ON public.catalogue_registrations
  FOR SELECT TO anon, authenticated USING (
    review_status = 'verified_identity' AND published_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.catalogue_variants v JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE v.id = variant_id AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_product_sources_published_read ON public.catalogue_product_sources
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_products p WHERE p.id = product_id
      AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_variant_sources_published_read ON public.catalogue_variant_sources
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_variants v JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE v.id = variant_id AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_registration_sources_published_read ON public.catalogue_registration_sources
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_registrations r
      JOIN public.catalogue_variants v ON v.id = r.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE r.id = registration_id AND r.review_status = 'verified_identity' AND r.published_at IS NOT NULL
        AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );
CREATE POLICY catalogue_variant_ingredient_sources_published_read
  ON public.catalogue_variant_ingredient_sources
  FOR SELECT TO anon, authenticated USING (
    reviewer_confirmed AND EXISTS (
      SELECT 1 FROM public.catalogue_variant_ingredients vi
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE vi.id = variant_ingredient_id
        AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo
    )
  );
CREATE POLICY catalogue_source_documents_published_read ON public.catalogue_source_documents
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.catalogue_product_sources e JOIN public.catalogue_products p ON p.id = e.product_id
      WHERE e.source_document_id = public.catalogue_source_documents.id AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
    OR EXISTS (SELECT 1 FROM public.catalogue_variant_sources e
      JOIN public.catalogue_variants v ON v.id = e.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE e.source_document_id = public.catalogue_source_documents.id AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
    OR EXISTS (SELECT 1 FROM public.catalogue_registration_sources e
      JOIN public.catalogue_registrations r ON r.id = e.registration_id
      JOIN public.catalogue_variants v ON v.id = r.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE e.source_document_id = public.catalogue_source_documents.id AND r.review_status = 'verified_identity' AND r.published_at IS NOT NULL
        AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
    OR EXISTS (SELECT 1 FROM public.catalogue_variant_ingredient_sources ies
      JOIN public.catalogue_variant_ingredients vi ON vi.id = ies.variant_ingredient_id
      JOIN public.catalogue_variants v ON v.id = vi.variant_id
      JOIN public.catalogue_products p ON p.id = v.product_id
      WHERE ies.source_document_id = public.catalogue_source_documents.id AND ies.reviewer_confirmed
        AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL
        AND p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo)
  );

-- Matcher-compatible, security-invoker view. Each row represents one published verified
-- product/variant/registration combination (registration fields may be NULL). No reviewer UUID
-- is exposed; reviewer_present and review timestamps are non-sensitive metadata.
CREATE VIEW public.catalogue_public_products WITH (security_invoker = true) AS
SELECT
  p.id AS product_id,
  v.id AS variant_id,
  p.brand_name AS product_name,
  COALESCE((SELECT string_agg(i.canonical_name, ' + ' ORDER BY vi.ordinal)
    FROM public.catalogue_variant_ingredients vi
    JOIN public.catalogue_ingredients i ON i.id = vi.ingredient_id
    WHERE vi.variant_id = v.id), '') AS active_ingredient,
  COALESCE(NULLIF(btrim(v.formulation_as_printed), ''),
           NULLIF(btrim(v.formulation_code), ''), '') AS formulation,
  COALESCE(NULLIF(btrim(v.strength_as_printed), ''), '') AS strength,
  (SELECT count(*) > 1 FROM public.catalogue_variant_ingredients vi WHERE vi.variant_id = v.id) AS is_combination,
  NULL::integer AS waiting_period_days,
  NULL::integer AS source_page,
  false AS is_demo,
  v.review_status::text AS review_status,
  v.reviewed_at AS reviewed_at,
  v.reviewer_present,
  p.reviewed_at AS product_reviewed_at,
  p.reviewer_present AS product_reviewer_present,
  m.canonical_name AS manufacturer,
  r.registration_number_as_printed AS registration_number,
  r.jurisdiction_code AS registration_jurisdiction,
  r.jurisdiction_name AS registration_jurisdiction_name,
  COALESCE((
    SELECT jsonb_agg(evidence.document_json)
    FROM (
      SELECT jsonb_build_object(
        'document_title', d.document_title,
        'issuing_authority', d.issuing_authority,
        'original_url', d.original_url,
        'publication_date', d.publication_date,
        'document_version', d.document_version,
        'relevant_page_or_section', e.relevant_page_or_section,
        'retrieved_at', d.retrieved_at,
        'document_hash', d.document_sha256,
        'evidence_fields', e.evidence_fields,
        'excerpt', e.excerpt
      ) AS document_json
      FROM public.catalogue_product_sources e
      JOIN public.catalogue_source_documents d ON d.id = e.source_document_id
      WHERE e.product_id = p.id
      UNION ALL
      SELECT jsonb_build_object(
        'document_title', d.document_title,
        'issuing_authority', d.issuing_authority,
        'original_url', d.original_url,
        'publication_date', d.publication_date,
        'document_version', d.document_version,
        'relevant_page_or_section', e.relevant_page_or_section,
        'retrieved_at', d.retrieved_at,
        'document_hash', d.document_sha256,
        'evidence_fields', e.evidence_fields,
        'excerpt', e.excerpt
      )
      FROM public.catalogue_variant_sources e
      JOIN public.catalogue_source_documents d ON d.id = e.source_document_id
      WHERE e.variant_id = v.id
      UNION ALL
      SELECT jsonb_build_object(
        'document_title', d.document_title,
        'issuing_authority', d.issuing_authority,
        'original_url', d.original_url,
        'publication_date', d.publication_date,
        'document_version', d.document_version,
        'relevant_page_or_section', ies.relevant_page_or_section,
        'retrieved_at', d.retrieved_at,
        'document_hash', d.document_sha256,
        'evidence_fields', ARRAY['active_ingredients'],
        'excerpt', ies.source_excerpt
      )
      FROM public.catalogue_variant_ingredient_sources ies
      JOIN public.catalogue_variant_ingredients vi ON vi.id = ies.variant_ingredient_id
      JOIN public.catalogue_source_documents d ON d.id = ies.source_document_id
      WHERE vi.variant_id = v.id AND ies.reviewer_confirmed
      UNION ALL
      SELECT jsonb_build_object(
        'document_title', d.document_title,
        'issuing_authority', d.issuing_authority,
        'original_url', d.original_url,
        'publication_date', d.publication_date,
        'document_version', d.document_version,
        'relevant_page_or_section', e.relevant_page_or_section,
        'retrieved_at', d.retrieved_at,
        'document_hash', d.document_sha256,
        'evidence_fields', e.evidence_fields,
        'excerpt', e.excerpt
      )
      FROM public.catalogue_registration_sources e
      JOIN public.catalogue_source_documents d ON d.id = e.source_document_id
      WHERE e.registration_id = r.id
    ) AS evidence
  ), '[]'::jsonb) AS source_documents
FROM public.catalogue_products p
JOIN public.catalogue_variants v ON v.product_id = p.id
LEFT JOIN public.catalogue_manufacturers m ON m.id = p.manufacturer_id
LEFT JOIN public.catalogue_registrations r ON r.variant_id = v.id
  AND r.review_status = 'verified_identity' AND r.published_at IS NOT NULL
WHERE p.review_status = 'verified_identity' AND p.published_at IS NOT NULL AND NOT p.is_demo
  AND v.review_status = 'verified_identity' AND v.published_at IS NOT NULL;
REVOKE ALL ON public.catalogue_public_products FROM PUBLIC, service_role;
GRANT SELECT ON public.catalogue_public_products TO anon, authenticated;

-- Stage every existing legacy row without updating/deleting its source. Hash canonical JSON text.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.approved_pesticides) <> 5
     OR (SELECT count(*) FROM public.approved_pesticides WHERE is_demo) <> 5 THEN
    RAISE EXCEPTION 'legacy staging preflight expected exactly five existing demo rows; no rows were changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.approved_pesticides p
    JOIN public.catalogue_staging_records s
      ON s.source_kind = 'approved_pesticides_legacy' AND s.source_locator = p.id::text
    WHERE s.raw_source_text IS DISTINCT FROM to_jsonb(p)::text
       OR s.raw_record IS DISTINCT FROM to_jsonb(p)
       OR s.row_sha256 IS DISTINCT FROM encode(extensions.digest(convert_to(to_jsonb(p)::text, 'UTF8'), 'sha256'), 'hex')
       OR s.is_demo IS DISTINCT FROM p.is_demo
       OR s.review_status <> 'candidate'
  ) THEN
    RAISE EXCEPTION 'legacy catalogue staging conflict; no rows were changed';
  END IF;
  INSERT INTO public.catalogue_staging_records (
    source_kind, source_locator, raw_source_text, raw_record, row_sha256,
    review_status, is_demo
  )
  SELECT 'approved_pesticides_legacy', p.id::text, to_jsonb(p)::text, to_jsonb(p),
    encode(extensions.digest(convert_to(to_jsonb(p)::text, 'UTF8'), 'sha256'), 'hex'),
    'candidate', p.is_demo
  FROM public.approved_pesticides p
  ON CONFLICT (source_kind, source_locator) DO NOTHING;
  IF (SELECT count(*) FROM public.catalogue_staging_records
      WHERE source_kind = 'approved_pesticides_legacy') <>
     (SELECT count(*) FROM public.approved_pesticides)
     OR (SELECT count(*) FROM public.catalogue_staging_records
         WHERE source_kind = 'approved_pesticides_legacy' AND is_demo) <> 5 THEN
    RAISE EXCEPTION 'legacy catalogue staging count mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.approved_pesticides p
    LEFT JOIN public.catalogue_staging_records s
      ON s.source_kind = 'approved_pesticides_legacy' AND s.source_locator = p.id::text
    WHERE s.id IS NULL OR s.raw_record IS DISTINCT FROM to_jsonb(p)
      OR s.raw_source_text IS DISTINCT FROM to_jsonb(p)::text
      OR s.is_demo IS DISTINCT FROM p.is_demo
      OR s.review_status <> 'candidate'
  ) THEN
    RAISE EXCEPTION 'legacy catalogue staging snapshot mismatch';
  END IF;
END $$;

-- CSV staging is a separate Lovable import payload generated from the checked-in file using a
-- real CSV parser. Each row stores the exact original source line, parsed raw_record, SHA-256 of
-- that line, common SHA-256 of the complete CSV, source_locator = original CSV line number,
-- locator = filename plus original line, review_status = candidate, is_demo = false.
-- Before INSERT, compare hashes for existing
-- (source_kind,source_locator); raise an exception if any differs; identical hashes are no-ops.
-- Do not create catalogue_products or source_documents from these rows in this migration.

COMMIT;

-- Coordinated scanner cutover (separate Lovable transaction, only after the app's verified-view
-- reader and CHECK NEEDED empty/error fallback are ready):
-- BEGIN;
-- DROP POLICY IF EXISTS "Public can view list entries" ON public.approved_pesticides;
-- DROP POLICY IF EXISTS "Deny public legacy pesticide reads" ON public.approved_pesticides;
-- CREATE POLICY "Deny public legacy pesticide reads" ON public.approved_pesticides
--   AS RESTRICTIVE FOR SELECT TO anon, authenticated USING (false);
-- COMMIT;
-- Keep the existing SELECT grant so legacy scanner queries return an empty result (CHECK NEEDED)
-- rather than exposing old candidates; the migrated app reads catalogue_public_products.

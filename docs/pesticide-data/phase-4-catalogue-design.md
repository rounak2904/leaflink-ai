# LeafLink Phase 4 — Product Catalogue and Governance Design

**Status: review-only.** The companion SQL files are proposals for Lovable review. Nothing in this document has been applied to a database, executed, deployed, or placed in a migration directory. No live database was accessed for this revision.

## Scope and repository facts

- The legacy `public.approved_pesticides` table contains five demo rows, all marked `is_demo = true`. Its current public read policy is permissive, and the legacy `replace_approved_pesticides` function deletes existing rows. The proposal never calls that function and never deletes or truncates legacy data.
- `docs/pesticide-data/ppc-v19-april-2026-candidate.csv` contains a header and 62 candidate data rows. Its rows do not establish product identity or regulatory approval.
- The checked-out scanner currently reads `approved_pesticides`. Restricting that table before the scanner reads the new view would break its reference lookup. The scanner read-path migration and its empty/error `CHECK NEEDED` behavior are a mandatory cutover prerequisite.
- Lovable owns database migrations and generated database types under `AGENTS.md`. The SQL here remains in `docs/pesticide-data/`; it is not a migration.

## Proposed tables and relationships

The exact draft DDL is in [`phase-4-catalogue-migration-review.sql`](./phase-4-catalogue-migration-review.sql). It creates the following additive objects:

1. `catalogue_manufacturers`: canonical manufacturer names and optional sourced country codes.
2. `catalogue_products`: product/brand identity, optional manufacturer relationship, demo marker, review state/reason/reviewer/time, and publication state/reason/publisher/time.
3. `catalogue_variants`: product FK and formulation/strength fields; each product may have several variants.
4. `catalogue_ingredients`: normalized ingredient dictionary.
5. `catalogue_variant_ingredients`: many-to-many variant/ingredient relation with declaration order, optional concentration value/unit/basis and a required non-empty exact label declaration. Ingredient combinations are separate linked ingredients.
6. `catalogue_registrations`: variant FK, jurisdiction code/name, registration number as printed and optional normalized number. A registration is optional; no blank or invented number is accepted when a registration row is entered.
7. `catalogue_source_documents`: title, issuer, HTTPS source URL, publication date/version, retrieval time, optional document SHA-256 and content type.
8. `catalogue_product_sources`, `catalogue_variant_sources`, `catalogue_registration_sources`: typed evidence links with source-document FKs, non-empty page/section, supported evidence-field tags and optional excerpt.
9. `catalogue_variant_ingredient_sources`: per-ingredient citations linked to a specific variant/ingredient relation and source document, with page, excerpt, reviewer confirmation, reviewer, time, and reason. Each linked active ingredient must have a confirmed citation before its variant can be verified.
10. `catalogue_review_events`: append-only audit events.
11. `catalogue_staging_records`: lossless legacy/CSV intake snapshots. All staged items are constrained to `candidate` and are not exposed publicly.

The schema has separate product → variant → ingredients/registrations relationships and typed evidence-link tables. Registration jurisdiction and normalized registration number are unique together only when a normalized number exists.

## Verification evidence and workflow

Identity review is separate from regulatory approval and from public publication. The review states are `candidate`, `pending_review`, `verified_identity`, `rejected`, and `retired`. A verified identity is not a pesticide-use approval and never changes the scanner's conservative `CHECK NEEDED` outcome by itself.

The draft lifecycle trigger requires a non-empty reason for each review transition. It checks source evidence at the relevant level:

- Product identity requires a linked source documenting the brand name. If a manufacturer is supplied, that source must also support the manufacturer field.
- Variant identity requires at least one linked ingredient and, for **each** linked ingredient, at least one `catalogue_variant_ingredient_sources` row whose cited document has a non-empty title/issuer, HTTPS URL, retrieval date, non-empty page/section and excerpt. The citation row cannot count until an authorised administrator separately confirms it with a reason; the database records that reviewer and time. The review screen must show each normalized ingredient, its required label declaration, cited excerpt, document and page, and require an explicit check for every ingredient before it submits the confirmation. A single generic active-ingredient evidence tag cannot stand in for per-ingredient review. The database enforces citation presence and a reviewer attestation; a human must inspect the cited source and decide that it supports the listed ingredient.
- If either formulation field (`formulation_code` or `formulation_as_printed`) has a non-null, non-empty, non-whitespace value, a cited variant source must include formulation evidence. Nulls, empty strings and whitespace-only strings count as missing. Strength uses the same trimmed-value check.
- A registration row, if present, must have evidence for both registration number and jurisdiction. A missing registration is not an automatic failure for product/variant identity when authoritative evidence is unavailable; the database does not require creating a registration row or inventing its number.
- Evidence must include a non-empty page/section and a source document with non-empty title and issuing authority, HTTPS URL, and retrieval date. Document hash is recorded when available, never invented.

Changes to identity/evidence after verification reset the affected entry to `pending_review` and unpublish it. The product cascade invalidates all verified variants and registrations whenever product identity or product review state changes. The variant cascade invalidates all verified registrations whenever variant identity or review state changes. Cascades use their own non-empty reasons, and lifecycle/audit triggers record separate `REVIEW` and `UNPUBLISH` events for each affected child. Reverification of a parent never restores child review or publication state; each descendant must be reviewed and published again on its own. Identity-support edits (such as changing linked ingredients or evidence) are blocked while that identity or its verified descendants remain verified/published. The administrator first returns the parent identity to pending review; that transition runs the cascade; then the admin can change evidence, re-confirm each ingredient citation and review/publish descendants separately. Citation edits revoke that ingredient citation's reviewer confirmation and require a fresh explicit check. Conflicts or incomplete provenance remain unpublished and cannot become an exact verified identity.

Verification and publication are two distinct operations. An UPDATE that changes review state and publication state together is rejected. First, a reviewer updates the review state with a reason; a later independent UPDATE publishes the verified row with a separate publication reason. Audit triggers write a `REVIEW` event and `PUBLISH` event separately. Automatic unpublication is also a separate `UNPUBLISH` audit event. Per-ingredient confirmation changes are recorded as `INGREDIENT_CHECK` events. Each review/publish/unpublish/ingredient-check event requires a trimmed, non-empty reason.

## Audit target design

The SQL and this design use one generic audit target model, not typed FK columns: `target_table` plus `target_id`. The UUID target intentionally has no FK because one event table audits multiple table types and must not lose history when a catalogue row is retired. `target_table` has an exact database CHECK allowlist containing only the twelve named catalogue tables; it does not use a prefix wildcard. Triggers are the only writers. The event stores action, actor UUID, time, previous/next state, reason, and before/after snapshots. Client roles cannot insert, update, or delete events.

## Privileges, RLS, and trusted administration

The SQL explicitly revokes table privileges from `PUBLIC`, `anon`, `authenticated`, and `service_role` before granting only the required operations. `anon` and ordinary authenticated farmers receive `SELECT` only on the verified public view and column-level `SELECT` on safe base-table fields required by its security-invoker queries and RLS predicates. Reviewer UUID columns are never granted to client roles; generated `reviewer_present` flags provide the non-sensitive signal. Underlying RLS policies expose only rows in a non-demo, verified and published parent chain; they also limit source evidence to links attached to that chain. Farmers have no catalogue write privilege. Authenticated administrators receive the narrowly scoped INSERT/UPDATE privileges needed for reviewed catalogue tables; RLS checks the trusted admin claim. Audit/staging rows are not publicly readable.

`catalogue_public_products` is declared `WITH (security_invoker = true)` and returns one matcher-compatible row per published verified product/variant/registration combination. It exposes `product_name`, joined `active_ingredient`, `formulation`, `strength`, derived `is_combination`, `registration_number`, `registration_jurisdiction`, `manufacturer`, `is_demo`, `review_status`, `reviewed_at`, `reviewer_present`, and `source_documents` using the Phase 3 matcher's document field names (`document_title`, `issuing_authority`, `original_url`, `publication_date`, `document_version`, `relevant_page_or_section`, `retrieved_at`, `document_hash`). It also includes per-ingredient cited excerpts in that provenance array. The view does not expose `reviewed_by` or any reviewer UUID. Fields absent from this identity catalogue, such as waiting period and legacy numeric source page, are returned as `NULL`; they are not inferred.

**Required application-contract adjustment before scanner cutover:** the current Phase 3 helper `hasVerifiedIdentityEvidence` requires `reviewed_by`. The view intentionally does not return that private UUID. Update the client contract to accept `reviewer_present` plus `reviewed_at`, and treat membership in this verified-only view with `review_status = 'verified_identity'`, `is_demo = false`, a present reviewer flag, valid timestamp and traceable `source_documents` as the identity-review evidence. Do not synthesize a reviewer ID. The regulatory result remains independent and `CHECK NEEDED` unless its separate rules engine supports a result. This is a documented prerequisite only; application files are not changed by these review-document edits. Underlying view table grants and RLS remain in force for the calling user.

The admin predicate reads only `auth.jwt()->'app_metadata'` and never `user_metadata`. Lovable/Supabase must assign `app_metadata.role = 'catalogue_admin'` through a trusted server-side admin process; a farmer-facing client cannot self-assign it. All `SECURITY DEFINER` functions use `SET search_path = ''`, schema-qualified references, and restricted direct execution. Trigger functions are not callable as general client RPCs.

The blanket `service_role` table/function revocation in this draft is intentional: the present client-facing catalogue workflow uses trusted app-metadata claims and does not need the service key. For future trusted server-side catalogue ingestion or regulatory update work, add a separate narrowly scoped RPC (or dedicated trusted role) with an empty search path, qualified names, strict input validation, required audit reason, and execution granted only to the trusted server role. Do not grant broad table DML back to service_role by default, and never put its key in browser code. Regulatory updates remain a separate governed workflow and require human review before publication.

## Hash-checked, repeatable staging and preservation

Legacy staging snapshots each existing row as JSON and canonical JSON text, with a database-computed SHA-256. It preserves the source table untouched, checks for conflicts before inserting, then compares counts, snapshots and demo flags. The draft deliberately stops unless the legacy source has exactly five rows and all five are demo rows; an unexpected live state must be reviewed rather than silently accepted.

The separate [`phase-4-candidate-staging-payload.sql`](./phase-4-candidate-staging-payload.sql) is generated from the checked-in CSV. It embeds a lossless base64 snapshot of the original file bytes and independently computes/checks the file SHA-256 (`a976ac6626ea370536315b5fe1111af6abd55d2b9c506b7f5320a33c56b0ea87`). Before insertion, PostgreSQL recomputes SHA-256 from each incoming raw CSV line and compares it with that row's existing hash; it also checks each row's source-file hash and count (62). Existing row hashes are preserved. Identical re-imports are no-ops; a locator with different text, parsed JSON, row hash or batch hash aborts rather than overwriting. The staging rows remain `candidate`, `is_demo = false`, and are never copied automatically into products, evidence documents, verified identities or regulatory outcomes.

No source document is fabricated for either legacy or CSV staging. The five legacy values and all 62 candidate records remain unchanged in their source snapshots; neither is published or verified.

## Scanner provenance and legacy read cutover

The verified view exposes linked provenance required by the scanner, with RLS restricted to published verified catalogue chains. However, the checked-out scanner still selects from `approved_pesticides`. Therefore:

1. First update the scanner and Phase 3 matcher contract to read `catalogue_public_products`, map its matcher-compatible fields and `source_documents`, use `reviewer_present` instead of a public reviewer UUID, and preserve `CHECK NEEDED` on no match, empty result, unavailable view or query error.
2. Test public passport/scanner read behavior and the conservative fallback against the new view.
3. Only then, in a separate Lovable-reviewed transaction, remove the old permissive legacy SELECT policy and add a restrictive deny policy for `anon` and `authenticated`. Keep legacy rows and their table intact. Do not revoke the SELECT grant before this app cutover; the legacy request should fail closed as an empty reference result where feasible.
4. Verify anonymous/farmer reads, trusted administrator review/publication, audit reasons, and unchanged farmer/plot/spray/lot/passport behavior.

The legacy policy cutover is not part of the catalogue schema transaction and must not run before scanner migration.

## Lovable execution order (after separate explicit approval)

1. Through Lovable, preflight the exact current schema, dependencies, policies, legacy count/demo flags, and `pgcrypto` installation. The SQL has a hard preflight requiring `pgcrypto` and `extensions.digest(bytea,text)` in schema `extensions`; it does not create or relocate the extension. Stop if unavailable.
2. Review and apply the additive schema plus repeatable five-row legacy staging transaction through Lovable. It does not alter farmer, plot, spray, lot or passport rows.
3. Apply the separate 62-row candidate payload through Lovable; confirm the source hash and row hashes and that every row remains candidate.
4. Configure at least one trusted catalogue administrator through a server-side Lovable/Supabase admin process; do not allow self-service role assignment.
5. Migrate and test the scanner read path and linked evidence display before any legacy policy change.
6. Apply the legacy public-read restriction only in the separately reviewed cutover transaction. Test anon, farmer and admin access plus the existing farmer/passport flows. Report database counts and permissions only after actual checks.

## Non-destructive operations

The review SQL contains additive `CREATE TYPE/TABLE/INDEX/VIEW/FUNCTION/TRIGGER/POLICY`, grants/revokes, and inserts to the new staging table. It has no `DROP TABLE`, `TRUNCATE`, `DELETE`, update to an existing farmer/farm/spray/lot/passport row, and no call to `replace_approved_pesticides`. The commented legacy policy cutover changes only access policy and does not delete legacy records. No migration or database command was executed for this revision.

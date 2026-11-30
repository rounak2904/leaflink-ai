import { extractLabelFields } from "@/lib/label-extraction";
import type { LabelReviewFieldName, LabelReviewValues } from "@/lib/label-review";
import { matchPesticideIdentity, type PesticideReference } from "@/lib/product-matching";
import type { PaddleOcrLine } from "@/lib/paddle-ocr.types";

type Language = "bn" | "en";
type LookupState = "idle" | "loading" | "loaded" | "failed";

const fieldNames: LabelReviewFieldName[] = [
  "productName",
  "activeIngredients",
  "strength",
  "formulation",
  "registrationNumber",
  "manufacturer",
];

export function StructuredLabelReview({
  lines,
  references,
  lookupState,
  language,
  values,
  editedFields = [],
  onFieldChange = () => {},
}: {
  lines: PaddleOcrLine[];
  references: PesticideReference[];
  lookupState: LookupState;
  language: Language;
  values: LabelReviewValues;
  editedFields?: LabelReviewFieldName[];
  onFieldChange?: ((name: LabelReviewFieldName, value: string) => void) | undefined;
}) {
  const bengali = language === "bn";
  const extracted = extractLabelFields(lines);
  const match = matchPesticideIdentity(
    {
      productName: values.productName,
      activeIngredients: values.activeIngredients
        .split(/\s*\+\s*|\s*,\s*|\s+and\s+/i)
        .map((ingredient) => ingredient.trim())
        .filter(Boolean),
      strength: values.strength,
      formulation: values.formulation,
      registrationNumber: values.registrationNumber,
      manufacturer: values.manufacturer,
    },
    references,
  );

  const labels: Record<LabelReviewFieldName, string> = bengali
    ? {
        productName: "পণ্য / ব্র্যান্ডের নাম",
        activeIngredients: "সক্রিয় উপাদান",
        strength: "ঘনত্ব / শক্তি",
        formulation: "ফর্মুলেশন",
        registrationNumber: "নিবন্ধন নম্বর",
        manufacturer: "প্রস্তুতকারক",
      }
    : {
        productName: "Product / brand name",
        activeIngredients: "Active ingredients",
        strength: "Concentration / strength",
        formulation: "Formulation",
        registrationNumber: "Registration number",
        manufacturer: "Manufacturer",
      };

  const descriptions = extracted;
  const displayStatus = (name: LabelReviewFieldName) => {
    if (editedFields.includes(name)) return bengali ? "আপনি সংশোধন করেছেন" : "Edited by you";
    const status = descriptions[name].status;
    if (status === "missing") return bengali ? "শনাক্ত করা যায়নি" : "Not detected";
    if (status === "uncertain") return bengali ? "অনিশ্চিত" : "Uncertain";
    return bengali ? "শনাক্ত হয়েছে" : "Detected";
  };

  const setLabel: Record<LabelReviewFieldName, string> = {
    productName: labels.productName,
    activeIngredients: labels.activeIngredients,
    strength: labels.strength,
    formulation: labels.formulation,
    registrationNumber: labels.registrationNumber,
    manufacturer: labels.manufacturer,
  };

  return (
    <section
      aria-label={bengali ? "লেবেলের তথ্য পর্যালোচনা" : "Review extracted label fields"}
      className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"
    >
      <h3 className="font-semibold">
        {bengali ? "লেবেল থেকে পাওয়া তথ্য যাচাই করুন" : "Review extracted label fields"}
      </h3>
      <p className="mt-1 text-xs text-slate-700">
        {bengali
          ? "ভুল লেখা সংশোধন করুন। সংশোধন কেবল পরিচয় মিলের জন্য; এটি অনুমোদনের সিদ্ধান্ত বদলায় না।"
          : "Correct text if needed. Corrections affect text matching only; they do not change regulatory status."}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {fieldNames.map((name) => {
          const field = descriptions[name];
          const evidence = field.supportingText.join(" · ");
          return (
            <label key={name} className="grid gap-1 text-sm">
              <span className="font-semibold">{setLabel[name]}</span>
              <input
                aria-label={setLabel[name]}
                value={values[name]}
                onChange={(event) => onFieldChange(name, event.target.value)}
                placeholder={bengali ? "শনাক্ত করা যায়নি" : "Not detected"}
                className="min-h-11 min-w-0 rounded border border-slate-300 bg-white px-3"
              />
              <span className="text-xs text-slate-700">
                {displayStatus(name)}
                {field.status !== "missing" && !editedFields.includes(name) && (
                  <>
                    {` · ${bengali ? "ক্ষেত্র উত্তোলন" : "Field extraction"}: ${Math.round(field.confidence * 100)}%`}
                    {field.ocrConfidence !== null &&
                      ` · ${bengali ? "OCR লেখা" : "OCR text"}: ${Math.round(field.ocrConfidence * 100)}%`}
                  </>
                )}
                {editedFields.includes(name) &&
                  ` · ${bengali ? "মূল OCR আত্মবিশ্বাস" : "Original OCR confidence"}: ${field.ocrConfidence === null ? (bengali ? "পাওয়া যায়নি" : "not available") : `${Math.round(field.ocrConfidence * 100)}%`}`}
              </span>
              {evidence && <span className="break-words text-xs text-slate-500">{evidence}</span>}
            </label>
          );
        })}
      </div>

      <div className="mt-4 rounded-lg border border-slate-300 bg-white p-3" aria-live="polite">
        <p className="font-semibold">{bengali ? "রেফারেন্স মিল" : "Reference match"}</p>
        {lookupState === "loading" && (
          <p className="mt-1 text-sm">
            {bengali ? "রেফারেন্স তালিকা দেখা হচ্ছে…" : "Checking reference records…"}
          </p>
        )}
        {lookupState === "failed" && (
          <p className="mt-1 text-sm">
            {bengali
              ? "রেফারেন্স তালিকা পাওয়া যায়নি; মিল যাচাই সম্ভব নয়।"
              : "Reference list unavailable; matching could not be checked."}
          </p>
        )}
        {lookupState === "idle" && (
          <p className="mt-1 text-sm">
            {bengali
              ? "রেফারেন্স তালিকা এখনো পরীক্ষা করা হয়নি।"
              : "Reference list has not been checked."}
          </p>
        )}
        {lookupState === "loaded" && references.length === 0 && (
          <p className="mt-1 text-sm">
            {bengali
              ? "তালিকায় কোনো রেফারেন্স নেই; পণ্যের মিল নিশ্চিত করা যায়নি।"
              : "No reference rows were returned; product identity cannot be confirmed."}
          </p>
        )}
        {lookupState === "loaded" && references.length > 0 && match.status === "unmatched" && (
          <p className="mt-1 text-sm">
            {bengali
              ? "মিল পাওয়া যায়নি। অসম্পূর্ণ তালিকা থেকে অনুমোদন বা অননুমোদন বোঝায় না।"
              : "No compatible reference match. The incomplete list cannot establish approval or non-approval."}
          </p>
        )}
        {lookupState === "loaded" && match.status !== "unmatched" && (
          <div className="mt-2 space-y-2 text-sm">
            <p>
              {match.status === "exact"
                ? bengali
                  ? "পরিচয় ক্ষেত্রগুলো রেফারেন্সের সঙ্গে মিলে"
                  : "Identity fields match a reference"
                : match.status === "possible"
                  ? bengali
                    ? "সম্ভাব্য প্রযুক্তিগত মিল; পণ্যের পরিচয় নিশ্চিত নয়"
                    : "Possible technical match; product identity is not confirmed"
                  : bengali
                    ? "একই পরিচিতির রেফারেন্সে তথ্যের বিরোধ আছে"
                    : "Conflicting fields in an identity-linked reference"}
              {` · ${bengali ? "পরিচয় মিল আত্মবিশ্বাস" : "Identity match confidence"}: ${Math.round(match.identityConfidence * 100)}%`}
            </p>
            {match.candidates.slice(0, 3).map((candidate) => (
              <div
                key={
                  candidate.reference.id ??
                  `${candidate.reference.active_ingredient}-${candidate.sourcePage}`
                }
                className="rounded bg-slate-50 p-2"
              >
                <p className="font-medium">
                  {candidate.reference.active_ingredient} ·{" "}
                  {candidate.reference.strength ||
                    (bengali ? "শক্তি অনুপস্থিত" : "strength not listed")}{" "}
                  ·{" "}
                  {candidate.reference.formulation ||
                    (bengali ? "ফর্মুলেশন অনুপস্থিত" : "formulation not listed")}
                </p>
                <p className="text-xs text-slate-600">
                  {candidate.isDemo
                    ? bengali
                      ? "ডেমো রেকর্ড"
                      : "Demo reference"
                    : bengali
                      ? "রেফারেন্স রেকর্ড"
                      : "Reference record"}
                  {candidate.sourcePage !== null &&
                    ` · ${bengali ? "উৎস পৃষ্ঠা" : "Source page"} ${candidate.sourcePage}`}
                  {` · ${bengali ? "ক্যাটালগ পর্যালোচনা" : "Catalogue review"}: ${reviewStatusLabel(candidate.reviewStatus, bengali)}`}
                  {` · ${bengali ? "নিয়ন্ত্রক যাচাই" : "Regulatory verification"}: ${bengali ? "অজানা" : "unknown"}`}
                </p>
                {candidate.reference.source_documents?.map((document, index) => (
                  <p
                    key={`${document.original_url ?? "source"}-${index}`}
                    className="mt-1 break-words text-xs text-slate-600"
                  >
                    {document.document_title ?? (bengali ? "উৎস নথি" : "Source document")}
                    {document.issuing_authority && ` · ${document.issuing_authority}`}
                    {document.relevant_page_or_section && ` · ${document.relevant_page_or_section}`}
                    {document.original_url?.startsWith("https://") && (
                      <a
                        className="ml-1 underline"
                        href={document.original_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {bengali ? "নথি খুলুন" : "Open source"}
                      </a>
                    )}
                  </p>
                ))}
                {candidate.conflictingFields.length > 0 && (
                  <p className="text-xs text-amber-900">
                    {bengali ? "বিরোধপূর্ণ ক্ষেত্র" : "Conflicting fields"}:{" "}
                    {candidate.conflictingFields.join(", ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 border-t pt-2 text-xs font-semibold text-amber-900">
          {bengali
            ? "নিয়ন্ত্রক অবস্থা: অজানা · ফলাফল CHECK NEEDED-ই থাকে।"
            : "Regulatory status: unknown · the result remains CHECK NEEDED."}
        </p>
      </div>
    </section>
  );
}

function reviewStatusLabel(status: string, bengali: boolean): string {
  const labels: Record<string, [string, string]> = {
    candidate: ["প্রার্থী", "Candidate"],
    pending_review: ["পর্যালোচনা অপেক্ষমাণ", "Pending review"],
    verified_identity: ["পরিচয় যাচাইকৃত", "Verified identity"],
    rejected: ["প্রত্যাখ্যাত", "Rejected"],
    retired: ["অবসরপ্রাপ্ত", "Retired"],
    unreviewed: ["পর্যালোচনা হয়নি", "Unreviewed"],
  };
  const label = labels[status] ?? ["পর্যালোচনা হয়নি", "Unreviewed"];
  return bengali ? label[0] : label[1];
}

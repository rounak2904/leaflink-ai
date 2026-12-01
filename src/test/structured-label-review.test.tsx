import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StructuredLabelReview } from "@/components/StructuredLabelReview";
import { extractLabelFields } from "@/lib/label-extraction";
import { createLabelReviewValues, type LabelReviewValues } from "@/lib/label-review";
import type { PesticideReference } from "@/lib/product-matching";

// Synthetic test data only; it is not a pesticide approval or real database record.
const reference: PesticideReference = {
  id: 19,
  product_name: "LeafMix 25 EC",
  registration_number: "REG-12345",
  manufacturer: "Example Agro Ltd",
  active_ingredient: "Chlorpyrifos + Cypermethrin",
  formulation: "EC",
  strength: "50% + 5% w/w",
  is_combination: true,
  waiting_period_days: null,
  source_page: 12,
  is_demo: true,
  review_status: "candidate",
};

describe("structured label review", () => {
  it("shows missing fields and lets a farmer correction update only the identity match", () => {
    const lines = [
      { text: "Product name: LeafMix 25 EC", confidence: 0.9 },
      { text: "Active ingredient: Wrong ingredient", confidence: 0.82 },
      { text: "Strength: 50% + 5% w/w", confidence: 0.91 },
      { text: "Formulation: EC", confidence: 0.9 },
      { text: "Registration No: REG-12345", confidence: 0.93 },
      { text: "Manufacturer: Example Agro Ltd", confidence: 0.9 },
    ];
    const initialValues = createLabelReviewValues(extractLabelFields(lines));
    let correctedValues: LabelReviewValues = initialValues;
    const rendered = render(
      <StructuredLabelReview
        language="en"
        lines={lines}
        references={[reference]}
        lookupState="loaded"
        values={initialValues}
        onFieldChange={(name, value) => {
          correctedValues = { ...correctedValues, [name]: value };
        }}
      />,
    );

    expect(screen.getByLabelText("Active ingredients")).toHaveValue("Wrong ingredient");
    expect(screen.getByText("Conflicting fields: activeIngredients")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Active ingredients"), {
      target: { value: "Cypermethrin + Chlorpyrifos" },
    });
    expect(correctedValues.activeIngredients).toBe("Cypermethrin + Chlorpyrifos");

    rendered.rerender(
      <StructuredLabelReview
        language="en"
        lines={lines}
        references={[reference]}
        lookupState="loaded"
        values={correctedValues}
        editedFields={["activeIngredients"]}
      />,
    );

    expect(screen.getByLabelText("Active ingredients")).toHaveValue("Cypermethrin + Chlorpyrifos");
    expect(screen.getByText(/Edited by you/)).toBeInTheDocument();
    expect(screen.getByText(/Possible technical match/)).toBeInTheDocument();
    expect(screen.getByText(/Catalogue review: Candidate/)).toBeInTheDocument();
    expect(
      screen.getByText("Regulatory status: unknown · the result remains CHECK NEEDED."),
    ).toBeInTheDocument();
    expect(screen.queryByText("APPROVED")).not.toBeInTheDocument();
  });

  it("shows explicit Not detected placeholders and preserves Bengali labels", () => {
    render(
      <StructuredLabelReview
        language="bn"
        lines={[{ text: "Product name: LeafMix 25 EC", confidence: 0.9 }]}
        references={[]}
        lookupState="loaded"
        values={createLabelReviewValues(
          extractLabelFields([{ text: "Product name: LeafMix 25 EC", confidence: 0.9 }]),
        )}
      />,
    );

    expect(screen.getByLabelText("সক্রিয় উপাদান")).toHaveAttribute("placeholder", "শনাক্ত করা যায়নি");
    expect(screen.getByLabelText("নিবন্ধন নম্বর")).toHaveAttribute("placeholder", "শনাক্ত করা যায়নি");
    expect(screen.getByText(/নিয়ন্ত্রক অবস্থা: অজানা/)).toBeInTheDocument();
  });

  it("keeps BORNEO at CHECK NEEDED when only an unpublished candidate and no registration are available", () => {
    const lines = [
      { text: "Product name: BORNEO", confidence: 0.95 },
      { text: "Active ingredient: Etoxazole", confidence: 0.95 },
      { text: "Strength: 10%", confidence: 0.95 },
      { text: "Formulation: SC", confidence: 0.95 },
      { text: "Manufacturer: SUMITOMO CHEMICAL CO., LTD.", confidence: 0.95 },
    ];
    const candidate: PesticideReference = {
      ...reference,
      product_name: "BORNEO",
      registration_number: null,
      manufacturer: "SUMITOMO CHEMICAL CO., LTD",
      active_ingredient: "Etoxazole",
      formulation: "SC",
      strength: "10%",
      is_combination: false,
      review_status: "candidate",
      reviewed_by: null,
      reviewed_at: null,
    };

    render(
      <StructuredLabelReview
        language="en"
        lines={lines}
        references={[candidate]}
        lookupState="loaded"
        values={createLabelReviewValues(extractLabelFields(lines))}
      />,
    );

    expect(screen.getByText(/Possible technical match/)).toBeInTheDocument();
    expect(screen.getByText(/Catalogue review: Candidate/)).toBeInTheDocument();
    expect(
      screen.getByText("Regulatory status: unknown · the result remains CHECK NEEDED."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/GREEN|APPROVED/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Registration number")).toHaveValue("");
    expect(screen.getByLabelText("Registration number")).toHaveAttribute(
      "placeholder",
      "Not detected",
    );
  });
});

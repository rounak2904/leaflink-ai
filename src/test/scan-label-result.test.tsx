import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ScanTechnicalInformation } from "@/routes/index";
import type { LabelExtraction } from "@/lib/scan-label.types";

const extraction: LabelExtraction = {
  brand: "Example label product",
  product_name: "Example label product 25 EC",
  manufacturer: "Example manufacturer",
  active_ingredients: [{ name: "Example active ingredient", confidence: 0.9 }],
  formulation: "EC",
  strength: "25 g/L",
  registration_number: "REG-123",
  crop_claims: [],
  other_text: [],
  supporting_text: ["Product name: Example label product 25 EC"],
  uncertainties: [],
  confidence: 0.9,
  extraction_status: "detected",
  readable: true,
};

describe("scanner technical information", () => {
  it("opens the technical panel and renders extracted response fields", () => {
    render(<ScanTechnicalInformation result={extraction} language="en" />);

    expect(screen.getByText("Technical information").closest("details")).toHaveAttribute("open");
    expect(screen.getByText("Example label product")).toBeVisible();
    expect(screen.getByText("Example label product 25 EC")).toBeVisible();
    expect(screen.getByText("Supporting label text")).toBeVisible();
    expect(screen.getByText("Example active ingredient")).toBeVisible();
    expect(screen.getByText("25 g/L")).toBeVisible();
    expect(screen.getByText("EC")).toBeVisible();
    expect(screen.getByText("Example manufacturer")).toBeVisible();
  });

  it("shows an explicit missing-data label without inventing values", () => {
    render(
      <ScanTechnicalInformation
        result={{
          ...extraction,
          manufacturer: null,
          strength: null,
          formulation: null,
          registration_number: null,
          confidence: 0,
        }}
        language="en"
      />,
    );

    expect(screen.getAllByText("Not detected")).toHaveLength(5);
    expect(screen.queryByText("25 g/L")).not.toBeInTheDocument();
    expect(screen.queryByText("EC")).not.toBeInTheDocument();
  });

  it("shows missing fields in Bengali when Bengali is selected", () => {
    render(<ScanTechnicalInformation result={{ ...extraction, strength: null }} language="bn" />);

    expect(screen.getByText("প্রযুক্তিগত তথ্য")).toBeVisible();
    expect(screen.getByText("শক্তি / ঘনত্ব").nextElementSibling).toHaveTextContent("শনাক্ত করা যায়নি");
  });

  it("renders BORNEO as extracted while keeping an unread registration visibly missing", () => {
    render(
      <ScanTechnicalInformation
        result={{
          ...extraction,
          brand: "BORNEO",
          product_name: "BORNEO",
          manufacturer: "SUMITOMO CHEMICAL CO., LTD.",
          active_ingredients: [{ name: "Etoxazole", confidence: 0.95 }],
          formulation: "SC",
          strength: "10%",
          registration_number: null,
          supporting_text: ["BORNEO", "Etoxazole 10% SC", "SUMITOMO CHEMICAL CO., LTD."],
          uncertainties: ["Registration number not detected."],
          confidence: 0.95,
        }}
        language="en"
      />,
    );

    expect(screen.getAllByText("BORNEO")).toHaveLength(2);
    expect(screen.getByText("Etoxazole")).toBeVisible();
    expect(screen.getByText("SUMITOMO CHEMICAL CO., LTD.")).toBeVisible();
    expect(screen.getByText("Registration number").nextElementSibling).toHaveTextContent(
      "Not detected",
    );
  });
});

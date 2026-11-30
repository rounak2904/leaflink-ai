import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { PESTICIDE_CSV_HEADER, validatePesticideRow, type PesticideRow } from "@/lib/pesticide";
import { matchPesticideIdentity, type PesticideReference } from "@/lib/product-matching";

const csv = readFileSync(
  resolve(process.cwd(), "docs/pesticide-data/ppc-v19-april-2026-candidate.csv"),
  "utf8",
).trim();
const lines = csv.split(/\r?\n/);

describe("PPC v19 candidate data", () => {
  it("has the documented import header and exactly 62 candidate records", () => {
    expect(lines[0]).toBe(PESTICIDE_CSV_HEADER.join(","));
    expect(lines.slice(1)).toHaveLength(62);
  });

  it("keeps waiting periods blank and retains PPC source pages without deriving PHI from MRL", () => {
    for (const line of lines.slice(1)) {
      const cells = parseCsvLine(line);
      expect(cells[4]).toBe("");
      expect(["9", "10"]).toContain(cells[5]);
    }
  });

  it("keeps the four bio-pesticides outside the candidate CSV", () => {
    const bioReview = readFileSync(
      resolve(process.cwd(), "docs/pesticide-data/bio-pesticides-review-only.md"),
      "utf8",
    );
    expect(bioReview).toMatch(/Bacillus thuringiensis/);
    expect(bioReview).toMatch(/Trichoderma asperellum/);
    expect(bioReview).toMatch(/Beauveria bassiana/);
    expect(bioReview).toMatch(/Metarhizium anisopliae/);
    expect(csv).not.toMatch(
      /Bacillus thuringiensis|Trichoderma asperellum|Beauveria bassiana|Metarhizium anisopliae/,
    );
  });
});

describe("candidate validation and identity matching", () => {
  const candidate: PesticideRow & PesticideReference = {
    active_ingredient: "synthetic ingredient A",
    formulation: "EC",
    strength: "25 g/l",
    is_combination: false,
    waiting_period_days: null,
    source_page: 9,
    product_name: "Example 25 EC",
    is_demo: false,
    review_status: "candidate",
  };

  it("validates source-row shape without issuing a regulatory verdict", () => {
    expect(
      validatePesticideRow(
        {
          ...candidate,
          active_ingredient: " ",
          waiting_period_days: -1,
          source_page: 0,
        },
        4,
      ),
    ).toHaveLength(3);
  });

  it("keeps an exact-looking candidate as a possible identity and regulatory status unknown", () => {
    const result = matchPesticideIdentity(
      {
        productName: "Example 25 EC",
        activeIngredients: ["synthetic ingredient A"],
        strength: "25 g/l",
        formulation: "EC",
      },
      [candidate],
    );

    expect(result.status).toBe("possible");
    expect(result.regulatoryVerificationStatus).toBe("unknown");
    expect(result).not.toHaveProperty("verdict");
  });

  it("keeps an unmatched candidate-list query distinct from prohibition", () => {
    const result = matchPesticideIdentity(
      { productName: "Unlisted example", activeIngredients: ["unknown ingredient"] },
      [],
    );

    expect(result.status).toBe("unmatched");
    expect(result.regulatoryVerificationStatus).toBe("unknown");
    expect(result).not.toHaveProperty("verdict");
  });
});

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else value += character;
  }
  values.push(value);
  return values;
}

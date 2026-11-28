import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  checkPesticide,
  containsParaquat,
  PESTICIDE_CSV_HEADER,
  validatePesticideRow,
} from "@/lib/pesticide";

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

  it("keeps waiting periods blank, uses PPC source pages, and excludes Paraquat", () => {
    for (const line of lines.slice(1)) {
      const cells = parseCsvLine(line);
      expect(cells[4]).toBe("");
      expect(["9", "10"]).toContain(cells[5]);
      expect(containsParaquat(cells[0] ?? "")).toBe(false);
    }
  });

  it("keeps the four bio-pesticides outside the main CSV", () => {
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

describe("conservative import and verdict rules", () => {
  it("rejects every Paraquat import, including combinations, with a visible error", () => {
    const errors = validatePesticideRow(
      {
        active_ingredient: "Paraquat Dichloride + Oxyfluorfen",
        formulation: "SC",
        strength: "24% + 5%",
        is_combination: true,
        waiting_period_days: null,
        source_page: 10,
      },
      12,
    );
    expect(errors.join(" ")).toMatch(/Paraquat Dichloride.*cannot be imported/);
  });

  it("requires exact combinations, formulation, and strength after completion", () => {
    const candidates = [
      {
        active_ingredient: "foo + bar",
        formulation: "SC",
        strength: "10% + 2%",
        is_combination: true,
        waiting_period_days: null,
        source_page: 9,
      },
    ];
    expect(
      checkPesticide(
        { active_ingredient: "foo", formulation: "SC", strength: "10%" },
        candidates,
        true,
      ).verdict,
    ).toBe("NOT_APPROVED");
    expect(
      checkPesticide(
        { active_ingredient: "foo + bar", formulation: "EC", strength: "10% + 2%" },
        candidates,
        true,
      ).verdict,
    ).toBe("NOT_APPROVED");
    expect(
      checkPesticide(
        { active_ingredient: "foo + bar", formulation: "SC", strength: "10% + 2%" },
        candidates,
        true,
      ).verdict,
    ).toBe("APPROVED");
  });

  it("returns UNREADABLE for missing identity information or every verdict from an incomplete dataset", () => {
    const candidates = [
      {
        active_ingredient: "foo",
        formulation: "SC",
        strength: "10%",
        is_combination: false,
        waiting_period_days: null,
        source_page: 9,
      },
    ];
    expect(
      checkPesticide(
        { active_ingredient: "foo", formulation: "", strength: "10%" },
        candidates,
        true,
      ).verdict,
    ).toBe("UNREADABLE");
    expect(
      checkPesticide(
        { active_ingredient: "foo", formulation: "SC", strength: "" },
        candidates,
        true,
      ).verdict,
    ).toBe("UNREADABLE");
    expect(
      checkPesticide(
        { active_ingredient: "not listed", formulation: "SC", strength: "10%" },
        candidates,
        false,
      ).verdict,
    ).toBe("UNREADABLE");
    expect(
      checkPesticide(
        { active_ingredient: "foo", formulation: "SC", strength: "10%" },
        candidates,
        false,
      ).verdict,
    ).toBe("UNREADABLE");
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

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LocalOcrResultView } from "@/routes/index";

describe("on-device OCR result", () => {
  it("shows recognized lines, per-line confidence and performance without an approval verdict", () => {
    render(
      <LocalOcrResultView
        language="en"
        result={{
          lines: [
            { text: "DEMO TEST LABEL", confidence: 0.98 },
            { text: "NOT A REAL PESTICIDE PRODUCT", confidence: 0.94 },
            { text: "Product name: TEST FIELD SPRAY", confidence: 0.91 },
          ],
          averageConfidence: 0.943,
          initializationMs: 1800,
          scanMs: 240,
          downloadedModelBytes: 1024 * 1024 * 12,
          browserHeapBytes: 1024 * 1024 * 80,
          backend: "wasm",
        }}
      />,
    );

    expect(screen.getByText("NOT A REAL PESTICIDE PRODUCT")).toBeInTheDocument();
    expect(screen.getAllByText("Product name: TEST FIELD SPRAY")).toHaveLength(2);
    expect(screen.getByText("98%")).toBeInTheDocument();
    expect(screen.getByText("94%", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/Average line confidence: 94%/)).toBeInTheDocument();
    expect(screen.getByText(/12.0 MiB/)).toBeInTheDocument();
    expect(screen.getByText(/240 ms/)).toBeInTheDocument();
    expect(screen.getByText(/On-device OCR only · no approval decision/)).toBeInTheDocument();
    expect(screen.queryByText("APPROVED")).not.toBeInTheDocument();
  });

  it("shows an unreadable state when no text is detected", () => {
    render(
      <LocalOcrResultView
        language="en"
        result={{
          lines: [],
          averageConfidence: 0,
          initializationMs: 0,
          scanMs: 80,
          downloadedModelBytes: null,
          browserHeapBytes: null,
          backend: "wasm",
        }}
      />,
    );

    expect(screen.getByText("No text detected. Take a clearer photo.")).toBeInTheDocument();
    expect(screen.getByText("not reported")).toBeInTheDocument();
    expect(screen.getByText("not available in this browser")).toBeInTheDocument();
  });
});

// @vitest-environment node
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { handleScanRequest, MAX_LABEL_BYTES, type ScanEnv } from "@/lib/scan-label.server";
import { canOpenFarmerReview } from "@/lib/scan-label.types";

const valid = {
  brand: "Leaf Guard",
  product_name: "Leaf Guard 10 SC",
  manufacturer: "Example Ltd",
  active_ingredients: [{ name: "Example active", confidence: 0.9 }],
  formulation: "SC",
  strength: "10%",
  registration_number: null,
  crop_claims: [],
  other_text: [],
  supporting_text: ["Brand: Leaf Guard", "Product name: Leaf Guard 10 SC"],
  uncertainties: [],
  confidence: 0.9,
  readable: true,
};
function request(
  file = new File([new Uint8Array([1, 2, 3])], "label.jpg", { type: "image/jpeg" }),
) {
  const form = new FormData();
  form.append("label", file);
  return new Request("http://localhost/api/scan-label", { method: "POST", body: form });
}
function providerJson(text: string) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
  });
}
function fetchMock(...responses: Response[]): typeof fetch {
  const mock = vi.fn(async () => responses.shift() ?? new Response("down", { status: 503 }));
  return mock as unknown as typeof fetch;
}

describe("POST /api/scan-label contract", () => {
  it("accepts an image and returns normalized ingredients", async () => {
    const apiKey = "server-only-test-key";
    const providerCalls: Array<{ url: string; headers: Headers }> = [];
    const captureFetch: typeof fetch = async (input, init) => {
      providerCalls.push({ url: String(input), headers: new Headers(init?.headers) });
      return providerJson(JSON.stringify(valid));
    };
    const res = await handleScanRequest(request(), { GEMINI_API_KEY: apiKey }, captureFetch);
    expect(res.status).toBe(200);
    const response = await res.json();
    expect(response).toMatchObject({
      brand: "Leaf Guard",
      product_name: "Leaf Guard 10 SC",
      manufacturer: "Example Ltd",
      readable: true,
      extraction_status: "detected",
      active_ingredients: [{ name: "Example active", confidence: 0.9 }],
      strength: "10%",
      formulation: "SC",
      supporting_text: ["Brand: Leaf Guard", "Product name: Leaf Guard 10 SC"],
    });
    expect(providerCalls[0]?.url).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect(providerCalls[0]?.url).not.toContain(apiKey);
    expect(providerCalls[0]?.headers.get("x-goog-api-key")).toBe(apiKey);
    expect(JSON.stringify(response)).not.toContain(apiKey);
  });
  it("sends the fictional clean-label fixture and preserves product name without inventing a brand", async () => {
    const fixtureBytes = await readFile(
      new URL("../../public/test-fixtures/leaflink-label-clean.png", import.meta.url),
    );
    const fixtureImage = new Uint8Array(fixtureBytes.length);
    fixtureImage.set(fixtureBytes);
    const file = new File([fixtureImage], "leaflink-label-clean.png", { type: "image/png" });
    let uploadedImageLength = 0;
    const fixtureExtraction = {
      ...valid,
      brand: null,
      product_name: "TEST FIELD SPRAY",
      supporting_text: ["Product name: TEST FIELD SPRAY", "Active ingredients: Example active"],
    };
    const response = await handleScanRequest(
      request(file),
      { GEMINI_API_KEY: "test-key" },
      async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          contents?: Array<{
            parts?: Array<{ inline_data?: { data?: string; mime_type?: string } }>;
          }>;
        };
        const imagePart = body.contents?.[0]?.parts?.[1]?.inline_data;
        expect(imagePart?.mime_type).toBe("image/png");
        uploadedImageLength = imagePart?.data?.length ?? 0;
        return providerJson(JSON.stringify(fixtureExtraction));
      },
    );

    expect(uploadedImageLength).toBeGreaterThan(1000);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      brand: null,
      product_name: "TEST FIELD SPRAY",
      readable: true,
      extraction_status: "detected",
    });
  });
  it("opens farmer review with a product name when brand is absent", async () => {
    const productOnly = { ...valid, brand: null, product_name: "TEST FIELD SPRAY" };
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(providerJson(JSON.stringify(productOnly))),
    );

    const result = await response.json();
    expect(result).toMatchObject({ brand: null, product_name: "TEST FIELD SPRAY", readable: true });
    expect(canOpenFarmerReview(result)).toBe(true);
  });
  it("recognizes the visible BORNEO trade name without a Brand label and keeps missing identity evidence honest", async () => {
    const borneo = {
      ...valid,
      brand: "BORNEO",
      product_name: "BORNEO",
      manufacturer: "SUMITOMO CHEMICAL CO., LTD.",
      active_ingredients: [{ name: "Etoxazole", confidence: 0.95 }],
      formulation: "SC",
      strength: "10%",
      registration_number: null,
      supporting_text: ["BORNEO", "Etoxazole 10% SC", "SUMITOMO CHEMICAL CO., LTD."],
      uncertainties: ["Registration number not detected on the supplied label image."],
      confidence: 0.95,
    };
    let promptText = "";
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          contents?: Array<{ parts?: Array<{ text?: string }> }>;
        };
        promptText = body.contents?.[0]?.parts?.[0]?.text ?? "";
        return providerJson(JSON.stringify(borneo));
      },
    );

    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      brand: "BORNEO",
      product_name: "BORNEO",
      manufacturer: "SUMITOMO CHEMICAL CO., LTD.",
      active_ingredients: [{ name: "Etoxazole", confidence: 0.95 }],
      strength: "10%",
      formulation: "SC",
      registration_number: null,
      confidence: 0.95,
      readable: true,
      extraction_status: "uncertain",
    });
    expect(canOpenFarmerReview(result)).toBe(true);
    expect(promptText).toContain("prominent standalone brand/trade mark");
    expect(promptText).toContain("never infer a brand from an active ingredient, manufacturer");
    expect(promptText).toContain(
      "registration_number (string|null; null when absent, unreadable, or uncertain; never derive one)",
    );
    // The observed parent-company name is preserved; it is not rewritten as an Indian subsidiary.
    expect(result.manufacturer).not.toBe("Sumitomo Chemical India Ltd.");
  });
  it("normalizes Sumitomo Chemical India Ltd. only when that entity is supported by label text", async () => {
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(
        providerJson(
          JSON.stringify({
            ...valid,
            manufacturer: "SUMITOMO CHEMICAL INDIA LIMITED",
            supporting_text: ["Manufacturer: SUMITOMO CHEMICAL INDIA LIMITED"],
          }),
        ),
      ),
    );

    expect(await response.json()).toMatchObject({ manufacturer: "Sumitomo Chemical India Ltd." });
  });
  it("does not normalize an India subsidiary from unsupported manufacturer text", async () => {
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(
        providerJson(
          JSON.stringify({
            ...valid,
            manufacturer: "SUMITOMO CHEMICAL INDIA LTD.",
            supporting_text: ["Brand: Leaf Guard"],
          }),
        ),
      ),
    );

    expect(await response.json()).toMatchObject({ manufacturer: "SUMITOMO CHEMICAL INDIA LTD." });
  });
  it("blocks farmer review when active ingredients are missing", async () => {
    const noIngredients = { ...valid, active_ingredients: [] };
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(providerJson(JSON.stringify(noIngredients))),
    );

    const result = await response.json();
    expect(result).toMatchObject({ product_name: "Leaf Guard 10 SC", readable: false });
    expect(result.extraction_status).toBe("incomplete");
    expect(canOpenFarmerReview(result)).toBe(false);
  });
  it("marks incomplete extraction without a product name or ingredients as not reviewable", async () => {
    const incomplete = {
      ...valid,
      brand: null,
      product_name: null,
      active_ingredients: [],
      readable: true,
      uncertainties: ["Product identity and active ingredient were not legible."],
    };
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(providerJson(JSON.stringify(incomplete))),
    );

    const result = await response.json();
    expect(result).toMatchObject({
      brand: null,
      product_name: null,
      active_ingredients: [],
      readable: false,
      extraction_status: "incomplete",
    });
    expect(canOpenFarmerReview(result)).toBe(false);
  });
  it("preserves low-confidence extraction and supporting evidence as uncertain", async () => {
    const uncertain = {
      ...valid,
      confidence: 0.42,
      active_ingredients: [{ name: "Example active", confidence: 0.42 }],
      supporting_text: ["Product name: Leaf Guard 10 SC", "Composition: Example active?"],
      uncertainties: ["active_ingredients: final characters unclear"],
    };
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key" },
      fetchMock(providerJson(JSON.stringify(uncertain))),
    );

    const result = await response.json();
    expect(result).toMatchObject({
      readable: true,
      extraction_status: "uncertain",
      confidence: 0.42,
      active_ingredients: [{ name: "Example active", confidence: 0.42 }],
      supporting_text: uncertain.supporting_text,
      uncertainties: uncertain.uncertainties,
    });
    expect(canOpenFarmerReview(result)).toBe(true);
  });
  it("rejects invalid MIME", async () => {
    const res = await handleScanRequest(
      request(new File(["bad"], "label.gif", { type: "image/gif" })),
      {},
    );
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: "unsupported_image_type", readable: false });
  });
  it("rejects files over 5 MiB", async () => {
    const res = await handleScanRequest(
      request(new File([new Uint8Array(MAX_LABEL_BYTES + 1)], "big.jpg", { type: "image/jpeg" })),
      {},
    );
    expect(res.status).toBe(413);
  });
  it("reports missing provider credentials", async () => {
    const res = await handleScanRequest(request(), {});
    expect(await res.json()).toMatchObject({ error: "scanner_not_configured" });
  });
  it("does not allow an obsolete Gemini model override to replace the configured default", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "obsolete-model" },
      fetcher,
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: "invalid_provider_configuration",
      readable: false,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("falls back to Groq when the configured Gemini model override is obsolete", async () => {
    const groqBody = { choices: [{ message: { content: JSON.stringify(valid) } }] };
    const mocked = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes("googleapis")) return new Response("not expected", { status: 500 });
      return new Response(JSON.stringify(groqBody));
    });
    const response = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g", GEMINI_MODEL: "obsolete-model", GROQ_API_KEY: "q" },
      mocked as typeof fetch,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      readable: true,
      product_name: valid.product_name,
    });
    expect(mocked).toHaveBeenCalledTimes(1);
    expect(String(mocked.mock.calls[0]?.[0])).toContain("api.groq.com");
  });
  it("uses Groq when Gemini fails", async () => {
    const groqBody = { choices: [{ message: { content: JSON.stringify(valid) } }] };
    const mocked = vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes("googleapis")
        ? new Response("unavailable", { status: 503 })
        : new Response(JSON.stringify(groqBody)),
    );
    const res = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" },
      mocked as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(mocked).toHaveBeenCalledTimes(2);
  });
  it("reports providers unavailable", async () => {
    const res = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" },
      fetchMock(new Response("", { status: 503 }), new Response("", { status: 503 })),
    );
    expect(await res.json()).toMatchObject({ error: "provider_unavailable" });
  });
  it("reports provider timeout", async () => {
    const timeoutFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    ) as unknown as typeof fetch;
    const res = await handleScanRequest(request(), { GEMINI_API_KEY: "g" }, timeoutFetch);
    expect(await res.json()).toMatchObject({ error: "provider_timeout" });
  }, 20000);
  it("rejects invalid provider JSON", async () => {
    const res = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g" },
      fetchMock(providerJson("no json")),
    );
    expect(await res.json()).toMatchObject({ error: "invalid_provider_response" });
  });
  it("does not mark unreadable labels as readable", async () => {
    const unreadable = { ...valid, brand: null, active_ingredients: [], readable: false };
    const res = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g" },
      fetchMock(providerJson(JSON.stringify(unreadable))),
    );
    expect(await res.json()).toMatchObject({
      readable: false,
      brand: null,
      active_ingredients: [],
    });
  });
  it("preserves missing optional product fields as null", async () => {
    const partial = {
      ...valid,
      manufacturer: null,
      strength: null,
      formulation: null,
      registration_number: null,
    };
    const res = await handleScanRequest(
      request(),
      { GEMINI_API_KEY: "g" },
      fetchMock(providerJson(JSON.stringify(partial))),
    );
    expect(await res.json()).toMatchObject({
      brand: "Leaf Guard",
      active_ingredients: [{ name: "Example active" }],
      manufacturer: null,
      strength: null,
      formulation: null,
      registration_number: null,
    });
  });
});

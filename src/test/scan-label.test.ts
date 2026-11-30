// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleScanRequest, MAX_LABEL_BYTES, type ScanEnv } from "@/lib/scan-label.server";

const valid = {
  brand: "Leaf Guard",
  manufacturer: "Example Ltd",
  active_ingredients: [{ name: "Example active", confidence: 0.9 }],
  formulation: "SC",
  strength: "10%",
  registration_number: null,
  crop_claims: [],
  other_text: [],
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
      manufacturer: "Example Ltd",
      readable: true,
      active_ingredients: [{ name: "Example active", confidence: 0.9 }],
      strength: "10%",
      formulation: "SC",
    });
    expect(providerCalls[0]?.url).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect(providerCalls[0]?.url).not.toContain(apiKey);
    expect(providerCalls[0]?.headers.get("x-goog-api-key")).toBe(apiKey);
    expect(JSON.stringify(response)).not.toContain(apiKey);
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

import type { OcrResult } from "@paddleocr/paddleocr-js";
import type { PaddleOcrResult } from "./paddle-ocr.types";

export const PADDLE_OCR_MODEL = "PP-OCRv5_mobile_det + PP-OCRv5_mobile_rec (English)";

type OcrEngine = {
  predict(image: Blob): Promise<OcrResult[]>;
  dispose(): Promise<void>;
  getInitializationSummary(): { assets: Array<{ bytes: number }> } | null;
};
let enginePromise: Promise<OcrEngine> | null = null;
let modelBytes = 0;
let modelBytesKnown = true;

function createEngine(): Promise<OcrEngine> {
  if (enginePromise) return enginePromise;

  enginePromise = import("@paddleocr/paddleocr-js")
    .then(({ PaddleOCR }) =>
      PaddleOCR.create({
        lang: "en",
        ocrVersion: "PP-OCRv5",
        worker: true,
        ortOptions: {
          backend: "wasm",
          numThreads: 2,
          simd: true,
          // PaddleOCR.js itself runs locally. This pinned URL serves only ONNX Runtime's WASM.
          wasmPaths: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/",
        },
      }),
    )
    .then((engine) => {
      const assets = engine.getInitializationSummary()?.assets ?? [];
      modelBytes = assets.reduce((total, asset) => total + asset.bytes, 0);
      modelBytesKnown = assets.length > 0 && assets.every((asset) => asset.bytes > 0);
      return engine;
    })
    .catch((error: unknown) => {
      enginePromise = null;
      throw error;
    });

  return enginePromise;
}

export async function scanLabelLocally(
  image: Blob,
  startedBeforeModuleLoad = performance.now(),
): Promise<PaddleOcrResult> {
  const wasWarm = enginePromise !== null;
  const engine = await createEngine();
  const initializationMs = wasWarm ? 0 : performance.now() - startedBeforeModuleLoad;
  const scanStartedAt = performance.now();
  const [result] = await engine.predict(image);
  const scanMs = performance.now() - scanStartedAt;
  if (!result) throw new Error("OCR returned no result.");

  const lines = result.items
    .filter((item) => item.text.trim())
    .map((item) => ({
      text: item.text.trim(),
      confidence: Number.isFinite(item.score) ? Math.max(0, Math.min(1, item.score)) : 0,
    }));
  const averageConfidence = lines.length
    ? lines.reduce((total, line) => total + line.confidence, 0) / lines.length
    : 0;
  const memory = performance as Performance & {
    memory?: { usedJSHeapSize?: number };
  };

  return {
    lines,
    averageConfidence,
    initializationMs,
    scanMs,
    downloadedModelBytes: modelBytesKnown ? modelBytes : null,
    browserHeapBytes: memory.memory?.usedJSHeapSize ?? null,
    backend:
      result.runtime.detProvider === result.runtime.recProvider
        ? result.runtime.detProvider
        : `${result.runtime.detProvider} / ${result.runtime.recProvider}`,
  };
}

export async function disposeLocalOcr(): Promise<void> {
  const engine = await enginePromise?.catch(() => null);
  if (engine) await engine.dispose();
  enginePromise = null;
  modelBytes = 0;
  modelBytesKnown = true;
}

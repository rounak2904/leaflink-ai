export type PaddleOcrLine = { text: string; confidence: number };
export type PaddleOcrResult = {
  lines: PaddleOcrLine[];
  averageConfidence: number;
  initializationMs: number;
  scanMs: number;
  downloadedModelBytes: number | null;
  browserHeapBytes: number | null;
  backend: string;
};

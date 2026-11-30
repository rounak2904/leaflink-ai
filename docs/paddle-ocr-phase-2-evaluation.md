# PaddleOCR Phase 2: field evaluation

## Scope and provenance

The two test images in this report are genuine manufacturer labels, downloaded from official Syngenta sites and rendered to PNG for local browser testing. They are distinct from the fictional LeafLink demo fixtures. The PDFs and raster images were kept in the machine's temporary directory and are not added to the application or deployed assets.

1. [Syngenta Ireland SCORE 250EC product label (2025 PDF)](https://www.syngenta.ie/sites/g/files/kgtney776/files/media/document/2025/01/06/score_irl.pdf), page 1. Ground truth below is transcribed from the visible label.
2. [Syngenta India SCORE 25% EC leaflet (2022 PDF)](https://www.syngenta.co.in/sites/g/files/kgtney376/files/media/document/2022/05/09/score_leaflet.pdf), page 1. Ground truth is also cross-checked against the same official page's extracted label text.

The Ireland and India labels are different market presentations and regulatory contexts. Results evaluate text transcription only. They do not establish product identity, Indian registration, or suitability for a crop.

## Pipeline and measurement method

- `@paddleocr/paddleocr-js` 0.4.2; PP-OCRv5 mobile detection and English recognition; ONNX Runtime Web WASM CPU backend.
- Each PDF page was rasterized and selected through the existing gallery UI. The existing image path resized it to the 800px maximum dimension before browser Worker inference.
- The reported OCR confidence is the SDK's line score. Its displayed average is an unweighted average over detected lines; it is separate from the manual field-match assessment below.
- Test labels were submitted only to local browser OCR. The Gemini/Groq path was not selected.

## Field-level results

### Syngenta Ireland SCORE 250EC

Ground truth as printed: product `SCORE 250EC`; active ingredient `difenoconazole`; strength `250 g/l (23.3% w/w)`; formulation `emulsifiable concentrate`; registration `PCS No. 04566`.

| Field | Relevant OCR output (line confidence) | Field assessment |
|---|---|---|
| Product name | `ScorE250EC` (89%); another line: `SC0PE25cCC" ...` | Recognizable near-match; spacing and characters are wrong in one occurrence. |
| Active ingredient | `... 250 p1 dfenocans2ole` (82%) | Not correct: the ingredient is substantially garbled. |
| Concentration / strength | `... containing250 p1 ...` (82%); `(23.3% w)m)` (84%); another composition line scored 56% | Not correctly transcribed. `p1` is not `g/l`; percentage notation is damaged. |
| Formulation | `isanemulsilable conoertrate` (82%) | Partial phonetic resemblance, not a reliable transcription of “emulsifiable concentrate.” |
| Registration | `PCSN0,04566UR:960R-1380-M00Y-MSPY` (91%) | Registration digits `04566` are present, but the surrounding field is merged with the UFI and misread. |
| Mean line confidence | 82% | Does not imply the fields above are accurate. |

Additional raw OCR included `FOR PROFESSIONALUSE ONLY` (95%), `GROUP` (100%), `3FUNGICIDE` (100%), and many table fragments. This illustrates that high line scores can coexist with bad field recognition.

### Syngenta India SCORE 25% EC

Ground truth as printed: product `SCORE 25% EC`; active ingredient `Difenoconazole`; strength `25.0% m/m` (the leaflet also states `250 gm Difenoconazole per Kg`); formulation `EC` / emulsifiable concentrate. No registration number was legibly present in the evaluated first-page image.

| Field | Relevant OCR output (line confidence) | Field assessment |
|---|---|---|
| Product name | `SCORE25%EC` (96%) | Correct core name with omitted spaces/trademark. |
| Active ingredient | `DIFENOC0NAZOLE 2S% EC` (85%) | Near-match only: `O` became zero and the adjacent strength is `2S`, not `25`. |
| Concentration / strength | `DIFENOC0NAZOLE 2S% EC` (85%) | Incorrect digit; not reliable. |
| Formulation | `... 2S% EC` (85%) | `EC` was recognized, but the full formulation was not transcribed in this line. |
| Registration | No matching line observed | Not detected on this evaluated image. |
| Mean line confidence | 41% | Low; the multilingual page generated many short, garbled, and non-English outputs. |

Other actual lines included `DWPENOCOMAZ0LE25%BC` (67%), `SCORE2NEC` (89%), `DIFENOC0NAZOLE 2S% EC` (85%), and numerous unrelated glyphs at very low confidence. The English-only model does not handle this multilingual leaflet reliably at the 800px scan size.

## Loading, assets, and latency

- The app already imports the OCR module through a client-only dynamic import from the local-scan action. The home-screen route has no static Paddle import; no change was needed to defer the large OCR module to the OCR path. The model is initialized only when local OCR is requested after photo selection/confirmation, which is later than merely opening the scanner.
- Wrangler request logs for a fresh home-page load showed the main route assets only. The Paddle OCR client and worker chunks were requested only after triggering local OCR, confirming they are not downloaded on the home screen.
- Production Cloudflare build outputs an OCR worker chunk of about 10.48 MB and an ONNX WASM binary of about 14.85 MB. The WASM-only Vite alias avoids publishing the unused roughly 28 MB JSEP binary. These files remain separate assets and are not part of the initial route chunk, but first local OCR use still downloads them.
- PaddleOCR.js 0.4.2 fetches two model `.tar` URLs using plain `fetch(asset.url)`; there is no SDK-level IndexedDB or Cache API layer. The observed response sizes were 4,843,520 and 16,701,440 bytes (about 20.5 MiB combined). The CDN response exposed ETags, but no `Cache-Control` header was observed in the HEAD checks. Browser HTTP caching/revalidation is therefore browser/CDN behavior, not a durable app-managed cache. Offline availability is not established.
- Ireland label, first observed run: initialization **2,564 ms**, OCR **25,063 ms**, reported model bytes **20.5 MiB**, JavaScript heap **35.0 MiB**.
- Same-page warm-engine repeat: initialization shown as **cached**, OCR **17,721 ms**, JavaScript heap **38.1 MiB**.
- India label, new page engine with browser assets already requested earlier: initialization **1,468 ms**, OCR **48,575 ms**, reported model bytes **20.5 MiB**, JavaScript heap **31.4 MiB**.
- Ireland label, another new page after assets were cached: initialization **3,547 ms**, OCR **39,930 ms**, JavaScript heap **30.8 MiB**.
- The browser profile's HTTP cache was not cleared before these runs. The first observed initialization is not a controlled cold-cache measurement, and the “cached” repeat is specifically a reused in-memory engine, not proof of persistent model caching. JS heap excludes WebAssembly/native memory.

## Mobile and failure behavior

- At a 390px viewport, the OCR result page initially overflowed horizontally because long no-space OCR strings kept a flex child wider than its container. Adding `min-w-0` to that result row and text child removed the overflow; final measured document width was 375px in a 390px viewport.
- A local-only test build temporarily pointed the WASM loader to an unavailable address. The scanner displayed “On-device OCR could not run. Retry or choose the existing scan service.” and kept the Gemini/Groq fallback button available. The production WASM URL was restored before the final build.
- This validates the browser path in the in-app desktop browser at a 390px viewport; it does not substitute for physical Android/iOS device testing.

## Limitations and decision

This implementation remains an experimental raw-text OCR path. Field extraction is not implemented, confidence is line-level, and the two genuine samples show ingredient and strength errors plus poor performance on the multilingual India label. Keep the existing Gemini/Groq fallback available. **Local OCR is not ready to replace or drive the production pesticide scanner, product matching, or any approval/status logic.**

The only application adjustment in this phase is a `min-w-0` wrapping fix for long OCR lines in the mobile result list; no approval, schema, or database logic was changed.

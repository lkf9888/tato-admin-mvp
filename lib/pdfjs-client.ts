/**
 * The one place the browser loads pdf.js (from HostHub 4f71c57a, v1.95.4).
 *
 * It is the LEGACY build on purpose. The default build of pdf.js 4 and 5
 * calls `Promise.withResolvers` and other recent APIs without polyfills, so
 * on Safari before 17.4 (iPhones that have not updated, older Macs) it throws
 * the moment a document opens: a renter on an old iPhone saw the signing page
 * with no contract under the fields. The legacy build carries the polyfills
 * and renders the same pages everywhere.
 *
 * The worker is bundled with the app rather than fetched from a CDN, so a
 * strict CSP does not break rendering. Browser code must not import
 * pdf.js itself or its default build directly (tests/pdfjs-legacy-build).
 */
export type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL(
    "pdfjs-dist/legacy/build/pdf.worker.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

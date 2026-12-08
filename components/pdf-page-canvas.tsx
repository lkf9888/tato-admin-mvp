"use client";

import { useEffect, useRef, useState } from "react";

import { BookingSpinner } from "@/components/booking-spinner";
import { loadPdfjs, type PDFDocumentProxy, type RenderTask } from "@/lib/pdfjs-client";

const pdfCache = new Map<string, Promise<PDFDocumentProxy>>();

function loadPdf(url: string) {
  let cached = pdfCache.get(url);
  if (!cached) {
    cached = loadPdfjs().then(async (pdfjs) => {
      const task = pdfjs.getDocument({ url, withCredentials: true });
      try {
        return await task.promise;
      } catch (error) {
        // Free the worker the failed load started, or every retry adds one.
        void task.destroy();
        throw error;
      }
    });
    pdfCache.set(url, cached);
    // A failed load is not cached, so the next mount tries again.
    cached.catch(() => pdfCache.delete(url));
  }
  return cached;
}

function isRenderCancelled(error: unknown) {
  return error instanceof Error && error.name === "RenderingCancelledException";
}

export type PdfPageMeasuredSize = {
  page: number;
  width: number;
  height: number;
};

export function PdfPageCanvas({
  url,
  pageNumber,
  className = "",
  onPageMeasured,
}: {
  url: string;
  pageNumber: number;
  className?: string;
  onPageMeasured?: (size: PdfPageMeasuredSize) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const onPageMeasuredRef = useRef(onPageMeasured);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  // Until the first paint the page is a white box, which on a slow phone
  // looks like a document with nothing in it. Resizes repaint without
  // bringing the spinner back.
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    onPageMeasuredRef.current = onPageMeasured;
  }, [onPageMeasured]);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setSize((current) => {
        if (
          Math.abs(current.width - rect.width) < 0.1 &&
          Math.abs(current.height - rect.height) < 0.1
        ) {
          return current;
        }
        return {
          width: rect.width,
          height: rect.height,
        };
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!url || !pageNumber || size.width <= 0 || size.height <= 0) return;
    let cancelled = false;

    async function renderPage() {
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      setFailed(false);

      try {
        const pdf = await loadPdf(url);
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        onPageMeasuredRef.current?.({
          page: pageNumber,
          width: baseViewport.width,
          height: baseViewport.height,
        });
        const scale = Math.min(
          size.width / baseViewport.width,
          size.height / baseViewport.height,
        );
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;

        const outputScale = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
        context.clearRect(0, 0, viewport.width, viewport.height);

        const task = page.render({ canvasContext: context, viewport });
        renderTaskRef.current = task;
        await task.promise;
        if (renderTaskRef.current === task) {
          renderTaskRef.current = null;
        }
        if (!cancelled) setPainted(true);
      } catch (error) {
        if (!cancelled && !isRenderCancelled(error)) {
          setFailed(true);
        }
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
    };
  }, [url, pageNumber, size.width, size.height]);

  return (
    <div ref={wrapperRef} className={className} aria-hidden="true">
      <canvas ref={canvasRef} className="block h-full w-full bg-white" />
      {failed ? (
        <div className="absolute inset-0 flex items-center justify-center bg-white text-xs text-[var(--ink-soft)]">
          PDF 预览加载失败 · The PDF preview could not load
        </div>
      ) : !painted ? (
        <div className="absolute inset-0 flex items-center justify-center bg-white text-[var(--ink-soft)]">
          <BookingSpinner className="h-6 w-6" />
        </div>
      ) : null}
    </div>
  );
}

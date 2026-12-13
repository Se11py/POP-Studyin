// Browser-only helpers around pdf.js. Pages are rendered here so only small images ever leave the device.

export interface OpenPdf {
  numPages: number;
  /** Render a page so its longest edge is `maxEdge`, never above `maxPixels` in total (iOS caps canvas size). */
  render: (pageNumber: number, maxEdge: number, maxPixels?: number) => Promise<HTMLCanvasElement>;
  destroy: () => void;
}

export async function openPdf(file: File): Promise<OpenPdf> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  return {
    numPages: doc.numPages,
    async render(pageNumber, maxEdge, maxPixels = 14_000_000) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(maxEdge / Math.max(base.width, base.height), Math.sqrt(maxPixels / (base.width * base.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
      return canvas;
    },
    destroy() {
      void task.destroy();
    },
  };
}

export function toBlob(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob | null> {
  return new Promise((r) => canvas.toBlob(r, "image/jpeg", quality));
}

/** A smaller copy of a canvas, at most `maxEdge` on its longest side. */
export function downscale(src: HTMLCanvasElement, maxEdge: number): HTMLCanvasElement {
  const s = Math.min(1, maxEdge / Math.max(src.width, src.height));
  if (s === 1) return src;
  const out = document.createElement("canvas");
  out.width = Math.round(src.width * s);
  out.height = Math.round(src.height * s);
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

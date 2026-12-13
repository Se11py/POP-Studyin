// Browser-only: turn the model's rough diagram box on a rendered page into a clean diagram.
// Paper and grid lines become transparent, the ink keeps its true colour, and the box grows to
// take in whole strokes the model's box clipped. No network calls: everything runs on canvas pixels.

type RGB = [number, number, number];
export interface Box { x: number; y: number; w: number; h: number }

export interface CleanDiagram {
  /** Transparent PNG of just the ink. Null when cleaning would damage the image (see `reason`). */
  clean: Blob | null;
  /** Plain crop of the same (refined) area, kept so the student can fall back to it. */
  scan: Blob;
  reason?: "dark-paper" | "photo";
}

/** Most common light colour on the page: the paper. Sampled sparsely, from a small render is enough. */
export function paperColour(canvas: HTMLCanvasElement): RGB {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const bins = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4 * 5) {
    const k = ((data[i] >> 2) << 12) | ((data[i + 1] >> 2) << 6) | (data[i + 2] >> 2);
    bins.set(k, (bins.get(k) ?? 0) + 1);
  }
  let best = 0, key = 0;
  for (const [k, v] of bins) if (v > best) { best = v; key = k; }
  return [((key >> 12) & 63) * 4 + 2, ((key >> 6) & 63) * 4 + 2, (key & 63) * 4 + 2];
}

/** 0 = paper, 1 = ink. Dark or coloured marks count; faint neutral grey (grid lines, shadow) does not. */
function inkAlpha(P: RGB, r: number, g: number, b: number) {
  const d0 = P[0] - r, d1 = P[1] - g, d2 = P[2] - b;
  const dark = (d0 + d1 + d2) / 3;
  const chroma = Math.max(d0, d1, d2) - Math.min(d0, d1, d2);
  const a = Math.max((dark - 38) / 70, (chroma - 22) / 45);
  return a <= 0 ? 0 : a >= 1 ? 1 : a;
}

interface Refined {
  box: Box;
  /** True for page pixels that belong to one of the diagram's strokes. */
  keep: (x: number, y: number) => boolean;
}

/**
 * Split the ink around `box` (canvas pixels) into strokes, keep the strokes that belong to the diagram,
 * and tighten the box to them. A stroke belongs if most of it is inside the model's box (so a label the
 * box clipped still counts), it is not mostly inside one of the `exclude` boxes (text on the page that
 * was transcribed separately, such as an equation under the diagram), and no other diagram's box
 * (`rivals`) holds more of it.
 */
function refineBox(px: Uint8ClampedArray, W: number, H: number, P: RGB, box: Box, exclude: Box[], rivals: Box[]): Refined {
  const S = 4; // work on a coarse grid for speed
  const mx = Math.round(box.w * 0.25), my = Math.round(box.h * 0.25);
  const X0 = Math.max(0, box.x - mx), Y0 = Math.max(0, box.y - my);
  const X1 = Math.min(W, box.x + box.w + mx), Y1 = Math.min(H, box.y + box.h + my);
  const gw = Math.ceil((X1 - X0) / S), gh = Math.ceil((Y1 - Y0) / S);
  const ink = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    outer: for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
      const x = X0 + gx * S + dx, y = Y0 + gy * S + dy;
      if (x >= X1 || y >= Y1) continue;
      const i = (y * W + x) * 4;
      if (inkAlpha(P, px[i], px[i + 1], px[i + 2]) > 0.5) { ink[gy * gw + gx] = 1; break outer; }
    }
  }
  // Join the letters of one label and the gaps in one line into a single stroke group.
  const R = 3, dil = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (ink[y * gw + x])
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) dil[yy * gw + xx] = 1;
    }
  const within = (b: Box, gx: number, gy: number) => {
    const x = X0 + gx * S + S / 2, y = Y0 + gy * S + S / 2;
    return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  };
  const lab = new Int32Array(gw * gh).fill(-1);
  const kept = new Set<number>();
  let out: { minx: number; miny: number; maxx: number; maxy: number } | null = null;
  const stack: number[] = [];
  for (let s = 0; s < gw * gh; s++) {
    if (!dil[s] || lab[s] !== -1) continue;
    lab[s] = s; stack.push(s);
    let minx = Infinity, miny = Infinity, maxx = -1, maxy = -1, inside = 0, inText = 0, total = 0;
    const inRival = new Array<number>(rivals.length).fill(0);
    while (stack.length) {
      const c = stack.pop()!, cx = c % gw, cy = (c / gw) | 0;
      if (ink[c]) {
        total++;
        if (within(box, cx, cy)) inside++;
        if (exclude.some((b) => within(b, cx, cy))) inText++;
        for (let k = 0; k < rivals.length; k++) if (within(rivals[k], cx, cy)) inRival[k]++;
        if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
      }
      if (cx > 0 && dil[c - 1] && lab[c - 1] === -1) { lab[c - 1] = s; stack.push(c - 1); }
      if (cx < gw - 1 && dil[c + 1] && lab[c + 1] === -1) { lab[c + 1] = s; stack.push(c + 1); }
      if (cy > 0 && dil[c - gw] && lab[c - gw] === -1) { lab[c - gw] = s; stack.push(c - gw); }
      if (cy < gh - 1 && dil[c + gw] && lab[c + gw] === -1) { lab[c + gw] = s; stack.push(c + gw); }
    }
    if (!total || inside / total < 0.35 || inText / total >= 0.6 || inRival.some((n) => n > inside)) continue;
    kept.add(s);
    out = out
      ? { minx: Math.min(out.minx, minx), miny: Math.min(out.miny, miny), maxx: Math.max(out.maxx, maxx), maxy: Math.max(out.maxy, maxy) }
      : { minx, miny, maxx, maxy };
  }
  if (!out) return { box, keep: () => true };
  const pad = Math.round(Math.max(W, H) * 0.004);
  const x = Math.max(0, X0 + out.minx * S - pad), y = Math.max(0, Y0 + out.miny * S - pad);
  return {
    box: { x, y, w: Math.min(W, X0 + (out.maxx + 1) * S + pad) - x, h: Math.min(H, Y0 + (out.maxy + 1) * S + pad) - y },
    keep: (px0, py0) => {
      const gx = ((px0 - X0) / S) | 0, gy = ((py0 - Y0) / S) | 0;
      if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) return false;
      return kept.has(lab[gy * gw + gx]);
    },
  };
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));

/** Read a page's pixels once, then pass them to `extractDiagram` for every diagram on that page. */
export function pagePixels(page: HTMLCanvasElement) {
  return page.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, page.width, page.height).data;
}

/**
 * `page` is the high-resolution render and `px` its pixels (from `pagePixels`), `box` is the model's
 * box as fractions of the page, and `paper` is the page's paper colour (from `paperColour`).
 * `exclude` holds the boxes (fractions) of text the model transcribed on the same page, and `rivals`
 * the boxes of the page's other diagrams.
 */
export async function extractDiagram(page: HTMLCanvasElement, px: Uint8ClampedArray, box: Box, paper: RGB, exclude: Box[] = [], rivals: Box[] = []): Promise<CleanDiagram> {
  const W = page.width, H = page.height;
  const start: Box = { x: Math.round(box.x * W), y: Math.round(box.y * H), w: Math.round(box.w * W), h: Math.round(box.h * H) };
  const darkPaper = 0.3 * paper[0] + 0.59 * paper[1] + 0.11 * paper[2] < 150;
  const toPx = (b: Box): Box => ({ x: Math.round(b.x * W), y: Math.round(b.y * H), w: Math.round(b.w * W), h: Math.round(b.h * H) });
  const refined = darkPaper ? { box: start, keep: () => true } : refineBox(px, W, H, paper, start, exclude.map(toPx), rivals.map(toPx));
  const r = refined.box;

  const scanCanvas = document.createElement("canvas");
  scanCanvas.width = r.w; scanCanvas.height = r.h;
  scanCanvas.getContext("2d")!.drawImage(page, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const scan = await toBlob(scanCanvas, "image/jpeg", 0.9);
  if (darkPaper) return { clean: null, scan, reason: "dark-paper" };

  const out = new ImageData(r.w, r.h);
  const o = out.data;
  let inkPixels = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const i = ((r.y + y) * W + r.x + x) * 4, j = (y * r.w + x) * 4;
    const R0 = px[i], G0 = px[i + 1], B0 = px[i + 2];
    const a = inkAlpha(paper, R0, G0, B0);
    if (a === 0 || !refined.keep(r.x + x, r.y + y)) continue;
    if (a > 0.5) inkPixels++;
    // pixel = a*ink + (1-a)*paper, so ink = (pixel - (1-a)*paper) / a
    const un = (c: number, p: number) => Math.max(0, Math.min(255, (c - (1 - a) * p) / a));
    let R = un(R0, paper[0]), G = un(G0, paper[1]), B = un(B0, paper[2]);
    // Near-black ink becomes true black so it stays crisp.
    if (0.3 * R + 0.59 * G + 0.11 * B < 110 && Math.max(R, G, B) - Math.min(R, G, B) < 40) R = G = B = 17;
    o[j] = R; o[j + 1] = G; o[j + 2] = B; o[j + 3] = Math.round(a * 255);
  }
  // A photo or a filled-in figure is mostly "ink": removing the background would wreck it.
  if (inkPixels / (r.w * r.h) > 0.45) return { clean: null, scan, reason: "photo" };

  const cleanCanvas = document.createElement("canvas");
  cleanCanvas.width = r.w; cleanCanvas.height = r.h;
  cleanCanvas.getContext("2d")!.putImageData(out, 0, 0);
  return { clean: await toBlob(cleanCanvas, "image/png"), scan };
}

/** JPEG on white, at most `maxEdge` px, for sending a diagram to the redraw model (which takes JPEG). */
export async function flattenForModel(blob: Blob, maxEdge = 1400): Promise<{ jpg: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { jpg: await toBlob(c, "image/jpeg", 0.88), width: c.width, height: c.height };
}

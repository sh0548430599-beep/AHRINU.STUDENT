// Renders a teacher's PDF into per-page images and detects the table grid so the
// student can write only inside the empty left column.
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const WORKER_URL = "./assets/pdf-worker.min.mjs";

function groupRuns(list, tol = 3) {
  const out = [];
  let cur = [];
  for (const v of list) {
    if (cur.length && v - cur[cur.length - 1] <= tol) cur.push(v);
    else {
      if (cur.length) out.push(Math.round(cur.reduce((a, b) => a + b, 0) / cur.length));
      cur = [v];
    }
  }
  if (cur.length) out.push(Math.round(cur.reduce((a, b) => a + b, 0) / cur.length));
  return out;
}

function detectGrid(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h).data;
  const stepY = 2;
  const colCount = new Int32Array(w);
  for (let y = 0; y < h; y += stepY) {
    const off = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = off + x * 4;
      if (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2] < 190) colCount[x]++;
    }
  }
  const sampled = Math.ceil(h / stepY);
  const vCand = [];
  for (let x = 0; x < w; x++) if (colCount[x] > sampled * 0.35) vCand.push(x);
  const V = groupRuns(vCand);
  if (V.length < 2 || V[1] - V[0] < w * 0.1) return { rows: [], col: null };

  const x0 = V[0];
  const x1 = V[V.length - 1];
  const rowCount = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    const off = y * w * 4;
    for (let x = x0; x <= x1; x++) {
      const i = off + x * 4;
      if (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2] < 190) rowCount[y]++;
    }
  }
  const hCand = [];
  for (let y = 0; y < h; y++) if (rowCount[y] > (x1 - x0) * 0.5) hCand.push(y);
  const H = groupRuns(hCand);

  const bands = [];
  for (let i = 0; i < H.length - 1; i++) {
    if (H[i + 1] - H[i] > 18) bands.push([H[i], H[i + 1]]);
  }
  return { rows: bands, col: [V[0], V[1]] };
}

function bandTexts(textItems, viewport, band) {
  const out = [];
  for (const item of textItems) {
    if (!item.str || !item.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const y = tx[5];
    const x = tx[4];
    if (y >= band[0] && y <= band[1]) out.push({ x, y, str: item.str });
  }
  return out;
}

export async function renderPdf(file, opts = {}) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_URL;
  const targetWidth = opts.width || 1200;
  const data = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: targetWidth / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;

      const grid = detectGrid(ctx, canvas.width, canvas.height);
      const W = canvas.width;
      const H = canvas.height;

      let rows = grid.rows.map(([a, b]) => ({ y0: a / H, y1: b / H }));
      const col = grid.col
        ? [Math.max(0, (grid.col[0] + 4) / W), Math.min(1, (grid.col[1] - 4) / W)]
        : [0.065, 0.28];

      if (rows.length) {
        // Drop a leading column-header band (it holds the titles הפסוק / רש"י / הקושי / הביאור).
        const first = grid.rows[0];
        const texts = bandTexts((await page.getTextContent()).items, viewport, first);
        const joined = texts.map((t) => t.str).join(" ");
        if (/הביאור|הפסוק|הקושי/.test(joined)) rows = rows.slice(1);
      }

      pages.push({
        n,
        width: W,
        height: H,
        rows,
        col,
        dataUrl: canvas.toDataURL("image/jpeg", 0.62)
      });
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return pages;
}

window.workbookTools = { renderPdf };

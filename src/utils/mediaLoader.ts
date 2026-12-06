import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfTextItem } from '../types';

// 外部CDNを一切参照せず、ローカルバンドルされたワーカーを使用
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedPdfPage {
  dataUrl: string;
  aspectRatio: number;
  textItems: PdfTextItem[];
}

export interface ExtractedImagePage {
  dataUrl: string;
  aspectRatio: number;
}

export interface RenderedPdfPageBinary {
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  jpegBytes: Uint8Array;
}

const PDF_TEXT_LAYER_FONT_FAMILY =
  '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic UI", "Meiryo", system-ui, -apple-system, sans-serif';

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function canvasToOptimizedDataUrl(
  canvas: HTMLCanvasElement,
  quality = 0.88,
): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}

/**
 * 画像ファイル（PNG/JPG/WebP）を最適化された DataURL とアスペクト比に変換する
 */
export async function loadImageFileWithAspect(
  file: File,
  maxDimension = 1800,
): Promise<ExtractedImagePage> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error('画像ファイルの読み込みに失敗しました。'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('画像のデコードに失敗しました。'));
    el.src = rawDataUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const aspectRatio = round3(Math.max(1, w) / Math.max(1, h));

  if (w <= maxDimension && h <= maxDimension && file.size <= 1_200_000) {
    return { dataUrl: rawDataUrl, aspectRatio };
  }

  const ratio = Math.min(1, maxDimension / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * ratio));
  const targetH = Math.max(1, Math.round(h * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: rawDataUrl, aspectRatio };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return {
    dataUrl: canvasToOptimizedDataUrl(canvas, 0.88),
    aspectRatio,
  };
}

/**
 * 画像ファイル（PNG/JPG/WebP）を最適化された DataURL に変換する
 */
export async function loadImageFileToDataUrl(
  file: File,
  maxDimension = 1800,
): Promise<string> {
  return (await loadImageFileWithAspect(file, maxDimension)).dataUrl;
}

/**
 * PDF ページの TextContent をページ幅・高さに対する % 座標配列へ変換する
 */
function extractPdfPageTextItems(
  textContent: Awaited<
    ReturnType<pdfjsLib.PDFPageProxy['getTextContent']>
  >,
  baseVp: pdfjsLib.PageViewport,
  measureCtx: CanvasRenderingContext2D | null,
): PdfTextItem[] {
  const pageW = Math.max(1, baseVp.width);
  const pageH = Math.max(1, baseVp.height);
  const items: PdfTextItem[] = [];

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;

    if (rawItem.str === '') {
      if (rawItem.hasEOL && items.length > 0) {
        items[items.length - 1].hasEOL = true;
      }
      continue;
    }

    const tx = pdfjsLib.Util.transform(baseVp.transform, rawItem.transform);
    const style = textContent.styles[rawItem.fontName];
    const isVertical = Boolean(style?.vertical);

    let angleRad = Math.atan2(tx[1], tx[0]);
    if (isVertical) {
      angleRad += Math.PI / 2;
    }

    const fontHeight =
      Math.hypot(tx[2], tx[3]) ||
      Math.abs(rawItem.height) ||
      Math.hypot(tx[0], tx[1]) ||
      12;

    const ascentRatio =
      typeof style?.ascent === 'number' &&
      style.ascent > 0 &&
      style.ascent <= 1.2
        ? style.ascent
        : 0.85;
    const fontAscent = fontHeight * ascentRatio;

    const left =
      angleRad === 0 ? tx[4] : tx[4] + fontAscent * Math.sin(angleRad);
    const top =
      angleRad === 0 ? tx[5] - fontAscent : tx[5] - fontAscent * Math.cos(angleRad);

    const rawWidth = Math.abs(
      isVertical ? rawItem.height : rawItem.width,
    );
    const widthPx = rawWidth > 0 ? rawWidth : fontHeight * 0.5;

    let scaleX: number | undefined;
    if (
      measureCtx &&
      rawWidth > 0 &&
      fontHeight > 0 &&
      rawItem.str.trim().length > 0
    ) {
      const measuredPx = measureCtx.measureText(rawItem.str).width;
      if (measuredPx > 0) {
        const expectedRenderWidth = fontHeight * (measuredPx / 100);
        const ratio = rawWidth / expectedRenderWidth;
        if (Number.isFinite(ratio) && ratio > 0) {
          const clamped = Math.max(0.6, Math.min(1.6, ratio));
          if (Math.abs(clamped - 1) > 0.02) {
            scaleX = round3(clamped);
          }
        }
      }
    }

    const angleDeg =
      Math.abs(angleRad) > 0.005
        ? round3((angleRad * 180) / Math.PI)
        : undefined;

    items.push({
      str: rawItem.str,
      x: round3(Math.max(-2, Math.min(100, (left / pageW) * 100))),
      y: round3(Math.max(-2, Math.min(100, (top / pageH) * 100))),
      width: round3(Math.max(0.1, Math.min(100, (widthPx / pageW) * 100))),
      height: round3(Math.max(0.2, Math.min(100, (fontHeight / pageH) * 100))),
      fontSizeCqw: round3((fontHeight / pageW) * 100),
      scaleX,
      angleDeg,
      hasEOL: rawItem.hasEOL || undefined,
    });
  }

  return items;
}

/**
 * PDFファイルの全ページを画像 DataURL と透明テキスト選択用座標データへ変換する
 */
export async function convertPdfToPages(
  file: File,
  onProgress?: (current: number, total: number) => void,
): Promise<ExtractedPdfPage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    useSystemFonts: true,
    disableWorkerRendering: true,
  });

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (measureCtx) {
    measureCtx.font = `100px ${PDF_TEXT_LAYER_FONT_FAMILY}`;
  }

  try {
    const pdfDoc = await loadingTask.promise;
    const total = pdfDoc.numPages;
    const extractedPages: ExtractedPdfPage[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(
        2.3,
        Math.max(1.4, 1920 / Math.max(baseVp.width, baseVp.height, 1)),
      );
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas コンテキストの取得に失敗しました。');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const [, textContent] = await Promise.all([
        page.render({
          canvasContext: ctx,
          canvas,
          viewport,
        }).promise,
        page.getTextContent(),
      ]);

      const textItems = extractPdfPageTextItems(
        textContent,
        baseVp,
        measureCtx,
      );

      extractedPages.push({
        dataUrl: canvasToOptimizedDataUrl(canvas, 0.88),
        aspectRatio: round3(
          Math.max(1, baseVp.width) / Math.max(1, baseVp.height),
        ),
        textItems,
      });

      page.cleanup();
      onProgress?.(pageNum, total);
    }

    return extractedPages;
  } finally {
    void loadingTask.destroy();
  }
}

/**
 * 互換用：画像 DataURL の配列のみを返すラッパー
 */
export async function convertPdfToPageDataUrls(
  file: File,
  onProgress?: (current: number, total: number) => void,
): Promise<string[]> {
  const pages = await convertPdfToPages(file, onProgress);
  return pages.map((p) => p.dataUrl);
}

/**
 * PDFファイルの総ページ数のみを高速に取得する
 */
export async function getPdfPageCount(file: File): Promise<number> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    useSystemFonts: true,
    disableWorkerRendering: true,
  });
  try {
    const pdfDoc = await loadingTask.promise;
    return pdfDoc.numPages;
  } finally {
    void loadingTask.destroy();
  }
}

/**
 * PDFファイルを直接PDF結合出力用の高解像度JPEGバイト列＋ポイントサイズ配列へ変換する
 */
export async function renderPdfFileToJpegPages(
  file: File,
  onProgress?: (current: number, total: number) => void,
): Promise<RenderedPdfPageBinary[]> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    useSystemFonts: true,
    disableWorkerRendering: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const total = pdfDoc.numPages;
    const rendered: RenderedPdfPageBinary[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(
        2.3,
        Math.max(1.4, 1920 / Math.max(baseVp.width, baseVp.height, 1)),
      );
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas コンテキストの取得に失敗しました。');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        canvas,
        viewport,
      }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (res) => {
            if (res) resolve(res);
            else reject(new Error('PDFページの画像変換に失敗しました。'));
          },
          'image/jpeg',
          0.9,
        );
      });

      const widthPx = canvas.width;
      const heightPx = canvas.height;
      canvas.width = 0;
      canvas.height = 0;

      const jpegBytes = new Uint8Array(await blob.arrayBuffer());
      rendered.push({
        widthPx,
        heightPx,
        widthPt: Number(Math.max(1, baseVp.width).toFixed(2)),
        heightPt: Number(Math.max(1, baseVp.height).toFixed(2)),
        jpegBytes,
      });

      page.cleanup();
      onProgress?.(pageNum, total);
    }

    return rendered;
  } finally {
    void loadingTask.destroy();
  }
}

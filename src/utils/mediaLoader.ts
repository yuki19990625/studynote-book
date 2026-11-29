import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// 外部CDNを一切参照せず、ローカルバンドルされたワーカーを使用
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
 * 画像ファイル（PNG/JPG/WebP）を最適化された DataURL に変換する
 */
export async function loadImageFileToDataUrl(
  file: File,
  maxDimension = 1800,
): Promise<string> {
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

  if (w <= maxDimension && h <= maxDimension && file.size <= 1_200_000) {
    return rawDataUrl;
  }

  const ratio = Math.min(1, maxDimension / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * ratio));
  const targetH = Math.max(1, Math.round(h * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvasToOptimizedDataUrl(canvas, 0.88);
}

/**
 * PDFファイルの全ページをローカルワーカーで高精細画像 DataURL の配列へ変換する
 */
export async function convertPdfToPageDataUrls(
  file: File,
  onProgress?: (current: number, total: number) => void,
): Promise<string[]> {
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
    const dataUrls: string[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(
        2.3,
        Math.max(1.4, 1650 / Math.max(baseVp.width, baseVp.height, 1)),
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

      dataUrls.push(canvasToOptimizedDataUrl(canvas, 0.88));
      page.cleanup();
      onProgress?.(pageNum, total);
    }

    return dataUrls;
  } finally {
    void loadingTask.destroy();
  }
}

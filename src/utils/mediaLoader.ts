import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { MediaMask } from '../types';

// 外部CDNを一切参照せず、Viteバンドル同梱のローカルワーカーを設定
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfThumbnailItem {
  pageNumber: number;
  thumbDataUrl: string;
}

export interface LoadedPdfSession {
  fileName: string;
  pageCount: number;
  thumbnails: PdfThumbnailItem[];
  renderPagesHighRes: (
    pageNumbers: number[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<Array<{ pageNumber: number; mimeType: string; dataUrl: string }>>;
  destroy: () => void;
}

/**
 * Canvas を適切な画像 DataURL に変換（WebP優先、非対応環境はPNGへフォールバック）
 */
function canvasToOptimizedDataUrl(
  canvas: HTMLCanvasElement,
  quality = 0.88,
): { mimeType: string; dataUrl: string } {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return { mimeType: 'image/webp', dataUrl: webp };
  }
  const png = canvas.toDataURL('image/png');
  return { mimeType: 'image/png', dataUrl: png };
}

/**
 * 画像ファイル（PNG/JPG/WebP）を読み込み、過大な解像度の場合は長辺 1800px 以内に収めて DataURL 化する
 */
export async function loadImageFileAsDataUrl(
  file: File,
  maxDimension = 1800,
): Promise<{ mimeType: string; dataUrl: string }> {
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
    el.onerror = () => reject(new Error('画像データのデコードに失敗しました。'));
    el.src = rawDataUrl;
  });

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  if (width <= maxDimension && height <= maxDimension && file.size <= 1_200_000) {
    return {
      mimeType: file.type || 'image/png',
      dataUrl: rawDataUrl,
    };
  }

  const ratio = Math.min(1, maxDimension / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * ratio));
  const targetH = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { mimeType: file.type || 'image/png', dataUrl: rawDataUrl };
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvasToOptimizedDataUrl(canvas, 0.88);
}

/**
 * PDFファイルをローカル同梱の pdfjs-dist で開き、サムネイル一覧と高解像度ページ変換関数を返す
 */
export async function openPdfForImport(file: File): Promise<LoadedPdfSession> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    disableWorkerRendering: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const thumbnails: PdfThumbnailItem[] = [];

  // サムネイル生成（最大30ページまでは即時サムネイル化、それ以降は軽量スケール）
  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const thumbScale = Math.min(0.6, 260 / Math.max(baseViewport.width, 1));
    const viewport = page.getViewport({ scale: thumbScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvasContext: ctx,
        canvas,
        viewport,
      }).promise;
    }

    thumbnails.push({
      pageNumber: pageNum,
      thumbDataUrl: canvas.toDataURL('image/jpeg', 0.75),
    });
    page.cleanup();
  }

  return {
    fileName: file.name,
    pageCount,
    thumbnails,
    renderPagesHighRes: async (pageNumbers, onProgress) => {
      const sorted = [...pageNumbers].sort((a, b) => a - b);
      const results: Array<{
        pageNumber: number;
        mimeType: string;
        dataUrl: string;
      }> = [];

      for (let i = 0; i < sorted.length; i++) {
        const pageNum = sorted[i];
        const page = await pdfDoc.getPage(pageNum);
        const baseVp = page.getViewport({ scale: 1 });
        // 長辺 1650px 程度になる鮮明なスケールを算出
        const idealScale = Math.min(
          2.4,
          Math.max(1.4, 1650 / Math.max(baseVp.width, baseVp.height, 1)),
        );
        const viewport = page.getViewport({ scale: idealScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas コンテキストの初期化に失敗しました。');
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          canvas,
          viewport,
        }).promise;

        const encoded = canvasToOptimizedDataUrl(canvas, 0.88);
        results.push({
          pageNumber: pageNum,
          mimeType: encoded.mimeType,
          dataUrl: encoded.dataUrl,
        });

        page.cleanup();
        onProgress?.(i + 1, sorted.length);
      }

      return results;
    },
    destroy: () => {
      void loadingTask.destroy();
    },
  };
}

/**
 * 図表暗記をすぐ体験できるサンプル図解画像と初期マスクを生成する
 */
export function generateSampleDiagramData(): {
  mimeType: string;
  dataUrl: string;
  masks: MediaMask[];
} {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d')!;

  // 背景
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 960, 540);

  // 外枠カード
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(28, 24, 904, 492, 20);
  ctx.fill();
  ctx.stroke();

  // タイトル
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('図解：植物細胞のつくりと主な細胞小器官', 56, 72);

  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText(
    '暗記モードで色付きマスクをタップしてめくり、手書きペンで矢印やメモを書き込めます',
    56,
    102,
  );

  // 細胞壁（外側の緑枠）
  ctx.fillStyle = '#dcfce7';
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(80, 140, 440, 330, 44);
  ctx.fill();
  ctx.stroke();

  // 細胞膜（内側枠）
  ctx.fillStyle = '#fefce8';
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(102, 162, 396, 286, 32);
  ctx.fill();
  ctx.stroke();

  // 液胞
  ctx.fillStyle = '#e0f2fe';
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(275, 195, 190, 210, 42);
  ctx.fill();
  ctx.stroke();

  // 核
  ctx.fillStyle = '#fae8ff';
  ctx.strokeStyle = '#9333ea';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(195, 255, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 葉緑体 (2つ)
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.ellipse(175, 375, 36, 20, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(240, 408, 32, 18, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // ミトコンドリア
  ctx.fillStyle = '#fb7185';
  ctx.beginPath();
  ctx.ellipse(165, 325, 26, 14, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // 引き出し線とラベルボックス（右側）
  const labels = [
    { fromX: 195, fromY: 255, boxY: 155, title: '① 核（染色体を含む）', sub: '遺伝情報DNAを保持' },
    { fromX: 370, fromY: 280, boxY: 245, title: '② 液胞（発達した袋）', sub: '細胞液を貯蔵・浸透圧調節' },
    { fromX: 175, fromY: 375, boxY: 335, title: '③ 葉緑体（光合成の場）', sub: '光エネルギーで有機物合成' },
    { fromX: 84, fromY: 420, boxY: 425, title: '④ 細胞壁（セルロース）', sub: '植物細胞を保護・支持' },
  ];

  labels.forEach((item) => {
    // 引き出し線
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(item.fromX, item.fromY);
    ctx.lineTo(565, item.boxY + 26);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(item.fromX, item.fromY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // ラベルカード
    ctx.fillStyle = '#f1f5f9';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(565, item.boxY, 325, 64, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(item.title, 582, item.boxY + 28);

    ctx.fillStyle = '#475569';
    ctx.font = '14px sans-serif';
    ctx.fillText(item.sub, 582, item.boxY + 51);
  });

  const encoded = canvasToOptimizedDataUrl(canvas, 0.92);

  const masks: MediaMask[] = [
    {
      id: 'sample_mask_1',
      x: 59.5,
      y: 29.2,
      width: 28.5,
      height: 6.2,
      color: 'red',
      label: '① 核',
    },
    {
      id: 'sample_mask_2',
      x: 59.5,
      y: 45.8,
      width: 28.5,
      height: 6.2,
      color: 'blue',
      label: '② 液胞',
    },
    {
      id: 'sample_mask_3',
      x: 59.5,
      y: 62.5,
      width: 28.5,
      height: 6.2,
      color: 'red',
      label: '③ 葉緑体',
    },
    {
      id: 'sample_mask_4',
      x: 59.5,
      y: 79.2,
      width: 28.5,
      height: 6.2,
      color: 'green',
      label: '④ 細胞壁',
    },
  ];

  return {
    mimeType: encoded.mimeType,
    dataUrl: encoded.dataUrl,
    masks,
  };
}

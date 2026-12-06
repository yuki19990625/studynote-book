import {
  drawInkStroke,
  resolveSheetAspectRatio,
  TAPE_PALETTE,
} from '../features/notebook/PageSheetCanvas';
import {
  PAGE_BASE_HEIGHT,
  PAGE_BASE_WIDTH,
  type NotebookPage,
  type PaperTemplate,
  type TapeColor,
  type TapePrintMode,
} from '../types';
import { renderPdfFileToJpegPages } from './mediaLoader';

export interface ExportNotebookPdfResult {
  blob: Blob;
  file: File;
  fileName: string;
  pageCount: number;
}

export interface EncodedPdfPage {
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  jpegBytes: Uint8Array;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('背景画像の読み込みに失敗しました'));
    img.src = src;
  });
}

function calcContainRectPx(
  sheetWidth: number,
  sheetHeight: number,
  aspectRatio: number | undefined,
  sheetAspect: number,
): { x: number; y: number; w: number; h: number } {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    return { x: 0, y: 0, w: sheetWidth, h: sheetHeight };
  }
  if (Math.abs(aspectRatio - sheetAspect) < 0.002) {
    return { x: 0, y: 0, w: sheetWidth, h: sheetHeight };
  }
  if (aspectRatio >= sheetAspect) {
    const h = sheetHeight * (sheetAspect / aspectRatio);
    return { x: 0, y: (sheetHeight - h) / 2, w: sheetWidth, h };
  }
  const w = sheetWidth * (aspectRatio / sheetAspect);
  return { x: (sheetWidth - w) / 2, y: 0, w, h: sheetHeight };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawTemplateLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  template: PaperTemplate,
) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (template === 'blank') return;

  if (template === 'ruled') {
    const ruledTop = 0.072 * width;
    const ruledStep = 0.038 * width;
    const marginX = 0.056 * width;
    const bottomY = height - 0.056 * width;
    const lineW = Math.max(1, width / 900);

    // 最上段の開始ライン (.paper-ruled-lines box-shadow: inset 0 0.18cqw 0 0 #cbd5e1)
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(marginX, ruledTop, width - marginX * 2, Math.max(1.5, 0.0018 * width));

    ctx.fillStyle = '#e2e8f0';
    for (let y = ruledTop + ruledStep; y <= bottomY + 0.5; y += ruledStep) {
      ctx.fillRect(marginX, y - lineW, width - marginX * 2, lineW);
    }
    return;
  }

  // 方眼 (grid): 1000x1414 空間で 25px 間隔
  const stepX = (25 / PAGE_BASE_WIDTH) * width;
  const stepY = (25 / PAGE_BASE_HEIGHT) * height;
  ctx.strokeStyle = '#e8eef5';
  ctx.lineWidth = Math.max(1, (1.2 / PAGE_BASE_WIDTH) * width);
  ctx.beginPath();
  for (let x = 0; x <= width + 0.5; x += stepX) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = 0; y <= height + 0.5; y += stepY) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
}

function findAncestorMarkBg(node: Element | null, root: HTMLElement): string | null {
  let curr: Element | null = node;
  while (curr && curr !== root.parentElement) {
    if (curr.tagName === 'MARK') {
      const bg = window.getComputedStyle(curr).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        return bg;
      }
      return 'rgba(254, 240, 138, 0.85)';
    }
    if (curr !== root) {
      const bg = window.getComputedStyle(curr).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        return bg;
      }
    }
    if (curr === root) break;
    curr = curr.parentElement;
  }
  return null;
}

function hasAncestorUnderline(node: Element | null, root: HTMLElement): boolean {
  let curr: Element | null = node;
  while (curr) {
    if (curr.tagName === 'U') return true;
    const dec = window.getComputedStyle(curr).textDecorationLine;
    if (dec && dec.includes('underline')) return true;
    if (curr === root) break;
    curr = curr.parentElement;
  }
  return false;
}

function getNonEmptyRects(range: Range): DOMRect[] {
  const raw = Array.from(range.getClientRects());
  return raw.filter((r) => r.width > 0.2 && r.height > 0.5);
}

/**
 * テキストノードを視覚行ごとに分割し、折り返し後の各行の文字列とDOMRectを返す
 */
function extractTextLineRuns(
  textNode: Text,
): Array<{ text: string; rect: DOMRect }> {
  const fullText = textNode.nodeValue ?? '';
  if (!fullText || !fullText.replace(/\u200b/g, '').trim()) return [];

  const range = document.createRange();
  range.selectNodeContents(textNode);
  const allRects = getNonEmptyRects(range);
  if (allRects.length === 0) return [];
  if (allRects.length === 1) {
    return [{ text: fullText, rect: allRects[0] }];
  }

  const runs: Array<{ text: string; rect: DOMRect }> = [];
  let start = 0;
  const len = fullText.length;

  while (start < len) {
    // 改行・制御文字をスキップ
    while (start < len && fullText[start] === '\n') {
      start++;
    }
    if (start >= len) break;

    let lo = start + 1;
    let hi = len;
    let bestEnd = start + 1;
    let bestRect: DOMRect | null = null;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      range.setStart(textNode, start);
      range.setEnd(textNode, mid);
      const rects = getNonEmptyRects(range);
      if (rects.length <= 1) {
        bestEnd = mid;
        if (rects.length === 1) bestRect = rects[0];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (!bestRect) {
      range.setStart(textNode, start);
      range.setEnd(textNode, bestEnd);
      const rects = getNonEmptyRects(range);
      bestRect = rects[0] ?? null;
    }

    const slice = fullText.slice(start, bestEnd);
    if (bestRect && slice.replace(/\u200b/g, '').length > 0) {
      runs.push({ text: slice, rect: bestRect });
    }
    start = bestEnd;
  }

  return runs;
}

function drawDomTextLayerToCanvas(
  ctx: CanvasRenderingContext2D,
  sheetEl: HTMLElement,
  layerEl: HTMLElement,
  canvasWidth: number,
  canvasHeight: number,
) {
  const sheetRect = sheetEl.getBoundingClientRect();
  if (sheetRect.width <= 0 || sheetRect.height <= 0) return;

  const sx = canvasWidth / sheetRect.width;
  const sy = canvasHeight / sheetRect.height;

  // h1 の下線（box-shadow: inset 0 -0.2cqw 0 0 #94a3b8）
  layerEl.querySelectorAll('h1').forEach((h1) => {
    const r = h1.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const barH = Math.max(1.5, 0.002 * canvasWidth);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(
      (r.left - sheetRect.left) * sx,
      (r.bottom - sheetRect.top) * sy - barH,
      r.width * sx,
      barH,
    );
  });

  // 箇条書き（ul / ol）のマーカー描画
  layerEl.querySelectorAll('li').forEach((li) => {
    const liRect = li.getBoundingClientRect();
    if (liRect.width <= 0 || liRect.height <= 0) return;
    const parentList = li.parentElement;
    const isOrdered = parentList?.tagName === 'OL';
    const cs = window.getComputedStyle(li);
    const fontSizePx = Math.max(6, parseFloat(cs.fontSize || '14') * sy);
    const lineHeightPx =
      parseFloat(cs.lineHeight || '') * sy || fontSizePx * 1.4;
    const centerY = (liRect.top - sheetRect.top) * sy + lineHeightPx / 2;
    const markerX = (liRect.left - sheetRect.left) * sx - fontSizePx * 0.9;

    ctx.save();
    ctx.fillStyle = cs.color || '#0f172a';
    ctx.font = `${cs.fontWeight} ${fontSizePx}px ${cs.fontFamily}`;
    ctx.textBaseline = 'middle';
    if (isOrdered && parentList) {
      const siblings = Array.from(parentList.children).filter(
        (el) => el.tagName === 'LI',
      );
      const index = siblings.indexOf(li) + 1;
      ctx.fillText(`${index}.`, markerX - fontSizePx * 0.35, centerY);
    } else {
      ctx.beginPath();
      ctx.arc(markerX + fontSizePx * 0.25, centerY, Math.max(1.8, fontSizePx * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // テキストノード走査
  const walker = document.createTreeWalker(layerEl, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const parentEl = textNode.parentElement;
    if (parentEl && textNode.nodeValue && textNode.nodeValue.trim().length > 0) {
      const cs = window.getComputedStyle(parentEl);
      if (cs.visibility !== 'hidden' && cs.display !== 'none') {
        const fontSizePx = Math.max(4, parseFloat(cs.fontSize || '14') * sy);
        const fontWeight = cs.fontWeight || '400';
        const fontStyle = cs.fontStyle || 'normal';
        const fontFamily =
          cs.fontFamily ||
          '"Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif';
        const markBg = findAncestorMarkBg(parentEl, layerEl);
        const isUnderlined = hasAncestorUnderline(parentEl, layerEl);

        const runs = extractTextLineRuns(textNode);
        for (const run of runs) {
          const drawText = run.text.replace(/\u200b/g, '');
          if (!drawText) continue;

          const x = (run.rect.left - sheetRect.left) * sx;
          const y = (run.rect.top - sheetRect.top) * sy;
          const w = run.rect.width * sx;
          const h = run.rect.height * sy;

          if (markBg) {
            ctx.fillStyle = markBg;
            ctx.fillRect(x, y, w, h);
          }

          ctx.save();
          ctx.fillStyle = cs.color || '#0f172a';
          ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${fontFamily}`;
          ctx.textBaseline = 'middle';
          ctx.fillText(drawText, x, y + h / 2);

          if (isUnderlined) {
            const underY = y + h - Math.max(1, fontSizePx * 0.1);
            ctx.strokeStyle = cs.color || '#0f172a';
            ctx.lineWidth = Math.max(1, fontSizePx * 0.07);
            ctx.beginPath();
            ctx.moveTo(x, underY);
            ctx.lineTo(x + w, underY);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }
    node = walker.nextNode();
  }
}

function drawTextBoxesFallback(
  ctx: CanvasRenderingContext2D,
  page: NotebookPage,
  width: number,
  height: number,
) {
  for (const tb of page.textBoxes) {
    if (!tb.text.trim()) continue;
    const x = (tb.x / 100) * width;
    const y = (tb.y / 100) * height;
    const maxW = (tb.width / 100) * width;
    const fontSize = (tb.fontSize / PAGE_BASE_WIDTH) * width;
    const lineHeight = fontSize * 1.42;

    ctx.save();
    ctx.fillStyle = tb.color || '#0f172a';
    ctx.font = `500 ${fontSize}px "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif`;
    ctx.textBaseline = 'top';

    const paragraphs = tb.text.split('\n');
    let currY = y;
    for (const para of paragraphs) {
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (line && ctx.measureText(test).width > maxW) {
          ctx.fillText(line, x, currY);
          currY += lineHeight;
          line = ch;
        } else {
          line = test;
        }
      }
      ctx.fillText(line, x, currY);
      currY += lineHeight;
    }
    ctx.restore();
  }
}

function drawStampsLayer(
  ctx: CanvasRenderingContext2D,
  page: NotebookPage,
  width: number,
  height: number,
) {
  const stamps = page.stamps ?? [];
  for (const stamp of stamps) {
    const cx = (stamp.x / 100) * width;
    const cy = (stamp.y / 100) * height;
    const boxSize = (stamp.size / 100) * width;
    const s = boxSize / 100;

    ctx.save();
    ctx.strokeStyle = stamp.color;
    ctx.lineWidth = Math.max(2, 11 * s);
    ctx.lineCap = 'round';

    if (stamp.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, 37 * s, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 30 * s, cy - 30 * s);
      ctx.lineTo(cx + 30 * s, cy + 30 * s);
      ctx.moveTo(cx + 30 * s, cy - 30 * s);
      ctx.lineTo(cx - 30 * s, cy + 30 * s);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawTapesLayer(
  ctx: CanvasRenderingContext2D,
  page: NotebookPage,
  width: number,
  height: number,
  printMode: TapePrintMode,
) {
  if (printMode === 'revealed') return;

  for (const tape of page.tapes) {
    const x = (tape.x / 100) * width;
    const y = (tape.y / 100) * height;
    const w = (tape.width / 100) * width;
    const h = (tape.height / 100) * height;

    if (printMode === 'blank_box') {
      ctx.save();
      drawRoundedRectPath(ctx, x, y, w, h, Math.max(2, width * 0.0025));
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(1.5, width * 0.002);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const safeColor: TapeColor =
      tape.color === 'yellow' || tape.color === 'red' || tape.color === 'blue'
        ? tape.color
        : 'yellow';
    const palette = TAPE_PALETTE[safeColor];
    const radius = Math.max(3, width * 0.004);

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);

    if (tape.isRevealed) {
      ctx.fillStyle = palette.peeledBg;
      ctx.fill();
      ctx.setLineDash([width * 0.005, width * 0.004]);
      ctx.strokeStyle = palette.peeledBorder;
      ctx.lineWidth = Math.max(1.5, width * 0.0018);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = palette.solidBg;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      const stripeW = Math.max(4, width * 0.007);
      const pitch = stripeW * 2;
      ctx.lineWidth = stripeW;
      ctx.beginPath();
      for (let d = -h; d < w + h; d += pitch) {
        ctx.moveTo(x + d, y + h);
        ctx.lineTo(x + d + h, y);
      }
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = palette.solidBorder;
      ctx.lineWidth = Math.max(1.5, width * 0.0018);
      ctx.stroke();
    }
    ctx.restore();
  }
}

async function renderPageToJpeg(
  page: NotebookPage,
  printMode: TapePrintMode,
): Promise<EncodedPdfPage> {
  const sheetAspect = resolveSheetAspectRatio(page);
  const isLandscape = sheetAspect > 1.05;

  // ~200 DPI 相当（鮮明さとiPadメモリ上限の両立）
  const widthPx = isLandscape ? 2200 : 1600;
  const heightPx = Math.round(widthPx / sheetAspect);

  const widthPt = isLandscape ? 841.89 : 595.28;
  const heightPt = Number((widthPt / sheetAspect).toFixed(2));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('PDF用キャンバスの初期化に失敗しました');
  }

  // ① 用紙背景
  drawTemplateLayer(ctx, widthPx, heightPx, page.template);

  // ② PDF / 画像背景
  if (page.backgroundDataUrl) {
    const img = await loadImageElement(page.backgroundDataUrl);
    const box = calcContainRectPx(
      widthPx,
      heightPx,
      page.backgroundAspectRatio,
      sheetAspect,
    );
    ctx.drawImage(img, box.x, box.y, box.w, box.h);
  }

  // ③ Word本文 ＋ 自由配置テキストボックス
  const sheetEl = document.querySelector<HTMLElement>(
    `[data-sheet-page-id="${page.id}"]`,
  );
  if (sheetEl) {
    if (!page.backgroundDataUrl) {
      const wordLayer = sheetEl.querySelector<HTMLElement>('.word-doc-layer');
      if (wordLayer) {
        drawDomTextLayerToCanvas(ctx, sheetEl, wordLayer, widthPx, heightPx);
      }
    }
    const textBoxLayers = sheetEl.querySelectorAll<HTMLElement>(
      '.floating-textbox-content',
    );
    textBoxLayers.forEach((boxEl) => {
      drawDomTextLayerToCanvas(ctx, sheetEl, boxEl, widthPx, heightPx);
    });
  } else if (page.textBoxes.length > 0) {
    drawTextBoxesFallback(ctx, page, widthPx, heightPx);
  }

  // ④ 手書きインク（multiply 合成）
  if (page.strokes.length > 0) {
    const inkCanvas = document.createElement('canvas');
    inkCanvas.width = widthPx;
    inkCanvas.height = heightPx;
    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      const scaleX = widthPx / PAGE_BASE_WIDTH;
      const scaleY = heightPx / PAGE_BASE_HEIGHT;
      for (const stroke of page.strokes) {
        drawInkStroke(inkCtx, stroke, scaleX, scaleY, false);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(inkCanvas, 0, 0);
      ctx.restore();
    }
    inkCanvas.width = 0;
    inkCanvas.height = 0;
  }

  // ⑤ ○・×スタンプ
  drawStampsLayer(ctx, page, widthPx, heightPx);

  // ⑥ マスキングテープ
  drawTapesLayer(ctx, page, widthPx, heightPx, printMode);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('ページの画像エンコードに失敗しました'));
      },
      'image/jpeg',
      0.9,
    );
  });

  // 即座にCanvasメモリ解放
  canvas.width = 0;
  canvas.height = 0;

  const jpegBytes = new Uint8Array(await blob.arrayBuffer());
  return {
    widthPx,
    heightPx,
    widthPt,
    heightPt,
    jpegBytes,
  };
}

/**
 * 複数ページのJPEGストリームから標準PDF 1.4バイナリを構築する
 */
export function buildPdfFromJpegPages(pages: EncodedPdfPage[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteLength += bytes.length;
  };
  const pushAscii = (text: string) => {
    pushBytes(encoder.encode(text));
  };

  // ヘッダ + バイナリ識別コメント
  pushAscii('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const totalObjects = 2 + pages.length * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  const kidRefs = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');

  // 1: Catalog
  offsets[1] = byteLength;
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets[2] = byteLength;
  pushAscii(
    `2 0 obj\n<< /Type /Pages /Kids [ ${kidRefs} ] /Count ${pages.length} >>\nendobj\n`,
  );

  // 各ページ (Page / Contents / Image XObject)
  pages.forEach((p, idx) => {
    const pageObjId = 3 + idx * 3;
    const contentObjId = pageObjId + 1;
    const imageObjId = pageObjId + 2;

    const wPt = p.widthPt.toFixed(2);
    const hPt = p.heightPt.toFixed(2);

    offsets[pageObjId] = byteLength;
    pushAscii(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${wPt} ${hPt} ] /Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );

    const contentStream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(contentStream);
    offsets[contentObjId] = byteLength;
    pushAscii(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`,
    );
    pushBytes(contentBytes);
    pushAscii('\nendstream\nendobj\n');

    offsets[imageObjId] = byteLength;
    pushAscii(
      `${imageObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(p.jpegBytes);
    pushAscii('\nendstream\nendobj\n');
  });

  // xref テーブル
  const xrefOffset = byteLength;
  pushAscii(`xref\n0 ${totalObjects + 1}\n`);
  pushAscii('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id++) {
    const offStr = String(offsets[id]).padStart(10, '0');
    pushAscii(`${offStr} 00000 n \n`);
  }

  pushAscii(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

function sanitizePdfBaseName(title: string): string {
  return (
    title
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim() || 'StudyNote'
  );
}

function buildPdfFileName(
  notebookTitle: string,
  printMode: TapePrintMode,
  selectionPageCount?: number,
): string {
  const safeBase = sanitizePdfBaseName(notebookTitle);
  const modeSuffix =
    printMode === 'blank_box'
      ? '_問題用紙'
      : printMode === 'revealed'
        ? '_解答シート'
        : '';
  const selSuffix =
    typeof selectionPageCount === 'number' && selectionPageCount > 0
      ? `_選択${selectionPageCount}P`
      : '';
  return `${safeBase}${selSuffix}${modeSuffix}.pdf`;
}

export async function exportNotebookToPdf({
  notebookTitle,
  pages,
  printMode,
  isPartialSelection = false,
}: {
  notebookTitle: string;
  pages: NotebookPage[];
  printMode: TapePrintMode;
  isPartialSelection?: boolean;
}): Promise<ExportNotebookPdfResult> {
  if (pages.length === 0) {
    throw new Error('出力するページがありません');
  }

  const encodedPages: EncodedPdfPage[] = [];
  for (const page of pages) {
    encodedPages.push(await renderPageToJpeg(page, printMode));
  }

  const blob = buildPdfFromJpegPages(encodedPages);
  const fileName = buildPdfFileName(
    notebookTitle,
    printMode,
    isPartialSelection ? encodedPages.length : undefined,
  );
  const file = new File([blob], fileName, { type: 'application/pdf' });

  return {
    blob,
    file,
    fileName,
    pageCount: encodedPages.length,
  };
}

/**
 * 複数のPDFファイルを順番に結合して1つのPDFファイルを生成する
 */
export async function mergePdfFilesToPdf({
  files,
  outputTitle,
  onProgress,
}: {
  files: File[];
  outputTitle: string;
  onProgress?: (
    fileIndex: number,
    totalFiles: number,
    pageNum: number,
    totalPages: number,
  ) => void;
}): Promise<ExportNotebookPdfResult> {
  if (files.length === 0) {
    throw new Error('結合するPDFファイルを選択してください');
  }

  const allPages: EncodedPdfPage[] = [];
  for (let i = 0; i < files.length; i++) {
    const rendered = await renderPdfFileToJpegPages(files[i], (curr, total) => {
      onProgress?.(i + 1, files.length, curr, total);
    });
    allPages.push(...rendered);
  }

  if (allPages.length === 0) {
    throw new Error('結合できるページが見つかりませんでした');
  }

  const blob = buildPdfFromJpegPages(allPages);
  const fileName = `${sanitizePdfBaseName(outputTitle)}_結合.pdf`;
  const file = new File([blob], fileName, { type: 'application/pdf' });

  return {
    blob,
    file,
    fileName,
    pageCount: allPages.length,
  };
}

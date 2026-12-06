import { GripHorizontal, Minus, Plus, Trash2 } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { makeId } from '../../db/database';
import {
  PAGE_BASE_HEIGHT,
  PAGE_BASE_WIDTH,
  type ActiveTool,
  type InkStroke,
  type MaskingTape,
  type NotebookPage,
  type PaperTemplate,
  type StampItem,
  type StampKind,
  type StrokePoint,
  type TapeColor,
  type TapePrintMode,
  type TextBoxItem,
} from '../../types';
import { sanitizeDocHtml } from '../../utils/docHtmlHelper';

function safeSetPointerCapture(el: Element | null, pointerId: number): void {
  if (!el) return;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // 合成イベントや既に解除済みのポインターIDは無視
  }
}

function safeReleasePointerCapture(el: Element | null, pointerId: number): void {
  if (!el) return;
  try {
    if (el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // ignore
  }
}

type SafariTouch = Touch & { touchType?: string };

function hasStylusTouch(e: TouchEvent): boolean {
  for (let i = 0; i < e.touches.length; i++) {
    if ((e.touches[i] as SafariTouch).touchType === 'stylus') return true;
  }
  for (let i = 0; i < e.changedTouches.length; i++) {
    if ((e.changedTouches[i] as SafariTouch).touchType === 'stylus') return true;
  }
  return false;
}

export const TAPE_PALETTE: Record<
  TapeColor,
  {
    label: string;
    swatch: string;
    solidBg: string;
    solidBorder: string;
    peeledBg: string;
    peeledBorder: string;
  }
> = {
  yellow: {
    label: '黄',
    swatch: '#facc15',
    solidBg: '#fbbf24',
    solidBorder: '#d97706',
    peeledBg: 'rgba(251, 191, 36, 0.16)',
    peeledBorder: 'rgba(217, 119, 6, 0.65)',
  },
  red: {
    label: '赤',
    swatch: '#f43f5e',
    solidBg: '#f43f5e',
    solidBorder: '#e11d48',
    peeledBg: 'rgba(244, 63, 94, 0.14)',
    peeledBorder: 'rgba(225, 29, 72, 0.65)',
  },
  blue: {
    label: '青',
    swatch: '#3b82f6',
    solidBg: '#3b82f6',
    solidBorder: '#2563eb',
    peeledBg: 'rgba(59, 130, 246, 0.14)',
    peeledBorder: 'rgba(37, 99, 235, 0.65)',
  },
};

export const TEXT_COLOR_PRESETS = [
  { value: '#0f172a', label: '黒' },
  { value: '#dc2626', label: '赤' },
  { value: '#2563eb', label: '青' },
] as const;

export const TEXT_BOX_COLOR_PRESETS = [
  { value: '#0f172a', label: '黒' },
  { value: '#dc2626', label: '赤' },
  { value: '#2563eb', label: '青' },
  { value: '#059669', label: '緑' },
] as const;

const STAMP_MINI_COLOR_PRESETS = [
  { value: '#ef4444', label: '赤' },
  { value: '#2563eb', label: '青' },
  { value: '#16a34a', label: '緑' },
  { value: '#0f172a', label: '黒' },
] as const;

/**
 * どの画面幅・ズームでもテキスト行と1pxもズレない用紙テンプレート背景
 */
export function PaperTemplateLayer({ template }: { template: PaperTemplate }) {
  if (template === 'blank') {
    return (
      <div className="absolute inset-0 z-[1] bg-white pointer-events-none" />
    );
  }

  if (template === 'ruled') {
    return (
      <div className="absolute inset-0 z-[1] bg-white pointer-events-none select-none">
        <div className="paper-ruled-lines" />
      </div>
    );
  }

  // grid (方眼: 25pxピッチ = 横40マス)
  return (
    <svg
      viewBox={`0 0 ${PAGE_BASE_WIDTH} ${PAGE_BASE_HEIGHT}`}
      preserveAspectRatio="none"
      className="absolute inset-0 z-[1] w-full h-full bg-white pointer-events-none select-none"
    >
      <defs>
        <pattern
          id="goodnotes-grid-25"
          width="25"
          height="25"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 25 0 L 0 0 0 25"
            fill="none"
            stroke="#e8eef5"
            strokeWidth="1.2"
          />
        </pattern>
      </defs>
      <rect width="1000" height="1414" fill="url(#goodnotes-grid-25)" />
    </svg>
  );
}

/** サムネイル・本棚カード用の軽量CSSスタイルヘルパー */
export function getPaperBackgroundStyle(
  template: PaperTemplate,
): React.CSSProperties {
  if (template === 'ruled') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'linear-gradient(to bottom, transparent 15px, #e2e8f0 15px, #e2e8f0 16px)',
      backgroundSize: '100% 16px',
    };
  }
  if (template === 'grid') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'linear-gradient(to right, #edf2f7 1px, transparent 1px), linear-gradient(to bottom, #edf2f7 1px, transparent 1px)',
      backgroundSize: '14px 14px',
    };
  }
  return { backgroundColor: '#ffffff' };
}

/** 旧 0..1 座標と新 0..1000 / 0..1414 基準座標の両方を正規化して扱う */
function toBaseCoords(pt: StrokePoint): { bx: number; by: number } {
  if (pt.x <= 1.001 && pt.y <= 1.001) {
    return {
      bx: pt.x * PAGE_BASE_WIDTH,
      by: pt.y * PAGE_BASE_HEIGHT,
    };
  }
  return { bx: pt.x, by: pt.y };
}

/** 点(px, py) と 線分(ax, ay)-(bx, by) の距離二乗を返す */
function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
  if (l2 === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  let t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = ax + t * (bx - ax);
  const projY = ay + t * (by - ay);
  return (px - projX) ** 2 + (py - projY) ** 2;
}

/** 消しゴム点(ex, ey, radius) がストロークに接触しているか判定（ページ縦横比を補正して見た目の真円一致） */
function doesEraserHitStroke(
  stroke: InkStroke,
  ex: number,
  ey: number,
  radiusBase: number,
  yScaleRatio = 1,
): boolean {
  if (stroke.points.length === 0) return false;
  const hitR = radiusBase + stroke.width * 0.6;
  const hitRSq = hitR * hitR;
  const eyScaled = ey * yScaleRatio;

  if (stroke.points.length === 1) {
    const p0 = toBaseCoords(stroke.points[0]);
    return (ex - p0.bx) ** 2 + (eyScaled - p0.by * yScaleRatio) ** 2 <= hitRSq;
  }

  for (let i = 0; i < stroke.points.length - 1; i++) {
    const a = toBaseCoords(stroke.points[i]);
    const b = toBaseCoords(stroke.points[i + 1]);
    if (
      distToSegmentSq(
        ex,
        eyScaled,
        a.bx,
        a.by * yScaleRatio,
        b.bx,
        b.by * yScaleRatio,
      ) <= hitRSq
    ) {
      return true;
    }
  }
  return false;
}

export function drawInkStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  scaleX: number,
  scaleY: number,
  dimmed = false,
) {
  if (stroke.points.length === 0 || stroke.tool === 'eraser') return;

  const isHighlighter = stroke.tool === 'highlighter';
  const lineW = (isHighlighter ? stroke.width * 3.2 : stroke.width) * scaleX;

  ctx.save();
  ctx.lineCap = isHighlighter ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, lineW);
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = dimmed ? 0.18 : isHighlighter ? 0.38 : 1.0;

  if (stroke.points.length === 1) {
    const { bx, by } = toBaseCoords(stroke.points[0]);
    ctx.beginPath();
    ctx.arc(
      bx * scaleX,
      by * scaleY,
      Math.max(1.5, lineW / 2),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const p0 = toBaseCoords(stroke.points[0]);
  ctx.moveTo(p0.bx * scaleX, p0.by * scaleY);

  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = toBaseCoords(stroke.points[i]);
    const next = toBaseCoords(stroke.points[i + 1]);
    const midX = ((curr.bx + next.bx) / 2) * scaleX;
    const midY = ((curr.by + next.by) / 2) * scaleY;
    ctx.quadraticCurveTo(curr.bx * scaleX, curr.by * scaleY, midX, midY);
  }

  const last = toBaseCoords(stroke.points[stroke.points.length - 1]);
  ctx.lineTo(last.bx * scaleX, last.by * scaleY);
  ctx.stroke();
  ctx.restore();
}

export interface PageSheetCanvasProps {
  page: NotebookPage;
  pageNumber: number;
  activeTool: ActiveTool;
  penColor: string;
  penWidth: number;
  highlighterColor: string;
  highlighterWidth: number;
  tapeColor: TapeColor;
  stampKind: StampKind;
  stampColor: string;
  stampSize: number;
  textBoxDefaultColor: string;
  textBoxDefaultSize: number;
  requestedFocusTextBoxId?: string | null;
  onClearRequestedFocusTextBox?: () => void;
  fingerScrollOnly: boolean;
  printMode?: TapePrintMode | null;
  onFocusPage?: (pageId: string) => void;
  onSelectionChangeInEditor?: () => void;
  onCommitPageChange: (
    pageId: string,
    updater: (prev: NotebookPage) => NotebookPage,
  ) => void;
}

type TapeDragState =
  | {
      kind: 'create';
      pointerId: number;
      startX: number;
      startY: number;
      currX: number;
      currY: number;
    }
  | {
      kind: 'move';
      pointerId: number;
      tapeId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      w: number;
      h: number;
      initialSnapshot: MaskingTape[];
      hasMoved: boolean;
    }
  | {
      kind: 'resize';
      pointerId: number;
      tapeId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      initialSnapshot: MaskingTape[];
      hasMoved: boolean;
    };

type TextDragState = {
  kind: 'move' | 'resize_w';
  pointerId: number;
  textId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  initialSnapshot: TextBoxItem[];
  hasMoved: boolean;
};

type StampDragState = {
  pointerId: number;
  stampId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  initialSnapshot: StampItem[];
  hasMoved: boolean;
};

export function clampPct(n: number): number {
  return Number(Math.max(0, Math.min(100, n)).toFixed(2));
}

function syncEditorEmptyFlag(el: HTMLDivElement) {
  const plain = (el.textContent ?? '').replace(/\u200b/g, '').trim();
  el.setAttribute('data-empty', plain.length === 0 ? 'true' : 'false');
}

export const DEFAULT_SHEET_ASPECT = PAGE_BASE_WIDTH / PAGE_BASE_HEIGHT;

export function resolveSheetAspectRatio(
  page?: Pick<NotebookPage, 'backgroundDataUrl' | 'backgroundAspectRatio'>,
): number {
  const ar = page?.backgroundAspectRatio;
  if (page?.backgroundDataUrl && ar && Number.isFinite(ar) && ar > 0) {
    return Math.max(0.4, Math.min(2.6, ar));
  }
  return DEFAULT_SHEET_ASPECT;
}

export function isLandscapeSheet(
  page?: Pick<NotebookPage, 'backgroundDataUrl' | 'backgroundAspectRatio'>,
): boolean {
  return resolveSheetAspectRatio(page) > 1.05;
}

function calcContainBoxStyle(
  aspectRatio?: number,
  sheetAspect: number = DEFAULT_SHEET_ASPECT,
): React.CSSProperties | null {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    return null;
  }
  if (Math.abs(aspectRatio - sheetAspect) < 0.002) {
    return {
      left: '0%',
      top: '0%',
      width: '100%',
      height: '100%',
    };
  }
  if (aspectRatio >= sheetAspect) {
    const heightPct = (sheetAspect / aspectRatio) * 100;
    const topPct = (100 - heightPct) / 2;
    return {
      left: '0%',
      top: `${topPct.toFixed(3)}%`,
      width: '100%',
      height: `${heightPct.toFixed(3)}%`,
    };
  }
  const widthPct = (aspectRatio / sheetAspect) * 100;
  const leftPct = (100 - widthPct) / 2;
  return {
    left: `${leftPct.toFixed(3)}%`,
    top: '0%',
    width: `${widthPct.toFixed(3)}%`,
    height: '100%',
  };
}

interface FloatingTextBoxItemProps {
  textBox: TextBoxItem;
  isBoxEditable: boolean;
  fingerScrollOnly: boolean;
  isSelected: boolean;
  shouldAutoFocus: boolean;
  isDraggingThisBox: boolean;
  onAutoFocused: () => void;
  onSelect: () => void;
  onCommitText: (textBoxId: string, nextText: string) => void;
  onDelete: (textBoxId: string) => void;
  onChangeFontSize: (textBoxId: string, delta: number) => void;
  onChangeColor: (textBoxId: string, color: string) => void;
  onStartMove: (
    e: ReactPointerEvent<HTMLButtonElement>,
    tb: TextBoxItem,
  ) => void;
  onStartResizeWidth: (
    e: ReactPointerEvent<HTMLDivElement>,
    tb: TextBoxItem,
  ) => void;
}

function FloatingTextBoxItem({
  textBox,
  isBoxEditable,
  fingerScrollOnly,
  isSelected,
  shouldAutoFocus,
  isDraggingThisBox,
  onAutoFocused,
  onSelect,
  onCommitText,
  onDelete,
  onChangeFontSize,
  onChangeColor,
  onStartMove,
  onStartResizeWidth,
}: FloatingTextBoxItemProps) {
  const boxEditorRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedTextRef = useRef<string>('');
  const isComposingRef = useRef<boolean>(false);
  const suppressBlurDeleteRef = useRef<boolean>(false);
  const lastBoxPointerTypeRef = useRef<string | null>(null);
  const rejectedTouchFocusRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const boxIdRef = useRef<string | null>(null);

  const markMiniBarInteraction = (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    suppressBlurDeleteRef.current = true;
    window.setTimeout(() => {
      suppressBlurDeleteRef.current = false;
    }, 350);
  };

  const syncBoxEmpty = (el: HTMLDivElement) => {
    const plain = (el.innerText ?? '').replace(/\u200b/g, '').trim();
    el.setAttribute('data-empty', plain.length === 0 ? 'true' : 'false');
  };

  const flushBoxText = useCallback(
    (deleteIfEmpty: boolean) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const el = boxEditorRef.current;
      if (!el) return;
      syncBoxEmpty(el);
      const raw = (el.innerText ?? '').replace(/\u200b/g, '');
      const cleaned = raw.replace(/\r\n/g, '\n');

      if (
        deleteIfEmpty &&
        cleaned.trim() === '' &&
        !isDraggingThisBox &&
        !suppressBlurDeleteRef.current
      ) {
        onDelete(textBox.id);
        return;
      }

      if (cleaned !== lastCommittedTextRef.current) {
        lastCommittedTextRef.current = cleaned;
        onCommitText(textBox.id, cleaned);
      }
    },
    [textBox.id, isDraggingThisBox, onCommitText, onDelete],
  );

  // 初回マウント・ボックス切替・リロード後復元・Undo/Redo時のDOM同期（入力中カーソル位置を維持）
  useLayoutEffect(() => {
    const el = boxEditorRef.current;
    if (!el) return;

    const idChanged = boxIdRef.current !== textBox.id;
    if (idChanged) {
      boxIdRef.current = textBox.id;
      el.innerText = textBox.text;
      lastCommittedTextRef.current = textBox.text;
      syncBoxEmpty(el);
      return;
    }

    if (isComposingRef.current || saveTimerRef.current !== null) {
      return;
    }

    if (
      textBox.text !== lastCommittedTextRef.current ||
      (el.innerText === '' && textBox.text !== '')
    ) {
      el.innerText = textBox.text;
      lastCommittedTextRef.current = textBox.text;
      syncBoxEmpty(el);
    } else {
      syncBoxEmpty(el);
    }
  }, [textBox.id, textBox.text]);

  // ツール切替・アンマウント時に未保存テキストを確定
  useEffect(() => {
    if (!isBoxEditable) {
      flushBoxText(false);
      if (
        boxEditorRef.current &&
        document.activeElement === boxEditorRef.current
      ) {
        boxEditorRef.current.blur();
      }
    }
  }, [isBoxEditable, flushBoxText]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushBoxText(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [flushBoxText]);

  // 新規配置・ボタン挿入時の自動フォーカス
  useEffect(() => {
    if (!shouldAutoFocus || !isBoxEditable) return;
    const el = boxEditorRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      lastBoxPointerTypeRef.current = null;
      el.focus({ preventScroll: true });
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      onAutoFocused();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [shouldAutoFocus, isBoxEditable, onAutoFocused]);

  const scheduleBoxSave = () => {
    const el = boxEditorRef.current;
    if (!el) return;
    syncBoxEmpty(el);
    if (isComposingRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      flushBoxText(false);
    }, 220);
  };

  const handlePaste = (e: ReactClipboardEvent<HTMLDivElement>) => {
    if (!isBoxEditable) return;
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (plain) {
      document.execCommand('insertText', false, plain);
      scheduleBoxSave();
    }
  };

  const fontSizeCqw = Number(
    ((textBox.fontSize / PAGE_BASE_WIDTH) * 100).toFixed(3),
  );

  return (
    <div
      style={{
        left: `${textBox.x}%`,
        top: `${textBox.y}%`,
        width: `${textBox.width}%`,
      }}
      onPointerDown={(e) => {
        if (!isBoxEditable) return;
        lastBoxPointerTypeRef.current = e.pointerType;
        if (e.pointerType === 'touch' && fingerScrollOnly) return;
        e.stopPropagation();
        onSelect();
      }}
      className={`absolute ${
        isBoxEditable ? 'pointer-events-auto' : 'pointer-events-none'
      } ${isSelected ? 'z-30' : 'z-10'}`}
    >
      {/* 選択時のミニコントロールバー（position: absolute でフロー外配置し、文字位置が1pxも動かない） */}
      {isBoxEditable && isSelected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute left-0 ${
            textBox.y > 10 ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white shadow-lg text-xs select-none z-40 whitespace-nowrap no-print`}
        >
          <button
            type="button"
            title="ドラッグしてテキストを移動"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch' && fingerScrollOnly) return;
              markMiniBarInteraction(e);
              flushBoxText(false);
              onStartMove(e, textBox);
            }}
            className={`p-1.5 rounded hover:bg-slate-700 cursor-move text-slate-300 hover:text-white ${
              fingerScrollOnly ? 'touch-pan-x touch-pan-y' : 'touch-none'
            }`}
          >
            <GripHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="文字を小さく"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={markMiniBarInteraction}
            onClick={() => onChangeFontSize(textBox.id, -3)}
            className="p-1.5 rounded hover:bg-slate-700 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] px-0.5 tabular-nums">
            {textBox.fontSize}
          </span>
          <button
            type="button"
            title="文字を大きく"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={markMiniBarInteraction}
            onClick={() => onChangeFontSize(textBox.id, 3)}
            className="p-1.5 rounded hover:bg-slate-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-700 mx-0.5" />

          {TEXT_BOX_COLOR_PRESETS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={`文字色: ${c.label}`}
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={markMiniBarInteraction}
              onClick={() => onChangeColor(textBox.id, c.value)}
              style={{ backgroundColor: c.value }}
              className={`w-5 h-5 rounded-full border border-white/40 cursor-pointer ${
                textBox.color === c.value ? 'ring-2 ring-sky-400 scale-110' : ''
              }`}
            />
          ))}

          <span className="w-px h-4 bg-slate-700 mx-0.5" />

          <button
            type="button"
            title="テキストを削除"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={markMiniBarInteraction}
            onClick={() => onDelete(textBox.id)}
            className="p-1.5 rounded text-rose-400 hover:bg-rose-500/20 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 編集時と閲覧(暗記)時で同一DOM・同一CSS・cqw比例 */}
      <div
        ref={boxEditorRef}
        role="textbox"
        aria-multiline="true"
        aria-label="自由配置テキスト"
        contentEditable={isBoxEditable}
        suppressContentEditableWarning
        spellCheck={false}
        data-empty={textBox.text.trim().length === 0 ? 'true' : 'false'}
        data-placeholder="テキストを入力…"
        onFocus={() => {
          if (fingerScrollOnly && lastBoxPointerTypeRef.current === 'touch') {
            rejectedTouchFocusRef.current = true;
            boxEditorRef.current?.blur();
            return;
          }
          lastBoxPointerTypeRef.current = null;
          try {
            document.execCommand('defaultParagraphSeparator', false, 'div');
          } catch {
            // ignore
          }
          onSelect();
        }}
        onBlur={() => {
          lastBoxPointerTypeRef.current = null;
          if (rejectedTouchFocusRef.current) {
            rejectedTouchFocusRef.current = false;
            return;
          }
          flushBoxText(true);
        }}
        onInput={scheduleBoxSave}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
          scheduleBoxSave();
        }}
        onPaste={handlePaste}
        style={{
          fontSize: `${fontSizeCqw}cqw`,
          color: textBox.color,
          pointerEvents: isBoxEditable ? 'auto' : 'none',
          userSelect: isBoxEditable ? 'text' : 'none',
          WebkitUserSelect: isBoxEditable ? 'text' : 'none',
        }}
        className={`floating-textbox-content rounded-md ${
          isBoxEditable && isSelected
            ? 'ring-2 ring-sky-500 bg-white/80'
            : isBoxEditable
              ? 'ring-1 ring-slate-300/80 hover:ring-sky-400 bg-white/65'
              : ''
        }`}
      />

      {/* 右端の幅リサイズハンドル（フロー外配置・ズレゼロ・指でも掴みやすいタッチ領域） */}
      {isBoxEditable && isSelected && (
        <div
          title="ドラッグして横幅を調整"
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch' && fingerScrollOnly) return;
            markMiniBarInteraction(e);
            flushBoxText(false);
            onStartResizeWidth(e, textBox);
          }}
          className={`absolute -right-4 top-1/2 -translate-y-1/2 w-8 h-11 flex items-center justify-center cursor-ew-resize no-print ${
            fingerScrollOnly ? 'touch-pan-x touch-pan-y' : 'touch-none'
          }`}
        >
          <span className="w-3.5 h-8 rounded-full bg-sky-500 border-2 border-white shadow pointer-events-none" />
        </div>
      )}
    </div>
  );
}

export function PageSheetCanvas({
  page,
  pageNumber,
  activeTool,
  penColor,
  penWidth,
  highlighterColor,
  highlighterWidth,
  tapeColor,
  stampKind,
  stampColor,
  stampSize,
  textBoxDefaultColor,
  textBoxDefaultSize,
  requestedFocusTextBoxId,
  onClearRequestedFocusTextBox,
  fingerScrollOnly,
  printMode,
  onFocusPage,
  onSelectionChangeInEditor,
  onCommitPageChange,
}: PageSheetCanvasProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sheetWidth, setSheetWidth] = useState<number>(800);

  // 描画中・消去中のローカル一時状態（高速60fps描画後、pointerupで履歴付きDBコミット）
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activePointerTypeRef = useRef<string | null>(null);
  const activeSheetPointerTypeRef = useRef<string | null>(null);
  const lastSheetPointerTypeRef = useRef<string | null>(null);
  const erasingIdsRef = useRef<Set<string>>(new Set());
  const pendingPdfTapRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);
  const pendingStampTapRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{
    xPct: number;
    yPct: number;
  } | null>(null);
  const [isPointerCapturingInk, setIsPointerCapturingInk] = useState(false);

  // テープ＆自由配置テキストボックス＆スタンプのローカル状態
  const [liveTapes, setLiveTapes] = useState<MaskingTape[] | null>(null);
  const [tapeDrag, setTapeDrag] = useState<TapeDragState | null>(null);
  const [selectedTapeId, setSelectedTapeId] = useState<string | null>(null);

  const [liveTextBoxes, setLiveTextBoxes] = useState<TextBoxItem[] | null>(
    null,
  );
  const [textDrag, setTextDrag] = useState<TextDragState | null>(null);
  const [selectedTextBoxId, setSelectedTextBoxId] = useState<string | null>(
    null,
  );
  const [autoFocusTextBoxId, setAutoFocusTextBoxId] = useState<string | null>(
    null,
  );

  const [liveStamps, setLiveStamps] = useState<StampItem[] | null>(null);
  const [stampDrag, setStampDrag] = useState<StampDragState | null>(null);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);

  const effectiveTapes = liveTapes ?? page.tapes;
  const effectiveTextBoxes = liveTextBoxes ?? page.textBoxes;
  const effectiveStamps = liveStamps ?? page.stamps ?? [];

  const sheetAspect = resolveSheetAspectRatio(page);
  const yScaleRatio = PAGE_BASE_WIDTH / sheetAspect / PAGE_BASE_HEIGHT;

  const isTextTool = activeTool === 'text' && !printMode;
  const hasBackgroundMedia = Boolean(page.backgroundDataUrl);
  const isDocTextEditable = isTextTool && !hasBackgroundMedia;
  const isBoxTextEditable = isTextTool;
  const isPdfTextSelectable =
    activeTool === 'view' &&
    !printMode &&
    (page.pdfTextItems?.length ?? 0) > 0;
  const pdfBoxStyle = useMemo(
    () => calcContainBoxStyle(page.backgroundAspectRatio, sheetAspect),
    [page.backgroundAspectRatio, sheetAspect],
  );
  const isInkTool =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'eraser';

  // Word風ドキュメントHTML（自由配置テキストボックスは別レイヤーに描画するため重複統合しない）
  const resolvedDocHtml = useMemo(() => {
    return sanitizeDocHtml(page.docHtml ?? '');
  }, [page.docHtml]);

  const lastCommittedHtmlRef = useRef<string>(resolvedDocHtml);
  const isComposingRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const pageIdRef = useRef<string>(page.id);

  // 編集中のHTMLを即座にIndexedDBへ確定コミットするヘルパー
  const flushEditorToDb = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const el = editorRef.current;
    if (!el) return;
    syncEditorEmptyFlag(el);
    const cleaned = sanitizeDocHtml(el.innerHTML);
    if (cleaned !== lastCommittedHtmlRef.current) {
      lastCommittedHtmlRef.current = cleaned;
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        docHtml: cleaned,
      }));
    }
  }, [page.id, onCommitPageChange]);

  // 初回マウント・ページ切替・Undo/Redo時にDOMへ同期（タイピング中のカーソル飛びを完全防止）
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const pageChanged = pageIdRef.current !== page.id;
    if (pageChanged) {
      pageIdRef.current = page.id;
      el.innerHTML = resolvedDocHtml;
      lastCommittedHtmlRef.current = resolvedDocHtml;
      syncEditorEmptyFlag(el);
      return;
    }

    // 未確定キー入力中・日本語IME変換中はDOMを上書きしない
    if (isComposingRef.current || saveTimerRef.current !== null) {
      return;
    }

    // 初回描画時、またはUndo/Redo等でDB側のHTMLが変化した場合のみ反映
    if (
      resolvedDocHtml !== lastCommittedHtmlRef.current ||
      (el.innerHTML === '' && resolvedDocHtml !== '')
    ) {
      el.innerHTML = resolvedDocHtml;
      lastCommittedHtmlRef.current = resolvedDocHtml;
      syncEditorEmptyFlag(el);
    } else {
      syncEditorEmptyFlag(el);
    }
  }, [page.id, resolvedDocHtml]);

  // ツールを「ページ入力（Word風）」以外へ切り替えた瞬間・アンマウント・タブ非表示時に確実にDB保存＆キーボードを閉じる
  useEffect(() => {
    if (!isDocTextEditable) {
      flushEditorToDb();
      if (editorRef.current && document.activeElement === editorRef.current) {
        editorRef.current.blur();
      }
    }
  }, [isDocTextEditable, flushEditorToDb]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushEditorToDb();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushEditorToDb();
    };
  }, [flushEditorToDb]);

  // 親ツールバーからの書式変更後に即時保存を受け付けるカスタムイベント
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const onForceFlush = () => {
      flushEditorToDb();
    };
    el.addEventListener('studynote:flush', onForceFlush);
    return () => el.removeEventListener('studynote:flush', onForceFlush);
  }, [flushEditorToDb]);

  // シート幅のリアルタイム計測（ズーム変更時の高解像度Canvas再描画用）
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSheetWidth(rect.width);
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ツール切替時に選択枠をクリア
  useEffect(() => {
    if (activeTool !== 'tape') setSelectedTapeId(null);
    if (activeTool !== 'stamp') setSelectedStampId(null);
    if (activeTool !== 'text') {
      setSelectedTextBoxId(null);
      setAutoFocusTextBoxId(null);
    }
    pendingStampTapRef.current = null;
    lastSheetPointerTypeRef.current = null;
    setEraserCursor(null);
  }, [activeTool]);

  // ツールバーからの「＋ ボックス挿入」要求時に該当テキストボックスを選択状態にする
  useEffect(() => {
    if (
      requestedFocusTextBoxId &&
      page.textBoxes.some((tb) => tb.id === requestedFocusTextBoxId)
    ) {
      setSelectedTextBoxId(requestedFocusTextBoxId);
    }
  }, [requestedFocusTextBoxId, page.textBoxes]);

  // 選択中テープ・スタンプの Delete / Backspace キー削除
  useEffect(() => {
    if (activeTool === 'tape' && selectedTapeId) {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          const targetId = selectedTapeId;
          setSelectedTapeId(null);
          onCommitPageChange(page.id, (prev) => ({
            ...prev,
            tapes: prev.tapes.filter((t) => t.id !== targetId),
          }));
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
    if (activeTool === 'stamp' && selectedStampId) {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          const targetId = selectedStampId;
          setSelectedStampId(null);
          onCommitPageChange(page.id, (prev) => ({
            ...prev,
            stamps: (prev.stamps ?? []).filter((s) => s.id !== targetId),
          }));
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [activeTool, selectedTapeId, selectedStampId, page.id, onCommitPageChange]);

  // 高解像度 Canvas 描画（③手書きレイヤー）
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const scaleX = rect.width / PAGE_BASE_WIDTH;
    const scaleY = rect.height / PAGE_BASE_HEIGHT;

    for (const st of page.strokes) {
      const isMarkedForErase = erasingIdsRef.current.has(st.id);
      drawInkStroke(ctx, st, scaleX, scaleY, isMarkedForErase);
    }
    if (activeStrokeRef.current) {
      drawInkStroke(ctx, activeStrokeRef.current, scaleX, scaleY, false);
    }
  }, [page.strokes]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas, sheetWidth]);

  // 2本指ピンチ／スクロール開始時に、直前の1本指ストローク・テープ作成・PDFタップ誤爆を自動キャンセル（Apple Pencil使用中・スタイラス接地時は除外）
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      if (
        hasStylusTouch(e) ||
        activePointerTypeRef.current === 'pen' ||
        activeSheetPointerTypeRef.current === 'pen'
      ) {
        return;
      }
      pendingPdfTapRef.current = null;
      pendingStampTapRef.current = null;
      if (activeStrokeRef.current && activeStrokeRef.current.points.length <= 8) {
        activeStrokeRef.current = null;
        activePointerIdRef.current = null;
        activePointerTypeRef.current = null;
        setIsPointerCapturingInk(false);
        renderCanvas();
      }
      setTapeDrag((curr) => (curr?.kind === 'create' ? null : curr));
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    return () => el.removeEventListener('touchstart', onTouchStart);
  }, [renderCanvas]);

  // iPadOS Safariでtouch-action: pan-x pan-y時でもApple Pencil（スタイラス）描画中に画面スクロールしないよう抑止
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isInkTool) return;

    const handleTouchBlockScroll = (e: TouchEvent) => {
      const isStylus =
        hasStylusTouch(e) || activePointerTypeRef.current === 'pen';
      if (isStylus || (!fingerScrollOnly && e.touches.length === 1)) {
        if (e.cancelable) e.preventDefault();
      }
    };

    canvas.addEventListener('touchstart', handleTouchBlockScroll, {
      passive: false,
    });
    canvas.addEventListener('touchmove', handleTouchBlockScroll, {
      passive: false,
    });
    return () => {
      canvas.removeEventListener('touchstart', handleTouchBlockScroll);
      canvas.removeEventListener('touchmove', handleTouchBlockScroll);
    };
  }, [isInkTool, fingerScrollOnly]);

  // テープ・スタンプ・テキスト編集モード時もApple Pencil操作中は画面スクロールを抑止
  useEffect(() => {
    const sheet = sheetRef.current;
    if (
      !sheet ||
      (activeTool !== 'tape' &&
        activeTool !== 'stamp' &&
        activeTool !== 'text')
    ) {
      return;
    }

    const handleTouchBlockScroll = (e: TouchEvent) => {
      const isStylus =
        hasStylusTouch(e) || activeSheetPointerTypeRef.current === 'pen';
      if (activeTool === 'stamp' || activeTool === 'text') {
        if (isStylus) {
          if (e.cancelable) e.preventDefault();
        }
        return;
      }
      if (isStylus || (!fingerScrollOnly && e.touches.length === 1)) {
        if (e.cancelable) e.preventDefault();
      }
    };

    sheet.addEventListener('touchstart', handleTouchBlockScroll, {
      passive: false,
    });
    sheet.addEventListener('touchmove', handleTouchBlockScroll, {
      passive: false,
    });
    return () => {
      sheet.removeEventListener('touchstart', handleTouchBlockScroll);
      sheet.removeEventListener('touchmove', handleTouchBlockScroll);
    };
  }, [activeTool, fingerScrollOnly]);

  // ズーム後の実描画サイズ(getBoundingClientRect)から正確な%座標を算出
  const clientToPct = (clientX: number, clientY: number) => {
    const el = sheetRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      xPct: Math.max(
        0,
        Math.min(100, ((clientX - rect.left) / rect.width) * 100),
      ),
      yPct: Math.max(
        0,
        Math.min(100, ((clientY - rect.top) / rect.height) * 100),
      ),
    };
  };

  // ズーム後の実描画サイズから1000×1414基準のペン座標を算出
  const clientToBasePoint = (
    clientX: number,
    clientY: number,
    pressure?: number,
  ): StrokePoint | null => {
    const el = canvasRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const bx =
      Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) *
      PAGE_BASE_WIDTH;
    const by =
      Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)) *
      PAGE_BASE_HEIGHT;
    return {
      x: Number(bx.toFixed(1)),
      y: Number(by.toFixed(1)),
      pressure:
        pressure && pressure > 0 ? Number(pressure.toFixed(3)) : undefined,
    };
  };

  // --- Word風テキストレイヤー イベント処理 ---
  const scheduleEditorSave = () => {
    const el = editorRef.current;
    if (!el) return;
    syncEditorEmptyFlag(el);
    if (isComposingRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      flushEditorToDb();
    }, 220);
  };

  const handleEditorFocus = () => {
    if (fingerScrollOnly && lastSheetPointerTypeRef.current === 'touch') {
      editorRef.current?.blur();
      return;
    }
    setSelectedTextBoxId(null);
    onFocusPage?.(page.id);
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      // 未対応環境は無視
    }
  };

  const handleEditorPaste = (e: ReactClipboardEvent<HTMLDivElement>) => {
    if (!isDocTextEditable) return;
    e.preventDefault();
    const rawHtml = e.clipboardData.getData('text/html');
    const plainText = e.clipboardData.getData('text/plain');

    if (rawHtml && rawHtml.trim()) {
      const clean = sanitizeDocHtml(rawHtml);
      document.execCommand('insertHTML', false, clean);
    } else if (plainText) {
      document.execCommand('insertText', false, plainText);
    }
    scheduleEditorSave();
  };

  // --- ペン / 蛍光ペン / ストローク消しゴム Pointer Events ---
  const handleCanvasPointerDown = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (!isInkTool) return;
    if (e.pointerType !== 'pen' && !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // 指タッチ時のパームリジェクション（Apple Pencil優先設定ON時のみ指をスクロールへ譲る）
    if (e.pointerType === 'touch' && fingerScrollOnly) {
      return;
    }

    // 手のひら等による直前の極小タッチストローク中にApple Pencilが接地したらペンを優先開始
    if (
      e.pointerType === 'pen' &&
      activePointerTypeRef.current === 'touch' &&
      activeStrokeRef.current &&
      activeStrokeRef.current.points.length <= 8
    ) {
      if (activePointerIdRef.current !== null) {
        safeReleasePointerCapture(e.currentTarget, activePointerIdRef.current);
      }
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      activePointerTypeRef.current = null;
    }

    const pt = clientToBasePoint(e.clientX, e.clientY, e.pressure);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    activePointerIdRef.current = e.pointerId;
    activePointerTypeRef.current = e.pointerType;
    setIsPointerCapturingInk(true);
    onFocusPage?.(page.id);

    if (activeTool === 'eraser') {
      erasingIdsRef.current = new Set();
      setEraserCursor({
        xPct: (pt.x / PAGE_BASE_WIDTH) * 100,
        yPct: (pt.y / PAGE_BASE_HEIGHT) * 100,
      });
      for (const st of page.strokes) {
        if (doesEraserHitStroke(st, pt.x, pt.y, 20, yScaleRatio)) {
          erasingIdsRef.current.add(st.id);
        }
      }
      renderCanvas();
      return;
    }

    activeStrokeRef.current = {
      id: makeId('stk'),
      tool: activeTool,
      color: activeTool === 'highlighter' ? highlighterColor : penColor,
      width: activeTool === 'highlighter' ? highlighterWidth : penWidth,
      points: [pt],
    };
    renderCanvas();
  };

  const handleCanvasPointerMove = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const pt = clientToBasePoint(e.clientX, e.clientY, e.pressure);
    if (!pt) return;

    e.preventDefault();

    if (activeTool === 'eraser') {
      setEraserCursor({
        xPct: (pt.x / PAGE_BASE_WIDTH) * 100,
        yPct: (pt.y / PAGE_BASE_HEIGHT) * 100,
      });
      let added = false;
      for (const st of page.strokes) {
        if (
          !erasingIdsRef.current.has(st.id) &&
          doesEraserHitStroke(st, pt.x, pt.y, 20, yScaleRatio)
        ) {
          erasingIdsRef.current.add(st.id);
          added = true;
        }
      }
      if (added) renderCanvas();
      return;
    }

    if (!activeStrokeRef.current) return;
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, (pt.y - prev.y) * yScaleRatio) >= 1.5) {
      pts.push(pt);
      renderCanvas();
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    safeReleasePointerCapture(e.currentTarget, e.pointerId);

    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    setIsPointerCapturingInk(false);
    setEraserCursor(null);

    if (activeTool === 'eraser') {
      const toRemove = new Set(erasingIdsRef.current);
      erasingIdsRef.current.clear();
      if (toRemove.size > 0) {
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          strokes: prev.strokes.filter((s) => !toRemove.has(s.id)),
        }));
      } else {
        renderCanvas();
      }
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        strokes: [...prev.strokes, finished],
      }));
    } else {
      renderCanvas();
    }
  };

  const handleCanvasPointerCancel = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    safeReleasePointerCapture(e.currentTarget, e.pointerId);
    const canceledType = activePointerTypeRef.current;
    const partialStroke = activeStrokeRef.current;

    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    activeStrokeRef.current = null;
    erasingIdsRef.current.clear();
    setIsPointerCapturingInk(false);
    setEraserCursor(null);

    if (
      canceledType === 'pen' &&
      partialStroke &&
      partialStroke.points.length >= 4
    ) {
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        strokes: [...prev.strokes, partialStroke],
      }));
      return;
    }

    renderCanvas();
  };

  // --- 自由配置テキストボックス 操作ハンドラ ---
  const handleCommitTextBoxText = useCallback(
    (textBoxId: string, nextText: string) => {
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        textBoxes: prev.textBoxes.map((item) =>
          item.id === textBoxId ? { ...item, text: nextText } : item,
        ),
      }));
    },
    [page.id, onCommitPageChange],
  );

  const handleDeleteTextBox = useCallback(
    (textBoxId: string) => {
      setSelectedTextBoxId((curr) => (curr === textBoxId ? null : curr));
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        textBoxes: prev.textBoxes.filter((item) => item.id !== textBoxId),
      }));
    },
    [page.id, onCommitPageChange],
  );

  const handleChangeTextBoxFontSize = useCallback(
    (textBoxId: string, delta: number) => {
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        textBoxes: prev.textBoxes.map((item) =>
          item.id === textBoxId
            ? {
                ...item,
                fontSize: Math.max(12, Math.min(64, item.fontSize + delta)),
              }
            : item,
        ),
      }));
    },
    [page.id, onCommitPageChange],
  );

  const handleChangeTextBoxColor = useCallback(
    (textBoxId: string, color: string) => {
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        textBoxes: prev.textBoxes.map((item) =>
          item.id === textBoxId ? { ...item, color } : item,
        ),
      }));
    },
    [page.id, onCommitPageChange],
  );

  const handleStartMoveTextBox = (
    e: ReactPointerEvent<HTMLButtonElement>,
    tb: TextBoxItem,
  ) => {
    const pos = clientToPct(e.clientX, e.clientY);
    if (!pos) return;
    safeSetPointerCapture(sheetRef.current, e.pointerId);
    activeSheetPointerTypeRef.current = e.pointerType;
    setSelectedTextBoxId(tb.id);
    setTextDrag({
      kind: 'move',
      pointerId: e.pointerId,
      textId: tb.id,
      startX: pos.xPct,
      startY: pos.yPct,
      origX: tb.x,
      origY: tb.y,
      origW: tb.width,
      initialSnapshot: page.textBoxes,
      hasMoved: false,
    });
  };

  const handleStartResizeTextBox = (
    e: ReactPointerEvent<HTMLDivElement>,
    tb: TextBoxItem,
  ) => {
    const pos = clientToPct(e.clientX, e.clientY);
    if (!pos) return;
    safeSetPointerCapture(sheetRef.current, e.pointerId);
    activeSheetPointerTypeRef.current = e.pointerType;
    setSelectedTextBoxId(tb.id);
    setTextDrag({
      kind: 'resize_w',
      pointerId: e.pointerId,
      textId: tb.id,
      startX: pos.xPct,
      startY: pos.yPct,
      origX: tb.x,
      origY: tb.y,
      origW: tb.width,
      initialSnapshot: page.textBoxes,
      hasMoved: false,
    });
  };

  // --- シート上のマスキングテープ ＆ 自由テキストボックス 作成・移動・リサイズ ---
  const handleSheetPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'pen' && !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // 背景画像・PDFページ上でテキストツールを選んでいるときは、スクロール誤爆を防ぐためタップ完了時にボックス配置
    if (isTextTool && hasBackgroundMedia) {
      if (e.pointerType === 'touch' && fingerScrollOnly) return;
      pendingPdfTapRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
      };
      return;
    }

    // スタンプツール選択時はスクロール誤爆を防ぐためタップ完了時に○・×スタンプを押す
    if (activeTool === 'stamp') {
      if (e.pointerType === 'touch' && fingerScrollOnly) return;
      pendingStampTapRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
      };
      return;
    }

    // 暗記モードおよび通常ページのページ入力時はシート側のドラッグ処理を動かさない（ネイティブ選択や誤操作防止）
    if (activeTool !== 'tape') {
      return;
    }

    if (e.pointerType === 'touch' && fingerScrollOnly) return;
    const pos = clientToPct(e.clientX, e.clientY);
    if (!pos) return;
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    activeSheetPointerTypeRef.current = e.pointerType;
    onFocusPage?.(page.id);
    setSelectedTapeId(null);
    setTapeDrag({
      kind: 'create',
      pointerId: e.pointerId,
      startX: pos.xPct,
      startY: pos.yPct,
      currX: pos.xPct,
      currY: pos.yPct,
    });
  };

  const handleSheetPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      pendingPdfTapRef.current &&
      pendingPdfTapRef.current.pointerId === e.pointerId
    ) {
      const dist = Math.hypot(
        e.clientX - pendingPdfTapRef.current.startClientX,
        e.clientY - pendingPdfTapRef.current.startClientY,
      );
      if (dist > 12) {
        pendingPdfTapRef.current = null;
      }
    }

    if (
      pendingStampTapRef.current &&
      pendingStampTapRef.current.pointerId === e.pointerId
    ) {
      const dist = Math.hypot(
        e.clientX - pendingStampTapRef.current.startClientX,
        e.clientY - pendingStampTapRef.current.startClientY,
      );
      if (dist > 12) {
        pendingStampTapRef.current = null;
      }
    }

    if (stampDrag && stampDrag.pointerId === e.pointerId) {
      const pos = clientToPct(e.clientX, e.clientY);
      if (!pos) return;
      e.preventDefault();
      const dx = pos.xPct - stampDrag.startX;
      const dy = pos.yPct - stampDrag.startY;
      const nx = clampPct(Math.max(2, Math.min(98, stampDrag.origX + dx)));
      const ny = clampPct(Math.max(2, Math.min(98, stampDrag.origY + dy)));
      setStampDrag({ ...stampDrag, hasMoved: true });
      setLiveStamps(
        stampDrag.initialSnapshot.map((s) =>
          s.id === stampDrag.stampId ? { ...s, x: nx, y: ny } : s,
        ),
      );
      return;
    }

    if (tapeDrag && tapeDrag.pointerId === e.pointerId) {
      const pos = clientToPct(e.clientX, e.clientY);
      if (!pos) return;
      e.preventDefault();

      if (tapeDrag.kind === 'create') {
        setTapeDrag({ ...tapeDrag, currX: pos.xPct, currY: pos.yPct });
        return;
      }

      if (tapeDrag.kind === 'move') {
        const dx = pos.xPct - tapeDrag.startX;
        const dy = pos.yPct - tapeDrag.startY;
        const nx = clampPct(
          Math.max(0, Math.min(100 - tapeDrag.w, tapeDrag.origX + dx)),
        );
        const ny = clampPct(
          Math.max(0, Math.min(100 - tapeDrag.h, tapeDrag.origY + dy)),
        );
        setTapeDrag({ ...tapeDrag, hasMoved: true });
        setLiveTapes(
          tapeDrag.initialSnapshot.map((t) =>
            t.id === tapeDrag.tapeId ? { ...t, x: nx, y: ny } : t,
          ),
        );
        return;
      }

      if (tapeDrag.kind === 'resize') {
        const dx = pos.xPct - tapeDrag.startX;
        const dy = pos.yPct - tapeDrag.startY;
        const nw = clampPct(
          Math.max(3, Math.min(100 - tapeDrag.origX, tapeDrag.origW + dx)),
        );
        const nh = clampPct(
          Math.max(2, Math.min(100 - tapeDrag.origY, tapeDrag.origH + dy)),
        );
        setTapeDrag({ ...tapeDrag, hasMoved: true });
        setLiveTapes(
          tapeDrag.initialSnapshot.map((t) =>
            t.id === tapeDrag.tapeId ? { ...t, width: nw, height: nh } : t,
          ),
        );
      }
      return;
    }

    if (textDrag && textDrag.pointerId === e.pointerId) {
      const pos = clientToPct(e.clientX, e.clientY);
      if (!pos) return;
      e.preventDefault();

      if (textDrag.kind === 'move') {
        const dx = pos.xPct - textDrag.startX;
        const dy = pos.yPct - textDrag.startY;
        const nx = clampPct(
          Math.max(0, Math.min(100 - textDrag.origW, textDrag.origX + dx)),
        );
        const ny = clampPct(Math.max(0, Math.min(95, textDrag.origY + dy)));
        setTextDrag({ ...textDrag, hasMoved: true });
        setLiveTextBoxes(
          textDrag.initialSnapshot.map((tb) =>
            tb.id === textDrag.textId ? { ...tb, x: nx, y: ny } : tb,
          ),
        );
      } else {
        const dx = pos.xPct - textDrag.startX;
        const nw = clampPct(
          Math.max(15, Math.min(98 - textDrag.origX, textDrag.origW + dx)),
        );
        setTextDrag({ ...textDrag, hasMoved: true });
        setLiveTextBoxes(
          textDrag.initialSnapshot.map((tb) =>
            tb.id === textDrag.textId ? { ...tb, width: nw } : tb,
          ),
        );
      }
    }
  };

  const handleSheetPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      pendingStampTapRef.current &&
      pendingStampTapRef.current.pointerId === e.pointerId
    ) {
      pendingStampTapRef.current = null;
      const pos = clientToPct(e.clientX, e.clientY);
      if (pos && activeTool === 'stamp') {
        onFocusPage?.(page.id);
        const created: StampItem = {
          id: makeId('stp'),
          kind: stampKind,
          x: clampPct(Math.max(2, Math.min(98, pos.xPct))),
          y: clampPct(Math.max(2, Math.min(98, pos.yPct))),
          size: stampSize,
          color: stampColor,
        };
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          stamps: [...(prev.stamps ?? []), created],
        }));
        setSelectedStampId(created.id);
      }
      return;
    }

    if (stampDrag && stampDrag.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      activeSheetPointerTypeRef.current = null;
      if (stampDrag.hasMoved && liveStamps) {
        const finalStamps = liveStamps;
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          stamps: finalStamps,
        }));
      }
      setLiveStamps(null);
      setStampDrag(null);
      return;
    }

    if (
      pendingPdfTapRef.current &&
      pendingPdfTapRef.current.pointerId === e.pointerId
    ) {
      pendingPdfTapRef.current = null;
      const pos = clientToPct(e.clientX, e.clientY);
      if (pos && isTextTool && hasBackgroundMedia) {
        onFocusPage?.(page.id);
        const newX = clampPct(Math.min(76, Math.max(2, pos.xPct)));
        const newY = clampPct(Math.min(92, Math.max(2, pos.yPct)));
        const newTb: TextBoxItem = {
          id: makeId('tb'),
          x: newX,
          y: newY,
          width: clampPct(Math.min(58, Math.max(26, 96 - newX))),
          text: '',
          fontSize: textBoxDefaultSize,
          color: textBoxDefaultColor,
        };
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          textBoxes: [...prev.textBoxes, newTb],
        }));
        setSelectedTextBoxId(newTb.id);
        setAutoFocusTextBoxId(newTb.id);
      }
      return;
    }

    if (tapeDrag && tapeDrag.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      activeSheetPointerTypeRef.current = null;

      if (tapeDrag.kind === 'create') {
        const left = Math.min(tapeDrag.startX, tapeDrag.currX);
        const top = Math.min(tapeDrag.startY, tapeDrag.currY);
        const rawW = Math.abs(tapeDrag.currX - tapeDrag.startX);
        const rawH = Math.abs(tapeDrag.currY - tapeDrag.startY);

        if (rawW >= 2 || rawH >= 2) {
          const created: MaskingTape = {
            id: makeId('tape'),
            x: clampPct(left),
            y: clampPct(rawH < 2.0 ? Math.max(0, top - 1.5) : top),
            width: clampPct(Math.max(5, rawW)),
            height: clampPct(Math.max(3.0, rawH)),
            color: tapeColor,
            isRevealed: false,
          };
          onCommitPageChange(page.id, (prev) => ({
            ...prev,
            tapes: [...prev.tapes, created],
          }));
          setSelectedTapeId(created.id);
        }
      } else if (tapeDrag.hasMoved && liveTapes) {
        const finalTapes = liveTapes;
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          tapes: finalTapes,
        }));
      }

      setLiveTapes(null);
      setTapeDrag(null);
      return;
    }

    if (textDrag && textDrag.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      activeSheetPointerTypeRef.current = null;
      if (textDrag.hasMoved && liveTextBoxes) {
        const movedById = new Map(liveTextBoxes.map((b) => [b.id, b]));
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          textBoxes: prev.textBoxes.map((item) => {
            const moved = movedById.get(item.id);
            return moved
              ? { ...item, x: moved.x, y: moved.y, width: moved.width }
              : item;
          }),
        }));
      }
      setLiveTextBoxes(null);
      setTextDrag(null);
    }
  };

  const handleSheetPointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pendingPdfTapRef.current?.pointerId === e.pointerId) {
      pendingPdfTapRef.current = null;
    }
    if (pendingStampTapRef.current?.pointerId === e.pointerId) {
      pendingStampTapRef.current = null;
    }
    safeReleasePointerCapture(e.currentTarget, e.pointerId);
    if (stampDrag && stampDrag.pointerId === e.pointerId) {
      activeSheetPointerTypeRef.current = null;
      setLiveStamps(null);
      setStampDrag(null);
    }
    if (tapeDrag && tapeDrag.pointerId === e.pointerId) {
      activeSheetPointerTypeRef.current = null;
      setLiveTapes(null);
      setTapeDrag(null);
    }
    if (textDrag && textDrag.pointerId === e.pointerId) {
      activeSheetPointerTypeRef.current = null;
      setLiveTextBoxes(null);
      setTextDrag(null);
    }
  };

  return (
    <div
      ref={sheetRef}
      data-sheet-page-id={page.id}
      onPointerDownCapture={(e) => {
        lastSheetPointerTypeRef.current = e.pointerType;
      }}
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerUp}
      onPointerCancel={handleSheetPointerCancel}
      style={
        {
          aspectRatio: String(sheetAspect),
          '--sheet-aspect': String(sheetAspect),
          touchAction:
            activeTool === 'tape' && !fingerScrollOnly ? 'none' : 'pan-x pan-y',
        } as React.CSSProperties
      }
      className={`a4-sheet-container relative w-full bg-white rounded-[3px] shadow-[0_2px_20px_rgba(15,23,42,0.10)] border border-slate-200/90 overflow-hidden print:shadow-none print:border-none print:rounded-none ${
        isTextTool
          ? 'select-text cursor-text'
          : isPdfTextSelectable
            ? 'select-text'
            : activeTool === 'tape' || activeTool === 'stamp'
              ? 'select-none cursor-crosshair'
              : 'select-none'
      }`}
    >
      {/* ① 用紙背景レイヤー（白紙 / 罫線 / 方眼 ベクター背景 ＋ PDF / 画像背景） */}
      <PaperTemplateLayer template={page.template} />

      {page.backgroundDataUrl && (
        <img
          src={page.backgroundDataUrl}
          alt={`ページ ${pageNumber}`}
          draggable={false}
          style={pdfBoxStyle ?? undefined}
          className={
            pdfBoxStyle
              ? 'absolute z-[5] object-fill bg-white pointer-events-none select-none'
              : 'absolute inset-0 z-[5] w-full h-full object-contain bg-white pointer-events-none select-none'
          }
        />
      )}

      {/* ② Word風フルページテキストレイヤー（編集時と暗記モードで同一DOM・同一CSSにより1pxも動かない） */}
      <div
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label={`ページ ${pageNumber} 本文`}
        contentEditable={isDocTextEditable}
        suppressContentEditableWarning
        spellCheck={false}
        data-empty="true"
        data-placeholder={
          hasBackgroundMedia ? '' : 'ここをタップして文章を入力…'
        }
        onFocus={handleEditorFocus}
        onBlur={flushEditorToDb}
        onInput={scheduleEditorSave}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
          scheduleEditorSave();
        }}
        onKeyUp={onSelectionChangeInEditor}
        onMouseUp={onSelectionChangeInEditor}
        onPointerUp={onSelectionChangeInEditor}
        onPaste={handleEditorPaste}
        style={{
          pointerEvents: isDocTextEditable ? 'auto' : 'none',
          userSelect: isDocTextEditable ? 'text' : 'none',
          WebkitUserSelect: isDocTextEditable ? 'text' : 'none',
        }}
        className="word-doc-layer absolute inset-0 z-10"
      />

      {/* ②-B PDF透明テキスト選択レイヤー（暗記モード時のみドラッグ選択＆コピー可能） */}
      {page.pdfTextItems && page.pdfTextItems.length > 0 && !printMode && (
        <div
          aria-label={`ページ ${pageNumber} PDFテキスト`}
          style={{
            ...(pdfBoxStyle ?? {
              left: '0%',
              top: '0%',
              width: '100%',
              height: '100%',
            }),
            pointerEvents: isPdfTextSelectable ? 'auto' : 'none',
            userSelect: isPdfTextSelectable ? 'text' : 'none',
            WebkitUserSelect: isPdfTextSelectable ? 'text' : 'none',
          }}
          className="pdf-page-box pdf-text-layer absolute z-[15]"
        >
          {page.pdfTextItems.map((item, idx) => {
            const transforms: string[] = [];
            if (item.angleDeg) {
              transforms.push(`rotate(${item.angleDeg}deg)`);
            }
            if (item.scaleX) {
              transforms.push(`scaleX(${item.scaleX})`);
            }
            return (
              <Fragment key={idx}>
                <span
                  style={{
                    left: `${item.x}%`,
                    top: `${item.y}%`,
                    fontSize: `${item.fontSizeCqw}cqw`,
                    transform:
                      transforms.length > 0 ? transforms.join(' ') : undefined,
                  }}
                >
                  {item.str}
                </span>
                {item.hasEOL && <br role="presentation" />}
              </Fragment>
            );
          })}
        </div>
      )}

      {/* ②-C 自由配置テキストボックスレイヤー（cqw比例・同一DOMで編集⇔暗記でズレゼロ） */}
      {effectiveTextBoxes.length > 0 && (
        <div
          aria-label={`ページ ${pageNumber} 自由テキストボックス`}
          className="absolute inset-0 z-[18] pointer-events-none"
        >
          {effectiveTextBoxes.map((tb) => {
            const isSelected = isBoxTextEditable && selectedTextBoxId === tb.id;
            const shouldFocus =
              autoFocusTextBoxId === tb.id || requestedFocusTextBoxId === tb.id;
            return (
              <FloatingTextBoxItem
                key={tb.id}
                textBox={tb}
                isBoxEditable={isBoxTextEditable}
                fingerScrollOnly={fingerScrollOnly}
                isSelected={isSelected}
                shouldAutoFocus={shouldFocus}
                isDraggingThisBox={textDrag?.textId === tb.id}
                onAutoFocused={() => {
                  if (autoFocusTextBoxId === tb.id) {
                    setAutoFocusTextBoxId(null);
                  }
                  if (requestedFocusTextBoxId === tb.id) {
                    onClearRequestedFocusTextBox?.();
                  }
                }}
                onSelect={() => setSelectedTextBoxId(tb.id)}
                onCommitText={handleCommitTextBoxText}
                onDelete={handleDeleteTextBox}
                onChangeFontSize={handleChangeTextBoxFontSize}
                onChangeColor={handleChangeTextBoxColor}
                onStartMove={handleStartMoveTextBox}
                onStartResizeWidth={handleStartResizeTextBox}
              />
            );
          })}
        </div>
      )}

      {/* ③ 手書き（ペン・蛍光ペン・ストローク消しゴム）レイヤー */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerCancel}
        style={{
          touchAction: !isInkTool
            ? 'auto'
            : isPointerCapturingInk || !fingerScrollOnly
              ? 'none'
              : 'pan-x pan-y',
        }}
        className={`absolute inset-0 z-20 block w-full h-full mix-blend-multiply select-none ${
          isInkTool && !printMode
            ? activeTool === 'eraser'
              ? 'pointer-events-auto cursor-cell'
              : 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-none'
        }`}
      />

      {/* 消しゴム移動中の丸カーソルインジケーター */}
      {eraserCursor && (
        <div
          style={{
            left: `${eraserCursor.xPct}%`,
            top: `${eraserCursor.yPct}%`,
            width: '3.8%',
            aspectRatio: '1 / 1',
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-700 bg-white/60 pointer-events-none z-30 shadow"
        />
      )}

      {/* ③-B ○・×採点スタンプレイヤー（cqw/比率ベースでズーム時も位置ズレゼロ・印刷対応） */}
      {effectiveStamps.length > 0 && (
        <div
          aria-label={`ページ ${pageNumber} スタンプ`}
          className="absolute inset-0 z-[25] pointer-events-none"
        >
          {effectiveStamps.map((stamp) => {
            const isStampTool = activeTool === 'stamp' && !printMode;
            const isSelected = isStampTool && selectedStampId === stamp.id;
            return (
              <div
                key={stamp.id}
                data-stamp-id={stamp.id}
                data-stamp-kind={stamp.kind}
                style={{
                  left: `${stamp.x}%`,
                  top: `${stamp.y}%`,
                  width: `${stamp.size}%`,
                  aspectRatio: '1 / 1',
                  transform: 'translate(-50%, -50%)',
                }}
                onPointerDown={(e) => {
                  if (!isStampTool) return;
                  if (e.pointerType === 'touch' && fingerScrollOnly) return;
                  if (e.pointerType !== 'pen' && !e.isPrimary) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const pos = clientToPct(e.clientX, e.clientY);
                  if (!pos) return;
                  safeSetPointerCapture(sheetRef.current, e.pointerId);
                  activeSheetPointerTypeRef.current = e.pointerType;
                  setSelectedStampId(stamp.id);
                  setStampDrag({
                    pointerId: e.pointerId,
                    stampId: stamp.id,
                    startX: pos.xPct,
                    startY: pos.yPct,
                    origX: stamp.x,
                    origY: stamp.y,
                    initialSnapshot: page.stamps ?? [],
                    hasMoved: false,
                  });
                }}
                className={`absolute rounded-full ${
                  isStampTool
                    ? `pointer-events-auto cursor-move ${
                        fingerScrollOnly ? 'touch-pan-x touch-pan-y' : 'touch-none'
                      }`
                    : 'pointer-events-none'
                } ${
                  isSelected
                    ? 'ring-2 ring-sky-500 ring-offset-2 bg-sky-50/20 z-30'
                    : 'z-10'
                }`}
              >
                {stamp.kind === 'circle' ? (
                  <svg
                    viewBox="0 0 100 100"
                    className="w-full h-full overflow-visible pointer-events-none"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="37"
                      fill="none"
                      stroke={stamp.color}
                      strokeWidth="11"
                    />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 100 100"
                    className="w-full h-full overflow-visible pointer-events-none"
                  >
                    <line
                      x1="20"
                      y1="20"
                      x2="80"
                      y2="80"
                      stroke={stamp.color}
                      strokeWidth="11"
                      strokeLinecap="round"
                    />
                    <line
                      x1="80"
                      y1="20"
                      x2="20"
                      y2="80"
                      stroke={stamp.color}
                      strokeWidth="11"
                      strokeLinecap="round"
                    />
                  </svg>
                )}

                {/* 選択中スタンプの○⇔×切替・サイズ・色・削除ミニバー */}
                {isSelected && (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className={`absolute left-1/2 -translate-x-1/2 ${
                      stamp.y > 12 ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                    } flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white shadow-lg z-40 whitespace-nowrap text-xs no-print`}
                  >
                    <button
                      type="button"
                      title="○と×を切り替え"
                      aria-label="○と×を切り替え"
                      onClick={() =>
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          stamps: (prev.stamps ?? []).map((item) =>
                            item.id === stamp.id
                              ? {
                                  ...item,
                                  kind:
                                    item.kind === 'circle' ? 'cross' : 'circle',
                                }
                              : item,
                          ),
                        }))
                      }
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 font-black cursor-pointer"
                    >
                      {stamp.kind === 'circle' ? '○→×' : '×→○'}
                    </button>

                    <button
                      type="button"
                      title="スタンプを小さく"
                      aria-label="スタンプを小さく"
                      onClick={() =>
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          stamps: (prev.stamps ?? []).map((item) =>
                            item.id === stamp.id
                              ? {
                                  ...item,
                                  size: Number(
                                    Math.max(3.0, item.size - 1.2).toFixed(1),
                                  ),
                                }
                              : item,
                          ),
                        }))
                      }
                      className="p-1.5 rounded hover:bg-slate-700 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      title="スタンプを大きく"
                      aria-label="スタンプを大きく"
                      onClick={() =>
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          stamps: (prev.stamps ?? []).map((item) =>
                            item.id === stamp.id
                              ? {
                                  ...item,
                                  size: Number(
                                    Math.min(18.0, item.size + 1.2).toFixed(1),
                                  ),
                                }
                              : item,
                          ),
                        }))
                      }
                      className="p-1.5 rounded hover:bg-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>

                    <span className="w-px h-4 bg-slate-700 mx-0.5" />

                    {STAMP_MINI_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={`スタンプ色: ${c.label}`}
                        onClick={() =>
                          onCommitPageChange(page.id, (prev) => ({
                            ...prev,
                            stamps: (prev.stamps ?? []).map((item) =>
                              item.id === stamp.id
                                ? { ...item, color: c.value }
                                : item,
                            ),
                          }))
                        }
                        style={{ backgroundColor: c.value }}
                        className={`w-5 h-5 rounded-full border border-white/40 cursor-pointer ${
                          stamp.color === c.value
                            ? 'ring-2 ring-white scale-110'
                            : ''
                        }`}
                      />
                    ))}

                    <span className="w-px h-4 bg-slate-700 mx-0.5" />

                    <button
                      type="button"
                      title="スタンプを削除"
                      aria-label="スタンプを削除"
                      onClick={() => {
                        setSelectedStampId(null);
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          stamps: (prev.stamps ?? []).filter(
                            (item) => item.id !== stamp.id,
                          ),
                        }));
                      }}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ④ マスキングテープ最前面レイヤー（黄・赤・青の3色） */}
      <div className="absolute inset-0 z-30 pointer-events-none">
        {effectiveTapes.map((tape) => {
          const safeColor: TapeColor =
            tape.color === 'yellow' ||
            tape.color === 'red' ||
            tape.color === 'blue'
              ? tape.color
              : 'yellow';
          const palette = TAPE_PALETTE[safeColor];

          // 印刷時の表現切替（白抜き問題用紙モード / 解答表示モード）
          if (printMode === 'blank_box') {
            return (
              <div
                key={tape.id}
                style={{
                  left: `${tape.x}%`,
                  top: `${tape.y}%`,
                  width: `${tape.width}%`,
                  height: `${tape.height}%`,
                }}
                className="absolute bg-white border-[1.5px] border-slate-800 rounded-[2px]"
              />
            );
          }

          if (printMode === 'revealed') {
            return null;
          }

          const revealed = !!tape.isRevealed;
          const isTapeTool = activeTool === 'tape' && !printMode;
          const isSelected = isTapeTool && selectedTapeId === tape.id;

          // 暗記・閲覧モード（またはペン・テキスト選択中）
          if (!isTapeTool) {
            return (
              <button
                key={tape.id}
                type="button"
                tabIndex={activeTool === 'view' ? 0 : -1}
                disabled={activeTool !== 'view'}
                onClick={(e) => {
                  if (activeTool !== 'view') return;
                  e.stopPropagation();
                  onCommitPageChange(page.id, (prev) => ({
                    ...prev,
                    tapes: prev.tapes.map((t) =>
                      t.id === tape.id
                        ? { ...t, isRevealed: !t.isRevealed }
                        : t,
                    ),
                  }));
                }}
                title={
                  revealed
                    ? 'タップして隠す（不透明）'
                    : 'タップして答えを見る（半透明）'
                }
                style={{
                  left: `${tape.x}%`,
                  top: `${tape.y}%`,
                  width: `${tape.width}%`,
                  height: `${tape.height}%`,
                  backgroundColor: revealed
                    ? palette.peeledBg
                    : palette.solidBg,
                  borderColor: revealed
                    ? palette.peeledBorder
                    : palette.solidBorder,
                  backgroundImage: revealed
                    ? undefined
                    : 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 7px, transparent 7px, transparent 14px)',
                }}
                className={`absolute rounded-[3px] select-none transition-opacity duration-150 ${
                  revealed ? 'border border-dashed' : 'border shadow-2xs'
                } ${
                  activeTool === 'view'
                    ? 'pointer-events-auto cursor-pointer hover:brightness-98 active:scale-[0.995]'
                    : isTextTool
                      ? 'pointer-events-none opacity-45'
                      : 'pointer-events-none'
                }`}
              />
            );
          }

          // マスキングテープ編集モード（選択・移動・リサイズ・色変更・削除）
          return (
            <div
              key={tape.id}
              style={{
                left: `${tape.x}%`,
                top: `${tape.y}%`,
                width: `${tape.width}%`,
                height: `${tape.height}%`,
                touchAction: fingerScrollOnly ? 'pan-x pan-y' : 'none',
                backgroundColor: palette.solidBg,
                borderColor: palette.solidBorder,
                backgroundImage:
                  'repeating-linear-gradient(-45deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 7px, transparent 7px, transparent 14px)',
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch' && fingerScrollOnly) return;
                if (e.pointerType !== 'pen' && !e.isPrimary) return;
                e.preventDefault();
                e.stopPropagation();
                const pos = clientToPct(e.clientX, e.clientY);
                if (!pos) return;
                safeSetPointerCapture(sheetRef.current, e.pointerId);
                activeSheetPointerTypeRef.current = e.pointerType;
                setSelectedTapeId(tape.id);
                setTapeDrag({
                  kind: 'move',
                  pointerId: e.pointerId,
                  tapeId: tape.id,
                  startX: pos.xPct,
                  startY: pos.yPct,
                  origX: tape.x,
                  origY: tape.y,
                  w: tape.width,
                  h: tape.height,
                  initialSnapshot: page.tapes,
                  hasMoved: false,
                });
              }}
              className={`absolute rounded-[3px] border pointer-events-auto cursor-move opacity-90 ${
                isSelected
                  ? 'ring-2 ring-slate-900 ring-offset-1 shadow-md z-30'
                  : 'z-10'
              }`}
            >
              {/* 選択中テープの色変更＆削除ミニバー */}
              {isSelected && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute right-0 ${
                    tape.y > 10 ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                  } flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white shadow-lg z-40 no-print`}
                >
                  {(['yellow', 'red', 'blue'] as TapeColor[]).map((tc) => (
                    <button
                      key={tc}
                      type="button"
                      title={`テープ色: ${TAPE_PALETTE[tc].label}`}
                      onClick={() =>
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          tapes: prev.tapes.map((item) =>
                            item.id === tape.id ? { ...item, color: tc } : item,
                          ),
                        }))
                      }
                      style={{ backgroundColor: TAPE_PALETTE[tc].swatch }}
                      className={`w-6 h-6 rounded-full cursor-pointer ${
                        safeColor === tc ? 'ring-2 ring-white scale-110' : ''
                      }`}
                    />
                  ))}
                  <span className="w-px h-4 bg-slate-700 mx-0.5" />
                  <button
                    type="button"
                    title="テープを削除"
                    onClick={() => {
                      setSelectedTapeId(null);
                      onCommitPageChange(page.id, (prev) => ({
                        ...prev,
                        tapes: prev.tapes.filter((item) => item.id !== tape.id),
                      }));
                    }}
                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* 右下リサイズハンドル（iPad指操作向け36×36pxタッチ領域） */}
              <div
                title="ドラッグしてサイズ変更"
                onPointerDown={(e) => {
                  if (e.pointerType === 'touch' && fingerScrollOnly) return;
                  if (e.pointerType !== 'pen' && !e.isPrimary) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const pos = clientToPct(e.clientX, e.clientY);
                  if (!pos) return;
                  safeSetPointerCapture(sheetRef.current, e.pointerId);
                  activeSheetPointerTypeRef.current = e.pointerType;
                  setSelectedTapeId(tape.id);
                  setTapeDrag({
                    kind: 'resize',
                    pointerId: e.pointerId,
                    tapeId: tape.id,
                    startX: pos.xPct,
                    startY: pos.yPct,
                    origX: tape.x,
                    origY: tape.y,
                    origW: tape.width,
                    origH: tape.height,
                    initialSnapshot: page.tapes,
                    hasMoved: false,
                  });
                }}
                className={`absolute -right-4 -bottom-4 w-9 h-9 flex items-center justify-center cursor-nwse-resize ${
                  fingerScrollOnly ? 'touch-pan-x touch-pan-y' : 'touch-none'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white border-2 border-slate-900 shadow pointer-events-none" />
              </div>
            </div>
          );
        })}

        {/* ドラッグ作成中のテーププレビュー */}
        {tapeDrag?.kind === 'create' && (
          <div
            style={{
              left: `${Math.min(tapeDrag.startX, tapeDrag.currX)}%`,
              top: `${
                Math.abs(tapeDrag.currY - tapeDrag.startY) < 2.0
                  ? Math.max(
                      0,
                      Math.min(tapeDrag.startY, tapeDrag.currY) - 1.5,
                    )
                  : Math.min(tapeDrag.startY, tapeDrag.currY)
              }%`,
              width: `${Math.max(4, Math.abs(tapeDrag.currX - tapeDrag.startX))}%`,
              height: `${Math.max(3.0, Math.abs(tapeDrag.currY - tapeDrag.startY))}%`,
              backgroundColor: TAPE_PALETTE[tapeColor].solidBg,
              borderColor: TAPE_PALETTE[tapeColor].solidBorder,
            }}
            className="absolute rounded-[3px] border-2 border-dashed opacity-75"
          />
        )}
      </div>

      {/* ページ番号 */}
      <div className="absolute right-3 bottom-2 z-10 text-[11px] font-medium text-slate-400 pointer-events-none select-none no-print">
        {pageNumber}
      </div>
    </div>
  );
}

import { GripHorizontal, Minus, Plus, Trash2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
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
  type StrokePoint,
  type TapeColor,
  type TapePrintMode,
  type TextBoxItem,
} from '../../types';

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
  '#0f172a', // 黒
  '#dc2626', // 赤
  '#2563eb', // 青
  '#059669', // 緑
];

/**
 * 1000×1414 基準でどの画面幅・ズームでも1ミリもズレないベクター用紙テンプレート背景
 */
export function PaperTemplateLayer({ template }: { template: PaperTemplate }) {
  if (template === 'blank') {
    return <div className="absolute inset-0 bg-white pointer-events-none" />;
  }

  if (template === 'ruled') {
    const lines: number[] = [];
    for (let y = 110; y <= 1360; y += 38) {
      lines.push(y);
    }
    return (
      <svg
        viewBox={`0 0 ${PAGE_BASE_WIDTH} ${PAGE_BASE_HEIGHT}`}
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full bg-white pointer-events-none select-none"
      >
        {/* 上部ヘッダーライン */}
        <line
          x1={56}
          y1={76}
          x2={944}
          y2={76}
          stroke="#cbd5e1"
          strokeWidth={2}
        />
        {lines.map((y) => (
          <line
            key={y}
            x1={56}
            y1={y}
            x2={944}
            y2={y}
            stroke="#e2e8f0"
            strokeWidth={1.3}
          />
        ))}
      </svg>
    );
  }

  // grid (方眼: 25pxピッチ = 横40マス)
  return (
    <svg
      viewBox={`0 0 ${PAGE_BASE_WIDTH} ${PAGE_BASE_HEIGHT}`}
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full bg-white pointer-events-none select-none"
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

/** 消しゴム点(ex, ey, radius) がストロークに接触しているか判定 */
function doesEraserHitStroke(
  stroke: InkStroke,
  ex: number,
  ey: number,
  radiusBase: number,
): boolean {
  if (stroke.points.length === 0) return false;
  const hitR = radiusBase + stroke.width * 0.6;
  const hitRSq = hitR * hitR;

  if (stroke.points.length === 1) {
    const p0 = toBaseCoords(stroke.points[0]);
    return (ex - p0.bx) ** 2 + (ey - p0.by) ** 2 <= hitRSq;
  }

  for (let i = 0; i < stroke.points.length - 1; i++) {
    const a = toBaseCoords(stroke.points[i]);
    const b = toBaseCoords(stroke.points[i + 1]);
    if (distToSegmentSq(ex, ey, a.bx, a.by, b.bx, b.by) <= hitRSq) {
      return true;
    }
  }
  return false;
}

function drawInkStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  scaleX: number,
  scaleY: number,
  dimmed = false,
) {
  if (stroke.points.length === 0 || stroke.tool === 'eraser') return;

  const isHighlighter = stroke.tool === 'highlighter';
  const lineW =
    (isHighlighter ? stroke.width * 3.2 : stroke.width) * scaleX;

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

interface PageSheetCanvasProps {
  page: NotebookPage;
  pageNumber: number;
  activeTool: ActiveTool;
  penColor: string;
  penWidth: number;
  highlighterColor: string;
  highlighterWidth: number;
  tapeColor: TapeColor;
  textDefaultColor: string;
  textDefaultSize: number;
  fingerScrollOnly: boolean;
  printMode?: TapePrintMode | null;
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
};

function clampPct(n: number): number {
  return Number(Math.max(0, Math.min(100, n)).toFixed(2));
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
  textDefaultColor,
  textDefaultSize,
  fingerScrollOnly,
  printMode,
  onCommitPageChange,
}: PageSheetCanvasProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sheetWidth, setSheetWidth] = useState<number>(800);
  const sheetScale = sheetWidth > 0 ? sheetWidth / PAGE_BASE_WIDTH : 0.8;

  // 描画中・消去中のローカル一時状態（高速60fps描画後、pointerupで履歴付きDBコミット）
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const erasingIdsRef = useRef<Set<string>>(new Set());
  const [eraserCursor, setEraserCursor] = useState<{
    xPct: number;
    yPct: number;
  } | null>(null);
  const [isPointerCapturingInk, setIsPointerCapturingInk] = useState(false);

  // テープ・テキストドラッグ中のローカルプレビュー配列
  const [liveTapes, setLiveTapes] = useState<MaskingTape[] | null>(null);
  const [tapeDrag, setTapeDrag] = useState<TapeDragState | null>(null);
  const [selectedTapeId, setSelectedTapeId] = useState<string | null>(null);

  const [liveTextBoxes, setLiveTextBoxes] = useState<TextBoxItem[] | null>(
    null,
  );
  const [textDrag, setTextDrag] = useState<TextDragState | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);

  const effectiveTapes = liveTapes ?? page.tapes;
  const effectiveTextBoxes = liveTextBoxes ?? page.textBoxes;

  const isInkTool =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'eraser';

  // シート幅のリアルタイム計測（1000×1414 スケール同期用）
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
    if (activeTool !== 'text') setSelectedTextId(null);
    setEraserCursor(null);
  }, [activeTool]);

  // 選択中テープの Delete / Backspace キー削除
  useEffect(() => {
    if (activeTool !== 'tape' || !selectedTapeId) return;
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
  }, [activeTool, selectedTapeId, page.id, onCommitPageChange]);

  // 高解像度 Canvas 描画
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

  const clientToPct = (clientX: number, clientY: number) => {
    const el = sheetRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      xPct: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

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
      pressure: pressure && pressure > 0 ? Number(pressure.toFixed(3)) : undefined,
    };
  };

  // --- ペン / 蛍光ペン / ストローク消しゴム Pointer Events ---
  const handleCanvasPointerDown = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (!isInkTool) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // 指タッチ時のパームリジェクション（指はスクロール＆ピンチズームに譲る）
    if (e.pointerType === 'touch' && fingerScrollOnly) {
      return;
    }

    const pt = clientToBasePoint(e.clientX, e.clientY, e.pressure);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    setIsPointerCapturingInk(true);

    if (activeTool === 'eraser') {
      erasingIdsRef.current = new Set();
      setEraserCursor({
        xPct: (pt.x / PAGE_BASE_WIDTH) * 100,
        yPct: (pt.y / PAGE_BASE_HEIGHT) * 100,
      });
      for (const st of page.strokes) {
        if (doesEraserHitStroke(st, pt.x, pt.y, 20)) {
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
          doesEraserHitStroke(st, pt.x, pt.y, 20)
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
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5) {
      pts.push(pt);
      renderCanvas();
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    activePointerIdRef.current = null;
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

  // --- シート上のテープ作成・移動・リサイズ ＆ テキスト配置・移動 ---
  const handleSheetPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // 暗記・閲覧モード中は誤操作完全ロック（マスキングテープのタップ開閉のみ個別に反応）
    if (activeTool === 'view') {
      return;
    }

    if (activeTool === 'text') {
      if (e.pointerType === 'touch' && fingerScrollOnly) return;
      const pos = clientToPct(e.clientX, e.clientY);
      if (!pos) return;
      const newTb: TextBoxItem = {
        id: makeId('tb'),
        x: clampPct(Math.min(76, Math.max(4, pos.xPct))),
        y: clampPct(Math.min(92, Math.max(3, pos.yPct))),
        width: clampPct(Math.min(65, Math.max(32, 94 - pos.xPct))),
        text: '',
        fontSize: textDefaultSize,
        color: textDefaultColor,
      };
      onCommitPageChange(page.id, (prev) => ({
        ...prev,
        textBoxes: [...prev.textBoxes, newTb],
      }));
      setSelectedTextId(newTb.id);
      return;
    }

    if (activeTool === 'tape') {
      if (e.pointerType === 'touch' && fingerScrollOnly) return;
      const pos = clientToPct(e.clientX, e.clientY);
      if (!pos) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedTapeId(null);
      setTapeDrag({
        kind: 'create',
        pointerId: e.pointerId,
        startX: pos.xPct,
        startY: pos.yPct,
        currX: pos.xPct,
        currY: pos.yPct,
      });
    }
  };

  const handleSheetPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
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
          Math.max(4, Math.min(100 - tapeDrag.origX, tapeDrag.origW + dx)),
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
        setLiveTextBoxes(
          page.textBoxes.map((tb) =>
            tb.id === textDrag.textId ? { ...tb, x: nx, y: ny } : tb,
          ),
        );
      } else {
        const dx = pos.xPct - textDrag.startX;
        const nw = clampPct(
          Math.max(15, Math.min(98 - textDrag.origX, textDrag.origW + dx)),
        );
        setLiveTextBoxes(
          page.textBoxes.map((tb) =>
            tb.id === textDrag.textId ? { ...tb, width: nw } : tb,
          ),
        );
      }
    }
  };

  const handleSheetPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tapeDrag && tapeDrag.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (tapeDrag.kind === 'create') {
        const left = Math.min(tapeDrag.startX, tapeDrag.currX);
        const top = Math.min(tapeDrag.startY, tapeDrag.currY);
        const rawW = Math.abs(tapeDrag.currX - tapeDrag.startX);
        const rawH = Math.abs(tapeDrag.currY - tapeDrag.startY);

        if (rawW >= 2 || rawH >= 2) {
          const created: MaskingTape = {
            id: makeId('tape'),
            x: clampPct(left),
            y: clampPct(rawH < 2.0 ? Math.max(0, top - 1.8) : top),
            width: clampPct(Math.max(6, rawW)),
            height: clampPct(Math.max(3.6, rawH)),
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
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (liveTextBoxes) {
        const finalBoxes = liveTextBoxes;
        onCommitPageChange(page.id, (prev) => ({
          ...prev,
          textBoxes: finalBoxes,
        }));
      }
      setLiveTextBoxes(null);
      setTextDrag(null);
    }
  };

  return (
    <div
      ref={sheetRef}
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerUp}
      onPointerCancel={handleSheetPointerUp}
      style={{
        touchAction:
          activeTool === 'tape' && !fingerScrollOnly ? 'none' : 'pan-x pan-y pinch-zoom',
      }}
      className={`relative w-full aspect-[210/297] bg-white rounded-[3px] shadow-[0_2px_20px_rgba(15,23,42,0.10)] border border-slate-200/90 overflow-hidden select-none print:shadow-none print:border-none print:rounded-none ${
        activeTool === 'tape'
          ? 'cursor-crosshair'
          : activeTool === 'text'
            ? 'cursor-text'
            : ''
      }`}
    >
      {/* 1. ベクター用紙テンプレート背景 (1000×1414 固定比率) */}
      <PaperTemplateLayer template={page.template} />

      {/* 2. PDF / 画像の背景レイヤー */}
      {page.backgroundDataUrl && (
        <img
          src={page.backgroundDataUrl}
          alt={`ページ ${pageNumber}`}
          draggable={false}
          className="absolute inset-0 z-[5] w-full h-full object-contain bg-white pointer-events-none select-none"
        />
      )}

      {/* 3. 1000×1414 固定論理スケールのテキストボックスレイヤー（PC⇔iPadで1ミリもズレない） */}
      <div
        style={{
          width: `${PAGE_BASE_WIDTH}px`,
          height: `${PAGE_BASE_HEIGHT}px`,
          transform: `scale(${sheetScale})`,
          transformOrigin: 'top left',
        }}
        className="absolute top-0 left-0 z-10 pointer-events-none"
      >
        {effectiveTextBoxes.map((tb) => {
          const isTextMode = activeTool === 'text' && !printMode;
          const isSelected = isTextMode && selectedTextId === tb.id;

          return (
            <div
              key={tb.id}
              style={{
                left: `${tb.x}%`,
                top: `${tb.y}%`,
                width: `${tb.width}%`,
              }}
              onPointerDown={(e) => {
                if (!isTextMode) return;
                e.stopPropagation();
                setSelectedTextId(tb.id);
              }}
              className={`absolute ${
                isTextMode ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              {/* テキスト選択時のミニコントロールバー（移動・文字サイズ・色・削除） */}
              {isSelected && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="mb-1.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white shadow-lg text-xs select-none no-print"
                >
                  {/* ドラッグ移動グリップ */}
                  <button
                    type="button"
                    title="ドラッグしてテキストを移動"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const pos = clientToPct(e.clientX, e.clientY);
                      if (!pos) return;
                      sheetRef.current?.setPointerCapture(e.pointerId);
                      setTextDrag({
                        kind: 'move',
                        pointerId: e.pointerId,
                        textId: tb.id,
                        startX: pos.xPct,
                        startY: pos.yPct,
                        origX: tb.x,
                        origY: tb.y,
                        origW: tb.width,
                      });
                    }}
                    className="p-1 rounded hover:bg-slate-700 cursor-move text-slate-300 hover:text-white"
                  >
                    <GripHorizontal className="w-4 h-4" />
                  </button>

                  {/* 文字サイズ縮小・拡大 */}
                  <button
                    type="button"
                    title="文字を小さく"
                    onClick={() =>
                      onCommitPageChange(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.map((item) =>
                          item.id === tb.id
                            ? {
                                ...item,
                                fontSize: Math.max(12, item.fontSize - 3),
                              }
                            : item,
                        ),
                      }))
                    }
                    className="p-1 rounded hover:bg-slate-700 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] px-0.5">
                    {tb.fontSize}
                  </span>
                  <button
                    type="button"
                    title="文字を大きく"
                    onClick={() =>
                      onCommitPageChange(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.map((item) =>
                          item.id === tb.id
                            ? {
                                ...item,
                                fontSize: Math.min(64, item.fontSize + 3),
                              }
                            : item,
                        ),
                      }))
                    }
                    className="p-1 rounded hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                  <span className="w-px h-4 bg-slate-700 mx-0.5" />

                  {/* 文字色変更 */}
                  {TEXT_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          textBoxes: prev.textBoxes.map((item) =>
                            item.id === tb.id ? { ...item, color: c } : item,
                          ),
                        }))
                      }
                      style={{ backgroundColor: c }}
                      className={`w-4 h-4 rounded-full border border-white/40 cursor-pointer ${
                        tb.color === c ? 'ring-2 ring-sky-400 scale-110' : ''
                      }`}
                    />
                  ))}

                  <span className="w-px h-4 bg-slate-700 mx-0.5" />

                  {/* 削除 */}
                  <button
                    type="button"
                    title="テキストを削除"
                    onClick={() => {
                      setSelectedTextId(null);
                      onCommitPageChange(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.filter(
                          (item) => item.id !== tb.id,
                        ),
                      }));
                    }}
                    className="p-1 rounded text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {isTextMode ? (
                <div className="relative">
                  <textarea
                    autoFocus={isSelected && tb.text === ''}
                    rows={Math.max(1, tb.text.split('\n').length)}
                    value={tb.text}
                    placeholder="テキストを入力…"
                    onFocus={() => setSelectedTextId(tb.id)}
                    onChange={(e) => {
                      const val = e.target.value;
                      onCommitPageChange(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.map((item) =>
                          item.id === tb.id ? { ...item, text: val } : item,
                        ),
                      }));
                    }}
                    onBlur={() => {
                      if (!tb.text.trim()) {
                        onCommitPageChange(page.id, (prev) => ({
                          ...prev,
                          textBoxes: prev.textBoxes.filter(
                            (item) => item.id !== tb.id,
                          ),
                        }));
                      }
                    }}
                    style={{
                      fontSize: `${tb.fontSize}px`,
                      color: tb.color,
                      lineHeight: 1.4,
                    }}
                    className={`w-full rounded-lg px-2 py-1 font-semibold bg-white/75 focus:outline-none resize-none ${
                      isSelected
                        ? 'border-2 border-sky-500 shadow-xs'
                        : 'border border-dashed border-slate-300 hover:border-sky-400'
                    }`}
                  />

                  {/* 右端の幅リサイズハンドル */}
                  {isSelected && (
                    <div
                      title="ドラッグして横幅を調整"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const pos = clientToPct(e.clientX, e.clientY);
                        if (!pos) return;
                        sheetRef.current?.setPointerCapture(e.pointerId);
                        setTextDrag({
                          kind: 'resize_w',
                          pointerId: e.pointerId,
                          textId: tb.id,
                          startX: pos.xPct,
                          startY: pos.yPct,
                          origX: tb.x,
                          origY: tb.y,
                          origW: tb.width,
                        });
                      }}
                      className="absolute -right-2 top-1/2 -translate-y-1/2 w-3.5 h-8 rounded-full bg-sky-500 border-2 border-white shadow cursor-ew-resize"
                    />
                  )}
                </div>
              ) : (
                <div
                  style={{
                    fontSize: `${tb.fontSize}px`,
                    color: tb.color,
                    lineHeight: 1.4,
                  }}
                  className="whitespace-pre-wrap font-semibold px-2 py-1"
                >
                  {tb.text}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. ペン・蛍光ペン・消しゴムの高精細 Canvas レイヤー（mix-blend-multiply で蛍光ペン下の文字がくっきり透ける） */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        style={{
          touchAction: !isInkTool
            ? 'auto'
            : isPointerCapturingInk || !fingerScrollOnly
              ? 'none'
              : 'pan-x pan-y pinch-zoom',
        }}
        className={`absolute inset-0 z-20 block w-full h-full mix-blend-multiply ${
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

      {/* 5. Goodnotes風 マスキングテープレイヤー（黄・赤・青の3色） */}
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

          // 暗記・閲覧モード（または他ツール時）：暗記モードではタップ開閉だけが気持ちよく反応
          if (!isTapeTool) {
            return (
              <button
                key={tape.id}
                type="button"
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
                className={`absolute rounded-[3px] transition-all duration-150 ${
                  revealed ? 'border border-dashed' : 'border shadow-2xs'
                } ${
                  activeTool === 'view'
                    ? 'pointer-events-auto cursor-pointer hover:brightness-98 active:scale-[0.995]'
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
                touchAction: 'none',
                backgroundColor: palette.solidBg,
                borderColor: palette.solidBorder,
                backgroundImage:
                  'repeating-linear-gradient(-45deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 7px, transparent 7px, transparent 14px)',
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const pos = clientToPct(e.clientX, e.clientY);
                if (!pos) return;
                sheetRef.current?.setPointerCapture(e.pointerId);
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
                  } flex items-center gap-1.5 px-2 py-1 rounded-xl bg-slate-900 text-white shadow-lg z-40 no-print`}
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
                      className={`w-4 h-4 rounded-full cursor-pointer ${
                        safeColor === tc ? 'ring-2 ring-white scale-110' : ''
                      }`}
                    />
                  ))}
                  <span className="w-px h-3.5 bg-slate-700 mx-0.5" />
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
                    className="p-0.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* 右下リサイズハンドル */}
              <div
                title="ドラッグしてサイズ変更"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const pos = clientToPct(e.clientX, e.clientY);
                  if (!pos) return;
                  sheetRef.current?.setPointerCapture(e.pointerId);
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
                className="absolute -right-2 -bottom-2 w-4 h-4 rounded-full bg-white border-2 border-slate-900 shadow cursor-nwse-resize"
              />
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
                      Math.min(tapeDrag.startY, tapeDrag.currY) - 1.8,
                    )
                  : Math.min(tapeDrag.startY, tapeDrag.currY)
              }%`,
              width: `${Math.max(4, Math.abs(tapeDrag.currX - tapeDrag.startX))}%`,
              height: `${Math.max(3.6, Math.abs(tapeDrag.currY - tapeDrag.startY))}%`,
              backgroundColor: TAPE_PALETTE[tapeColor].solidBg,
              borderColor: TAPE_PALETTE[tapeColor].solidBorder,
            }}
            className="absolute rounded-[3px] border-2 border-dashed opacity-75"
          />
        )}
      </div>

      {/* ページ番号（印刷時は控えめにそのまま維持） */}
      <div className="absolute right-3 bottom-2 z-10 text-[11px] font-medium text-slate-400 pointer-events-none select-none no-print">
        {pageNumber}
      </div>
    </div>
  );
}

import { Trash2, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { makeId } from '../../db/database';
import type {
  ActiveTool,
  InkStroke,
  MaskingTape,
  NotebookPage,
  PaperTemplate,
  StrokePoint,
  TapeColor,
  TextBoxItem,
} from '../../types';

export const TAPE_STYLES: Record<
  TapeColor,
  {
    label: string;
    dot: string;
    solidCls: string;
    peeledCls: string;
  }
> = {
  red: {
    label: '赤テープ',
    dot: '#ef4444',
    solidCls: 'bg-rose-500/95 border-rose-600',
    peeledCls: 'bg-rose-400/15 border-rose-400/70 border-dashed',
  },
  blue: {
    label: '青テープ',
    dot: '#3b82f6',
    solidCls: 'bg-sky-500/95 border-sky-600',
    peeledCls: 'bg-sky-400/15 border-sky-400/70 border-dashed',
  },
  green: {
    label: '緑テープ',
    dot: '#10b981',
    solidCls: 'bg-emerald-500/95 border-emerald-600',
    peeledCls: 'bg-emerald-400/15 border-emerald-400/70 border-dashed',
  },
  yellow: {
    label: '黄テープ',
    dot: '#f59e0b',
    solidCls: 'bg-amber-400/95 border-amber-500',
    peeledCls: 'bg-amber-300/15 border-amber-400/70 border-dashed',
  },
};

export function getPaperBackgroundStyle(
  template: PaperTemplate,
): React.CSSProperties {
  if (template === 'ruled') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'linear-gradient(to bottom, transparent 31px, #e2e8f0 31px, #e2e8f0 32px)',
      backgroundSize: '100% 32px',
      backgroundPosition: '0 24px',
    };
  }
  if (template === 'grid') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'linear-gradient(to right, #edf2f7 1px, transparent 1px), linear-gradient(to bottom, #edf2f7 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    };
  }
  return {
    backgroundColor: '#ffffff',
  };
}

function drawStrokeOnCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  w: number,
  h: number,
) {
  if (stroke.points.length === 0) return;

  const scale = Math.max(0.5, w / 794);
  const lineW =
    (stroke.tool === 'eraser'
      ? stroke.width * 3.4
      : stroke.tool === 'highlighter'
        ? stroke.width * 3.0
        : stroke.width) * scale;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, Math.max(1.5, lineW / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = stroke.points[i];
    const next = stroke.points[i + 1];
    ctx.quadraticCurveTo(
      curr.x * w,
      curr.y * h,
      ((curr.x + next.x) / 2) * w,
      ((curr.y + next.y) / 2) * h,
    );
  }
  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(last.x * w, last.y * h);
  ctx.stroke();
  ctx.restore();
}

interface PageSheetCanvasProps {
  page: NotebookPage;
  pageNumber: number;
  activeTool: ActiveTool;
  penColor: string;
  penWidth: number;
  tapeColor: TapeColor;
  palmRejection: boolean;
  onUpdatePage: (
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
  tapeColor,
  palmRejection,
  onUpdatePage,
}: PageSheetCanvasProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const [isDrawingInk, setIsDrawingInk] = useState(false);

  const [tapeDrag, setTapeDrag] = useState<TapeDragState | null>(null);
  const [selectedTapeId, setSelectedTapeId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const isInkTool =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'eraser';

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

    for (const st of page.strokes) {
      drawStrokeOnCanvas(ctx, st, rect.width, rect.height);
    }
    if (activeStrokeRef.current) {
      drawStrokeOnCanvas(ctx, activeStrokeRef.current, rect.width, rect.height);
    }
  }, [page.strokes]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => renderCanvas());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [renderCanvas]);

  useEffect(() => {
    if (activeTool !== 'tape') {
      setSelectedTapeId(null);
    }
    if (activeTool !== 'text') {
      setEditingTextId(null);
    }
  }, [activeTool]);

  const toPctPos = (clientX: number, clientY: number) => {
    const el = sheetRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  // インク描画ハンドラ
  const handleCanvasPointerDown = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (!isInkTool) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'touch' && palmRejection) {
      // 指タッチはスクロールへ譲る
      return;
    }

    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pt: StrokePoint = {
      x: Number(
        Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(
          4,
        ),
      ),
      y: Number(
        Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(
          4,
        ),
      ),
      pressure: e.pressure > 0 ? Number(e.pressure.toFixed(3)) : undefined,
    };

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    activePointerRef.current = e.pointerId;
    setIsDrawingInk(true);

    activeStrokeRef.current = {
      id: makeId('stk'),
      tool: activeTool,
      color: penColor,
      width: penWidth,
      points: [pt],
    };
    renderCanvas();
  };

  const handleCanvasPointerMove = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (
      activePointerRef.current !== e.pointerId ||
      !activeStrokeRef.current ||
      !canvasRef.current
    ) {
      return;
    }
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const pt: StrokePoint = {
      x: Number(
        Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(
          4,
        ),
      ),
      y: Number(
        Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(
          4,
        ),
      ),
      pressure: e.pressure > 0 ? Number(e.pressure.toFixed(3)) : undefined,
    };

    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.0015) {
      pts.push(pt);
      renderCanvas();
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const doneStroke = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerRef.current = null;
    setIsDrawingInk(false);

    if (doneStroke && doneStroke.points.length > 0) {
      onUpdatePage(page.id, (prev) => ({
        ...prev,
        strokes: [...prev.strokes, doneStroke],
      }));
    } else {
      renderCanvas();
    }
  };

  // マスキングテープ作成・移動・リサイズ / テキスト配置ハンドラ
  const handleSheetPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (activeTool === 'text') {
      const pos = toPctPos(e.clientX, e.clientY);
      if (!pos) return;
      const newTb: TextBoxItem = {
        id: makeId('tb'),
        x: clampPct(Math.min(72, pos.x)),
        y: clampPct(Math.min(92, pos.y)),
        width: Math.min(70, Math.max(35, 92 - pos.x)),
        text: '',
        fontSize: 16,
        color: penColor,
      };
      onUpdatePage(page.id, (prev) => ({
        ...prev,
        textBoxes: [...prev.textBoxes, newTb],
      }));
      setEditingTextId(newTb.id);
      return;
    }

    if (activeTool !== 'tape') return;
    const pos = toPctPos(e.clientX, e.clientY);
    if (!pos) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedTapeId(null);
    setTapeDrag({
      kind: 'create',
      pointerId: e.pointerId,
      startX: pos.x,
      startY: pos.y,
      currX: pos.x,
      currY: pos.y,
    });
  };

  const handleSheetPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!tapeDrag || tapeDrag.pointerId !== e.pointerId) return;
    const pos = toPctPos(e.clientX, e.clientY);
    if (!pos) return;
    e.preventDefault();

    if (tapeDrag.kind === 'create') {
      setTapeDrag({ ...tapeDrag, currX: pos.x, currY: pos.y });
      return;
    }

    if (tapeDrag.kind === 'move') {
      const nextX = Math.max(
        0,
        Math.min(100 - tapeDrag.w, tapeDrag.origX + (pos.x - tapeDrag.startX)),
      );
      const nextY = Math.max(
        0,
        Math.min(100 - tapeDrag.h, tapeDrag.origY + (pos.y - tapeDrag.startY)),
      );
      onUpdatePage(page.id, (prev) => ({
        ...prev,
        tapes: prev.tapes.map((t) =>
          t.id === tapeDrag.tapeId
            ? { ...t, x: clampPct(nextX), y: clampPct(nextY) }
            : t,
        ),
      }));
      return;
    }

    if (tapeDrag.kind === 'resize') {
      const nextW = Math.max(
        4,
        Math.min(
          100 - tapeDrag.origX,
          tapeDrag.origW + (pos.x - tapeDrag.startX),
        ),
      );
      const nextH = Math.max(
        2.2,
        Math.min(
          100 - tapeDrag.origY,
          tapeDrag.origH + (pos.y - tapeDrag.startY),
        ),
      );
      onUpdatePage(page.id, (prev) => ({
        ...prev,
        tapes: prev.tapes.map((t) =>
          t.id === tapeDrag.tapeId
            ? { ...t, width: clampPct(nextW), height: clampPct(nextH) }
            : t,
        ),
      }));
    }
  };

  const handleSheetPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!tapeDrag || tapeDrag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (tapeDrag.kind === 'create') {
      const left = Math.min(tapeDrag.startX, tapeDrag.currX);
      const top = Math.min(tapeDrag.startY, tapeDrag.currY);
      const rawW = Math.abs(tapeDrag.currX - tapeDrag.startX);
      const rawH = Math.abs(tapeDrag.currY - tapeDrag.startY);

      // 横になぞるだけで自然な太さのマスキングテープになるよう高さを最低 3.8% に自動補正
      if (rawW >= 2.5 || rawH >= 2.5) {
        const created: MaskingTape = {
          id: makeId('tape'),
          x: clampPct(left),
          y: clampPct(rawH < 2.2 ? Math.max(0, top - 1.9) : top),
          width: clampPct(Math.max(6, rawW)),
          height: clampPct(Math.max(3.8, rawH)),
          color: tapeColor,
          isRevealed: false,
        };
        onUpdatePage(page.id, (prev) => ({
          ...prev,
          tapes: [...prev.tapes, created],
        }));
        setSelectedTapeId(created.id);
      }
    }

    setTapeDrag(null);
  };

  return (
    <div
      ref={sheetRef}
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerUp}
      onPointerCancel={handleSheetPointerUp}
      style={{
        ...getPaperBackgroundStyle(page.template),
        touchAction: activeTool === 'tape' ? 'none' : 'auto',
      }}
      className={`relative w-full aspect-[210/297] rounded-sm shadow-[0_2px_18px_rgba(15,23,42,0.09)] border border-slate-200/90 overflow-hidden select-none ${
        activeTool === 'tape'
          ? 'cursor-crosshair'
          : activeTool === 'text'
            ? 'cursor-text'
            : ''
      }`}
    >
      {/* PDF / 画像の背景レイヤー */}
      {page.backgroundDataUrl && (
        <img
          src={page.backgroundDataUrl}
          alt={`ページ ${pageNumber}`}
          draggable={false}
          className="absolute inset-0 w-full h-full object-contain bg-white pointer-events-none select-none"
        />
      )}

      {/* テキストボックスレイヤー */}
      <div className="absolute inset-0 z-10 pointer-events-none">
        {page.textBoxes.map((tb) => {
          const isEditing = editingTextId === tb.id || activeTool === 'text';
          return (
            <div
              key={tb.id}
              style={{
                left: `${tb.x}%`,
                top: `${tb.y}%`,
                width: `${tb.width}%`,
              }}
              onPointerDown={(e) => {
                if (activeTool === 'text') {
                  e.stopPropagation();
                  setEditingTextId(tb.id);
                }
              }}
              className={`absolute ${
                isEditing ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              {isEditing ? (
                <div className="relative group">
                  <textarea
                    autoFocus={editingTextId === tb.id}
                    rows={Math.max(1, tb.text.split('\n').length)}
                    value={tb.text}
                    placeholder="テキストを入力…"
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdatePage(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.map((item) =>
                          item.id === tb.id ? { ...item, text: val } : item,
                        ),
                      }));
                    }}
                    onBlur={() => {
                      if (!tb.text.trim()) {
                        onUpdatePage(page.id, (prev) => ({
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
                    }}
                    className="w-full bg-white/85 rounded-md border border-sky-400 px-2 py-1 leading-snug font-medium focus:outline-none resize-none shadow-xs"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onUpdatePage(page.id, (prev) => ({
                        ...prev,
                        textBoxes: prev.textBoxes.filter(
                          (item) => item.id !== tb.id,
                        ),
                      }));
                    }}
                    title="テキストを削除"
                    className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    fontSize: `clamp(11px, ${(tb.fontSize / 794) * 100}cqw, ${tb.fontSize + 2}px)`,
                    color: tb.color,
                  }}
                  className="whitespace-pre-wrap leading-snug font-semibold px-1"
                >
                  {tb.text}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 手書きインク Canvas レイヤー */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        style={{
          touchAction: !isInkTool
            ? 'auto'
            : isDrawingInk || !palmRejection
              ? 'none'
              : 'pan-y pinch-zoom',
        }}
        className={`absolute inset-0 z-20 block w-full h-full ${
          isInkTool
            ? activeTool === 'eraser'
              ? 'pointer-events-auto cursor-cell'
              : 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-none'
        }`}
      />

      {/* Goodnotes風 マスキングテープレイヤー */}
      <div className="absolute inset-0 z-30 pointer-events-none">
        {page.tapes.map((tape) => {
          const meta = TAPE_STYLES[tape.color];
          const revealed = !!tape.isRevealed;
          const isTapeEditMode = activeTool === 'tape';
          const isSelected = isTapeEditMode && selectedTapeId === tape.id;

          if (!isTapeEditMode) {
            // 閲覧・暗記時のワンタップめくり動作
            return (
              <button
                key={tape.id}
                type="button"
                disabled={isInkTool || activeTool === 'text'}
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdatePage(page.id, (prev) => ({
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
                    ? 'タップしてテープを戻す'
                    : 'タップしてマスキングテープをめくる'
                }
                style={{
                  left: `${tape.x}%`,
                  top: `${tape.y}%`,
                  width: `${tape.width}%`,
                  height: `${tape.height}%`,
                  backgroundImage: revealed
                    ? undefined
                    : 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.13) 0px, rgba(255,255,255,0.13) 7px, transparent 7px, transparent 14px)',
                }}
                className={`absolute rounded-[3px] border transition-all duration-150 ${
                  activeTool === 'view'
                    ? 'pointer-events-auto cursor-pointer'
                    : 'pointer-events-none'
                } ${revealed ? meta.peeledCls : `${meta.solidCls} shadow-2xs`}`}
              />
            );
          }

          // テープツール選択中（移動・リサイズ・削除）
          return (
            <div
              key={tape.id}
              style={{
                left: `${tape.x}%`,
                top: `${tape.y}%`,
                width: `${tape.width}%`,
                height: `${tape.height}%`,
                touchAction: 'none',
                backgroundImage:
                  'repeating-linear-gradient(-45deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 7px, transparent 7px, transparent 14px)',
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const pos = toPctPos(e.clientX, e.clientY);
                if (!pos) return;
                sheetRef.current?.setPointerCapture(e.pointerId);
                setSelectedTapeId(tape.id);
                setTapeDrag({
                  kind: 'move',
                  pointerId: e.pointerId,
                  tapeId: tape.id,
                  startX: pos.x,
                  startY: pos.y,
                  origX: tape.x,
                  origY: tape.y,
                  w: tape.width,
                  h: tape.height,
                });
              }}
              className={`absolute rounded-[3px] border pointer-events-auto cursor-move opacity-85 ${
                meta.solidCls
              } ${isSelected ? 'ring-2 ring-slate-900 shadow-md z-20' : ''}`}
            >
              {isSelected && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onUpdatePage(page.id, (prev) => ({
                      ...prev,
                      tapes: prev.tapes.filter((t) => t.id !== tape.id),
                    }));
                    setSelectedTapeId(null);
                  }}
                  title="テープを削除"
                  className="absolute -top-3 -right-3 w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center shadow cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}

              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const pos = toPctPos(e.clientX, e.clientY);
                  if (!pos) return;
                  sheetRef.current?.setPointerCapture(e.pointerId);
                  setSelectedTapeId(tape.id);
                  setTapeDrag({
                    kind: 'resize',
                    pointerId: e.pointerId,
                    tapeId: tape.id,
                    startX: pos.x,
                    startY: pos.y,
                    origX: tape.x,
                    origY: tape.y,
                    origW: tape.width,
                    origH: tape.height,
                  });
                }}
                className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-900 cursor-nwse-resize shadow"
              />
            </div>
          );
        })}

        {/* 新規テープのドラッグ作成プレビュー */}
        {tapeDrag?.kind === 'create' && (
          <div
            style={{
              left: `${Math.min(tapeDrag.startX, tapeDrag.currX)}%`,
              top: `${
                Math.abs(tapeDrag.currY - tapeDrag.startY) < 2.2
                  ? Math.max(
                      0,
                      Math.min(tapeDrag.startY, tapeDrag.currY) - 1.9,
                    )
                  : Math.min(tapeDrag.startY, tapeDrag.currY)
              }%`,
              width: `${Math.max(4, Math.abs(tapeDrag.currX - tapeDrag.startX))}%`,
              height: `${Math.max(3.8, Math.abs(tapeDrag.currY - tapeDrag.startY))}%`,
            }}
            className={`absolute rounded-[3px] border-2 border-dashed opacity-70 ${
              TAPE_STYLES[tapeColor].solidCls
            }`}
          />
        )}
      </div>

      {/* 右下の控えめなページ番号 */}
      <div className="absolute right-3 bottom-2.5 z-10 text-[11px] font-medium text-slate-400 pointer-events-none select-none">
        {pageNumber}
      </div>
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  HandwritingToolState,
  StrokeData,
  StrokePoint,
} from '../../types';

interface HandwritingCanvasLayerProps {
  strokes: StrokeData[];
  onChangeStrokes: (next: StrokeData[]) => void;
  interactive: boolean;
  toolSettings: HandwritingToolState;
  className?: string;
}

function drawSingleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeData,
  widthPx: number,
  heightPx: number,
) {
  if (stroke.points.length === 0) return;

  const scaleFactor = Math.max(0.55, widthPx / 800);
  const baseLineWidth =
    (stroke.isEraser ? stroke.width * 3.2 : stroke.width) * scaleFactor;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = baseLineWidth;

  if (stroke.isEraser) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.beginPath();
    ctx.arc(
      p.x * widthPx,
      p.y * heightPx,
      Math.max(1.5, baseLineWidth / 2),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const p0 = stroke.points[0];
  ctx.moveTo(p0.x * widthPx, p0.y * heightPx);

  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = stroke.points[i];
    const next = stroke.points[i + 1];
    const midX = ((curr.x + next.x) / 2) * widthPx;
    const midY = ((curr.y + next.y) / 2) * heightPx;
    ctx.quadraticCurveTo(curr.x * widthPx, curr.y * heightPx, midX, midY);
  }

  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(last.x * widthPx, last.y * heightPx);
  ctx.stroke();
  ctx.restore();
}

export function HandwritingCanvasLayer({
  strokes,
  onChangeStrokes,
  interactive,
  toolSettings,
  className = '',
}: HandwritingCanvasLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<StrokeData | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const touchPassthroughRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [isActivelyDrawing, setIsActivelyDrawing] = useState(false);

  const renderAll = useCallback(() => {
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

    for (const s of strokes) {
      drawSingleStroke(ctx, s, rect.width, rect.height);
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current, rect.width, rect.height);
    }
  }, [strokes]);

  useEffect(() => {
    renderAll();
  }, [renderAll]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(() => {
      renderAll();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [renderAll]);

  const toNormalizedPoint = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ): StrokePoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return {
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      pressure: e.pressure > 0 ? Number(e.pressure.toFixed(3)) : undefined,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // パームリジェクションON時の指タッチ(touch)は描画せずスクロール＆下層マスクタップへ回す
    if (e.pointerType === 'touch' && toolSettings.palmRejection) {
      touchPassthroughRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      return;
    }

    // pen または (palmRejection OFF時のtouch) または mouse で描画開始
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    activePointerIdRef.current = e.pointerId;
    setIsActivelyDrawing(true);

    activeStrokeRef.current = {
      id: `stk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      color: toolSettings.color,
      width: toolSettings.width,
      isEraser: toolSettings.tool === 'eraser',
      points: [pt],
    };

    renderAll();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (
      touchPassthroughRef.current &&
      touchPassthroughRef.current.pointerId === e.pointerId
    ) {
      const dx = e.clientX - touchPassthroughRef.current.startX;
      const dy = e.clientY - touchPassthroughRef.current.startY;
      if (Math.hypot(dx, dy) > 9) {
        touchPassthroughRef.current.moved = true;
      }
      return;
    }

    if (
      activePointerIdRef.current !== e.pointerId ||
      !activeStrokeRef.current
    ) {
      return;
    }

    e.preventDefault();
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.0015) {
      pts.push(pt);
      renderAll();
    }
  };

  const finishStroke = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    // 指タップの透過クリック転送（パームリジェクションON時）
    if (
      touchPassthroughRef.current &&
      touchPassthroughRef.current.pointerId === e.pointerId
    ) {
      const info = touchPassthroughRef.current;
      touchPassthroughRef.current = null;
      if (!info.moved && e.type === 'pointerup' && canvasRef.current) {
        const canvasEl = canvasRef.current;
        const prevPe = canvasEl.style.pointerEvents;
        canvasEl.style.pointerEvents = 'none';
        const underlying = document.elementFromPoint(e.clientX, e.clientY);
        canvasEl.style.pointerEvents = prevPe;
        if (underlying instanceof HTMLElement) {
          underlying.click();
        }
      }
      return;
    }

    if (activePointerIdRef.current !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    setIsActivelyDrawing(false);

    if (finished && finished.points.length > 0) {
      onChangeStrokes([...strokes, finished]);
    } else {
      renderAll();
    }
  };

  // パームリジェクションONかつ非描画待機中は指スクロール(pan-y pinch-zoom)を許可し、
  // ペン接地中またはパームリジェクションOFF時は touch-action: none で滑らかに描画する
  const touchActionStyle = !interactive
    ? 'auto'
    : isActivelyDrawing || !toolSettings.palmRejection
      ? 'none'
      : 'pan-y pinch-zoom';

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      style={{ touchAction: touchActionStyle }}
      className={`block w-full h-full select-none ${
        interactive
          ? toolSettings.tool === 'eraser'
            ? 'pointer-events-auto cursor-cell'
            : 'pointer-events-auto cursor-crosshair'
          : 'pointer-events-none'
      } ${className}`}
    />
  );
}

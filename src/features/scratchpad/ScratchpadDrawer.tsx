import {
  Grid3X3,
  Maximize2,
  Minimize2,
  NotebookPen,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { HandwritingToolState, StrokeData } from '../../types';
import { HandwritingCanvasLayer } from '../handwriting/HandwritingCanvasLayer';
import {
  HandwritingToolbar,
  PEN_COLORS,
  PEN_WIDTHS,
} from '../handwriting/HandwritingToolbar';

interface ScratchpadDrawerProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

export function ScratchpadDrawer({
  isOpen,
  onOpen,
  onClose,
}: ScratchpadDrawerProps) {
  const [strokes, setStrokes] = useState<StrokeData[]>([]);
  const [bgStyle, setBgStyle] = useState<'plain' | 'grid'>('grid');
  const [isExpanded, setIsExpanded] = useState(false);
  const [toolSettings, setToolSettings] = useState<HandwritingToolState>({
    tool: 'pen',
    color: PEN_COLORS[0].value,
    width: PEN_WIDTHS[1].value,
    palmRejection: false, // スクラッチパッドは指でもペンでもすぐ書けるよう初期OFF（切替可）
  });

  // 画面右端からの左スワイプで開くジェスチャー検知
  const edgeSwipeStartXRef = useRef<number | null>(null);

  const handleEdgePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    edgeSwipeStartXRef.current = e.clientX;
  };

  const handleEdgePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (edgeSwipeStartXRef.current === null) return;
    const dx = edgeSwipeStartXRef.current - e.clientX;
    if (dx > 28) {
      edgeSwipeStartXRef.current = null;
      onOpen();
    }
  };

  const handleEdgePointerUp = () => {
    edgeSwipeStartXRef.current = null;
  };

  return (
    <>
      {/* 画面右端のスワイプ検知エッジゾーン（閉状態のみ） */}
      {!isOpen && (
        <>
          <div
            onPointerDown={handleEdgePointerDown}
            onPointerMove={handleEdgePointerMove}
            onPointerUp={handleEdgePointerUp}
            onPointerCancel={handleEdgePointerUp}
            style={{ touchAction: 'pan-y' }}
            title="左へスワイプまたはクリックでスクラッチパッドを開く"
            className="fixed top-20 right-0 bottom-24 w-3 z-30 no-print"
          />

          {/* 右下フローティング起動ボタン */}
          <button
            type="button"
            onClick={onOpen}
            className="fixed right-4 bottom-5 z-30 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-lg shadow-indigo-600/25 transition-all cursor-pointer no-print"
          >
            <NotebookPen className="w-4 h-4" />
            <span>スクラッチパッド（落書き帳）</span>
          </button>
        </>
      )}

      {/* スライドイン・オーバーレイホワイトボード */}
      {isOpen && (
        <div
          className={`fixed right-0 bottom-0 top-14 z-40 flex flex-col bg-white border-l border-t border-slate-200 shadow-2xl transition-all no-print ${
            isExpanded
              ? 'w-full lg:w-[68vw]'
              : 'w-full sm:w-[460px] lg:w-[500px]'
          }`}
        >
          {/* ヘッダー */}
          <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <NotebookPen className="w-4 h-4 text-indigo-400 shrink-0" />
              <div className="truncate">
                <span className="font-bold text-xs">
                  一時スクラッチパッド（書き取り確認用）
                </span>
                <span className="hidden sm:inline text-[11px] text-slate-400 ml-2">
                  ノート本体は汚れません
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* 背景切替（無地 / 方眼） */}
              <div className="inline-flex items-center rounded-lg bg-slate-800 p-0.5 border border-slate-700 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBgStyle('plain')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
                    bgStyle === 'plain'
                      ? 'bg-white text-slate-900'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Square className="w-3 h-3" />
                  無地
                </button>
                <button
                  type="button"
                  onClick={() => setBgStyle('grid')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer ${
                    bgStyle === 'grid'
                      ? 'bg-white text-slate-900'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Grid3X3 className="w-3 h-3" />
                  方眼
                </button>
              </div>

              {/* ワンタップ全消去（ヘッダーにも大きく常設） */}
              <button
                type="button"
                disabled={strokes.length === 0}
                onClick={() => setStrokes([])}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                全消去
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? '標準サイズに戻す' : '広く表示する'}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                {isExpanded ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="スクラッチパッドを閉じる"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* ペン設定ツールバー */}
          <div className="p-2 border-b border-slate-200 bg-slate-50 shrink-0">
            <HandwritingToolbar
              settings={toolSettings}
              onChangeSettings={setToolSettings}
              canUndo={strokes.length > 0}
              hasStrokes={strokes.length > 0}
              onUndo={() => setStrokes((prev) => prev.slice(0, -1))}
              onClearAll={() => setStrokes([])}
              clearLabel="ワンタップ全消去"
              compact
            />
          </div>

          {/* ホワイトボード描画エリア */}
          <div
            style={
              bgStyle === 'grid'
                ? {
                    backgroundColor: '#ffffff',
                    backgroundImage:
                      'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
                    backgroundSize: '24px 24px',
                  }
                : { backgroundColor: '#ffffff' }
            }
            className="flex-1 relative overflow-hidden"
          >
            {strokes.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none p-6 text-center">
                <p className="text-xs text-slate-400">
                  英単語のスペル・漢字・化学式・計算などを自由に書き取り確認できます
                </p>
              </div>
            )}

            <HandwritingCanvasLayer
              strokes={strokes}
              onChangeStrokes={setStrokes}
              interactive={true}
              toolSettings={toolSettings}
            />
          </div>
        </div>
      )}
    </>
  );
}

import {
  Eye,
  EyeOff,
  PenTool,
  Plus,
  SquareDashedMousePointer,
  Trash2,
} from 'lucide-react';
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type {
  HandwritingToolState,
  MaskColor,
  MasteryLevel,
  MediaMask,
  StrokeData,
} from '../../types';
import { buildReviewItemId } from '../../utils/markdownParser';
import { MASK_COLOR_META, MASTERY_META } from '../../utils/maskStyles';
import { HandwritingCanvasLayer } from '../handwriting/HandwritingCanvasLayer';
import { HandwritingToolbar } from '../handwriting/HandwritingToolbar';

interface MediaBlockItemProps {
  noteId: string;
  blockId: string;
  dataUrl: string;
  masks: MediaMask[];
  strokes: StrokeData[];
  isMemorizeMode: boolean;
  toolSettings: HandwritingToolState;
  onChangeToolSettings: (next: HandwritingToolState) => void;
  onChangeMasks: (nextMasks: MediaMask[]) => void;
  onChangeStrokes: (nextStrokes: StrokeData[]) => void;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

type DragAction =
  | {
      kind: 'create';
      pointerId: number;
      startPctX: number;
      startPctY: number;
      currPctX: number;
      currPctY: number;
    }
  | {
      kind: 'move';
      pointerId: number;
      maskId: string;
      startPctX: number;
      startPctY: number;
      origX: number;
      origY: number;
      width: number;
      height: number;
    }
  | {
      kind: 'resize';
      pointerId: number;
      maskId: string;
      startPctX: number;
      startPctY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    };

function roundPct(n: number): number {
  return Number(Math.max(0, Math.min(100, n)).toFixed(2));
}

export function MediaBlockItem({
  noteId,
  blockId,
  dataUrl,
  masks,
  strokes,
  isMemorizeMode,
  toolSettings,
  onChangeToolSettings,
  onChangeMasks,
  onChangeStrokes,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: MediaBlockItemProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);

  // 編集モード時のサブモード: マスク編集 or 手書き注釈
  const [editSubMode, setEditSubMode] = useState<'mask' | 'draw'>('mask');
  // 暗記モード時の手書き書き込み有効化トグル
  const [memorizeDrawEnabled, setMemorizeDrawEnabled] = useState(false);
  // 暗記モードでマスク枠自体を一時非表示にして図全体を見るトグル
  const [hideMaskFramesTemp, setHideMaskFramesTemp] = useState(false);

  const [newMaskColor, setNewMaskColor] = useState<MaskColor>('red');
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const [dragAction, setDragAction] = useState<DragAction | null>(null);

  const isHandwritingInteractive = isMemorizeMode
    ? memorizeDrawEnabled
    : editSubMode === 'draw';

  const getStagePct = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    return {
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    };
  };

  // 空領域ドラッグによる新規マスク作成開始
  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // 暗記モード中にスタイラス(pen)が触れたら自動で手書きモードを有効化
    if (isMemorizeMode) {
      if (e.pointerType === 'pen' && !memorizeDrawEnabled) {
        setMemorizeDrawEnabled(true);
      }
      return;
    }

    if (editSubMode !== 'mask') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pos = getStagePct(e.clientX, e.clientY);
    if (!pos) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedMaskId(null);
    setDragAction({
      kind: 'create',
      pointerId: e.pointerId,
      startPctX: pos.x,
      startPctY: pos.y,
      currPctX: pos.x,
      currPctY: pos.y,
    });
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragAction || dragAction.pointerId !== e.pointerId) return;
    const pos = getStagePct(e.clientX, e.clientY);
    if (!pos) return;

    e.preventDefault();

    if (dragAction.kind === 'create') {
      setDragAction({
        ...dragAction,
        currPctX: pos.x,
        currPctY: pos.y,
      });
      return;
    }

    if (dragAction.kind === 'move') {
      const dx = pos.x - dragAction.startPctX;
      const dy = pos.y - dragAction.startPctY;
      const nextX = Math.max(
        0,
        Math.min(100 - dragAction.width, dragAction.origX + dx),
      );
      const nextY = Math.max(
        0,
        Math.min(100 - dragAction.height, dragAction.origY + dy),
      );

      onChangeMasks(
        masks.map((m) =>
          m.id === dragAction.maskId
            ? { ...m, x: roundPct(nextX), y: roundPct(nextY) }
            : m,
        ),
      );
      return;
    }

    if (dragAction.kind === 'resize') {
      const dx = pos.x - dragAction.startPctX;
      const dy = pos.y - dragAction.startPctY;
      const nextW = Math.max(
        3,
        Math.min(100 - dragAction.origX, dragAction.origW + dx),
      );
      const nextH = Math.max(
        2.5,
        Math.min(100 - dragAction.origY, dragAction.origH + dy),
      );

      onChangeMasks(
        masks.map((m) =>
          m.id === dragAction.maskId
            ? { ...m, width: roundPct(nextW), height: roundPct(nextH) }
            : m,
        ),
      );
    }
  };

  const handleStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragAction || dragAction.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (dragAction.kind === 'create') {
      const left = Math.min(dragAction.startPctX, dragAction.currPctX);
      const top = Math.min(dragAction.startPctY, dragAction.currPctY);
      const width = Math.abs(dragAction.currPctX - dragAction.startPctX);
      const height = Math.abs(dragAction.currPctY - dragAction.startPctY);

      if (width >= 2 && height >= 1.8) {
        const created: MediaMask = {
          id: `mmask_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          x: roundPct(left),
          y: roundPct(top),
          width: roundPct(width),
          height: roundPct(height),
          color: newMaskColor,
        };
        onChangeMasks([...masks, created]);
        setSelectedMaskId(created.id);
      }
    }

    setDragAction(null);
  };

  // ボタンから標準サイズのマスクを画像中央付近へ追加
  const handleAddPresetMask = () => {
    const offset = (masks.length % 5) * 4;
    const created: MediaMask = {
      id: `mmask_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      x: roundPct(20 + offset),
      y: roundPct(20 + offset),
      width: 24,
      height: 8,
      color: newMaskColor,
    };
    onChangeMasks([...masks, created]);
    setSelectedMaskId(created.id);
  };

  const selectedMask = masks.find((m) => m.id === selectedMaskId) ?? null;

  return (
    <div id={`block-${blockId}`} className="space-y-3 scroll-mt-28">
      {/* 上部コントロールバー */}
      {isMemorizeMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700">
              図表・PDF暗記（マスク {masks.length} 箇所）
            </span>
            <span className="text-slate-500 hidden sm:inline">
              マスクをタップしてめくり、理解度を記録できます
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {masks.length > 0 && (
              <button
                type="button"
                onClick={() => setHideMaskFramesTemp((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                  hideMaskFramesTemp
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {hideMaskFramesTemp ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    マスク枠を再表示
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    元の図だけ見る
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMemorizeDrawEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                memorizeDrawEnabled
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              手書き注釈 {memorizeDrawEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      ) : (
        /* 編集モード用ツールバー */
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/90 border border-slate-200 text-xs">
            {/* マスク配置 ⇔ 手書き注釈 切替 */}
            <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
              <button
                type="button"
                onClick={() => setEditSubMode('mask')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                  editSubMode === 'mask'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <SquareDashedMousePointer className="w-3.5 h-3.5" />
                マスク配置・編集 ({masks.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditSubMode('draw');
                  setSelectedMaskId(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                  editSubMode === 'draw'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                手書き注釈 ({strokes.length})
              </button>
            </div>

            {editSubMode === 'mask' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 font-medium">作成色:</span>
                {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
                  const m = MASK_COLOR_META[c];
                  const active = newMaskColor === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewMaskColor(c)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer transition-all ${
                        m.badgeCls
                      } ${
                        active
                          ? 'ring-2 ring-indigo-500/40'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${m.dotBg}`} />
                      {m.shortLabel}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={handleAddPresetMask}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-indigo-600" />
                  マスク矩形を追加
                </button>
              </div>
            )}
          </div>

          {/* 選択中マスクの詳細編集バー */}
          {editSubMode === 'mask' && selectedMask && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-indigo-900">
                  選択中のマスク:
                </span>
                {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
                  const m = MASK_COLOR_META[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        onChangeMasks(
                          masks.map((item) =>
                            item.id === selectedMask.id
                              ? { ...item, color: c }
                              : item,
                          ),
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                        m.badgeCls
                      } ${
                        selectedMask.color === c
                          ? 'ring-2 ring-indigo-600'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}

                <input
                  type="text"
                  value={selectedMask.label ?? ''}
                  onChange={(e) =>
                    onChangeMasks(
                      masks.map((item) =>
                        item.id === selectedMask.id
                          ? { ...item, label: e.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="ラベルメモ（任意：答えや部位名）"
                  className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-slate-800 w-52 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  onChangeMasks(
                    masks.filter((item) => item.id !== selectedMask.id),
                  );
                  setSelectedMaskId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                このマスクを削除
              </button>
            </div>
          )}

          {editSubMode === 'mask' && !selectedMask && (
            <div className="text-[11px] text-slate-500 px-1">
              ヒント：画像の上をドラッグすると好きな位置・大きさでマスキングテープを貼れます（配置後はドラッグで移動、右下角でサイズ変更）。
            </div>
          )}
        </div>
      )}

      {/* 手書きツールバー（アクティブ時のみ表示） */}
      {isHandwritingInteractive && (
        <HandwritingToolbar
          settings={toolSettings}
          onChangeSettings={onChangeToolSettings}
          canUndo={strokes.length > 0}
          hasStrokes={strokes.length > 0}
          onUndo={() => onChangeStrokes(strokes.slice(0, -1))}
          onClearAll={() => onChangeStrokes([])}
          clearLabel="注釈を全消去"
          compact
        />
      )}

      {/* 画像＋%比率マスクレイヤー＋透明手書きCanvasレイヤー */}
      <div className="rounded-xl border border-slate-200 bg-slate-100/60 overflow-hidden">
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          style={{
            touchAction:
              !isMemorizeMode && editSubMode === 'mask' ? 'none' : 'auto',
          }}
          className={`relative w-full select-none ${
            !isMemorizeMode && editSubMode === 'mask' ? 'cursor-crosshair' : ''
          }`}
        >
          {/* ベース画像（常に幅100%・アスペクト比維持） */}
          <img
            src={dataUrl}
            alt="ノート取り込み図表"
            draggable={false}
            className="block w-full h-auto select-none pointer-events-none"
          />

          {/* 自由マスク（マスキングテープ）レイヤー */}
          {!hideMaskFramesTemp && (
            <div className="absolute inset-0 z-10 pointer-events-none">
              {masks.map((mask, idx) => {
                const itemId = buildReviewItemId(
                  noteId,
                  blockId,
                  `mask:${mask.id}`,
                );
                const colorMeta = MASK_COLOR_META[mask.color];
                const mastery = getMastery(itemId);
                const masteryMeta = MASTERY_META[mastery];
                const isFocused = focusedItemId === itemId;
                const isSelectedInEdit =
                  !isMemorizeMode &&
                  editSubMode === 'mask' &&
                  selectedMaskId === mask.id;

                if (isMemorizeMode) {
                  const hidden = isItemHidden(itemId, mask.color);
                  const showPopupAbove = mask.y > 12;

                  return (
                    <div
                      key={mask.id}
                      data-item-id={itemId}
                      style={{
                        left: `${mask.x}%`,
                        top: `${mask.y}%`,
                        width: `${mask.width}%`,
                        height: `${mask.height}%`,
                      }}
                      className="absolute pointer-events-auto"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFocusItem(itemId);
                          onToggleItem(itemId, mask.color);
                        }}
                        title={
                          hidden
                            ? 'タップしてマスクをめくる'
                            : 'タップして再びマスクで隠す'
                        }
                        style={
                          hidden
                            ? {
                                backgroundImage:
                                  'repeating-linear-gradient(135deg, rgba(255,255,255,0.14) 0px, rgba(255,255,255,0.14) 8px, transparent 8px, transparent 16px)',
                              }
                            : undefined
                        }
                        className={`w-full h-full rounded-md transition-all cursor-pointer flex items-center justify-between px-1.5 overflow-hidden ${
                          hidden
                            ? `${colorMeta.hiddenBg} ${colorMeta.hiddenHover} border-2 ${colorMeta.hiddenBorder} shadow-sm`
                            : `bg-white/15 hover:bg-white/30 border-2 border-dashed ${colorMeta.hiddenBorder}`
                        } ${
                          isFocused ? 'ring-2 ring-indigo-600 ring-offset-1' : ''
                        }`}
                      >
                        <span
                          className={`text-[10px] font-extrabold px-1 rounded ${
                            hidden
                              ? 'bg-black/20 text-white'
                              : 'bg-white/85 text-slate-700 shadow-2xs'
                          }`}
                        >
                          {idx + 1}
                        </span>

                        {mastery !== 'unrated' && hidden && (
                          <span
                            className={`inline-flex items-center justify-center w-4 h-4 rounded-xs text-[10px] font-bold shrink-0 ${masteryMeta.hiddenBadgeCls}`}
                          >
                            {masteryMeta.symbol}
                          </span>
                        )}
                      </button>

                      {/* めくった状態ではすぐそばに理解度 ○・△・✕ ボタンをフロート表示 */}
                      {!hidden && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute right-0 z-30 bg-white/95 backdrop-blur-xs rounded-lg shadow-md border border-slate-200 px-1.5 py-0.5 flex items-center gap-1 ${
                            showPopupAbove
                              ? 'bottom-full mb-1'
                              : 'top-full mt-1'
                          }`}
                        >
                          <MasteryButtons
                            mastery={mastery}
                            size="xs"
                            onChange={(next) => {
                              onFocusItem(itemId);
                              onRateMastery(itemId, next);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                }

                // 編集モード時のマスク矩形（移動＆リサイズ対応）
                return (
                  <div
                    key={mask.id}
                    style={{
                      left: `${mask.x}%`,
                      top: `${mask.y}%`,
                      width: `${mask.width}%`,
                      height: `${mask.height}%`,
                      touchAction: 'none',
                    }}
                    onPointerDown={(e) => {
                      if (editSubMode !== 'mask') return;
                      e.preventDefault();
                      e.stopPropagation();
                      const pos = getStagePct(e.clientX, e.clientY);
                      if (!pos) return;
                      stageRef.current?.setPointerCapture(e.pointerId);
                      setSelectedMaskId(mask.id);
                      setDragAction({
                        kind: 'move',
                        pointerId: e.pointerId,
                        maskId: mask.id,
                        startPctX: pos.x,
                        startPctY: pos.y,
                        origX: mask.x,
                        origY: mask.y,
                        width: mask.width,
                        height: mask.height,
                      });
                    }}
                    className={`absolute rounded-md border-2 transition-shadow ${
                      editSubMode === 'mask'
                        ? 'pointer-events-auto cursor-move'
                        : 'pointer-events-none opacity-70'
                    } ${
                      mask.color === 'red'
                        ? 'bg-rose-500/55 border-rose-600'
                        : mask.color === 'blue'
                          ? 'bg-blue-500/55 border-blue-600'
                          : 'bg-emerald-500/55 border-emerald-600'
                    } ${
                      isSelectedInEdit
                        ? 'ring-2 ring-indigo-600 ring-offset-1 shadow-md z-20'
                        : 'z-10'
                    }`}
                  >
                    <div className="w-full h-full flex items-center justify-between px-1.5 overflow-hidden text-white text-[11px] font-bold drop-shadow-xs">
                      <span className="truncate">
                        #{idx + 1} {mask.label ?? ''}
                      </span>
                    </div>

                    {/* 右下リサイズハンドル */}
                    {editSubMode === 'mask' && (
                      <div
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const pos = getStagePct(e.clientX, e.clientY);
                          if (!pos) return;
                          stageRef.current?.setPointerCapture(e.pointerId);
                          setSelectedMaskId(mask.id);
                          setDragAction({
                            kind: 'resize',
                            pointerId: e.pointerId,
                            maskId: mask.id,
                            startPctX: pos.x,
                            startPctY: pos.y,
                            origX: mask.x,
                            origY: mask.y,
                            origW: mask.width,
                            origH: mask.height,
                          });
                        }}
                        title="ドラッグしてサイズ変更"
                        className="absolute -right-1.5 -bottom-1.5 w-4 h-4 rounded-full bg-white border-2 border-indigo-600 shadow cursor-nwse-resize"
                      />
                    )}
                  </div>
                );
              })}

              {/* 新規ドラッグ作成中のプレビュー枠 */}
              {dragAction?.kind === 'create' && (
                <div
                  style={{
                    left: `${Math.min(dragAction.startPctX, dragAction.currPctX)}%`,
                    top: `${Math.min(dragAction.startPctY, dragAction.currPctY)}%`,
                    width: `${Math.abs(dragAction.currPctX - dragAction.startPctX)}%`,
                    height: `${Math.abs(dragAction.currPctY - dragAction.startPctY)}%`,
                  }}
                  className={`absolute rounded-md border-2 border-dashed ${
                    newMaskColor === 'red'
                      ? 'bg-rose-500/40 border-rose-600'
                      : newMaskColor === 'blue'
                        ? 'bg-blue-500/40 border-blue-600'
                        : 'bg-emerald-500/40 border-emerald-600'
                  }`}
                />
              )}
            </div>
          )}

          {/* 手書き注釈 Canvas レイヤー */}
          <div
            className={`absolute inset-0 z-20 ${
              isHandwritingInteractive
                ? 'pointer-events-auto'
                : 'pointer-events-none'
            }`}
          >
            <HandwritingCanvasLayer
              strokes={strokes}
              onChangeStrokes={onChangeStrokes}
              interactive={isHandwritingInteractive}
              toolSettings={toolSettings}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

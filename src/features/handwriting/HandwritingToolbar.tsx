import { Eraser, Hand, PenTool, RotateCcw, Trash2 } from 'lucide-react';
import type { HandwritingToolState } from '../../types';

export const PEN_COLORS = [
  { value: '#0f172a', label: '黒' },
  { value: '#ef4444', label: '赤' },
  { value: '#2563eb', label: '青' },
  { value: '#059669', label: '緑' },
  { value: 'rgba(250, 204, 21, 0.55)', label: '蛍光黄', swatch: '#facc15' },
];

export const PEN_WIDTHS = [
  { value: 2.5, label: '細', dotClass: 'w-1.5 h-1.5' },
  { value: 4.5, label: '標準', dotClass: 'w-2.5 h-2.5' },
  { value: 8.5, label: '太', dotClass: 'w-3.5 h-3.5' },
];

interface HandwritingToolbarProps {
  settings: HandwritingToolState;
  onChangeSettings: (next: HandwritingToolState) => void;
  canUndo: boolean;
  hasStrokes: boolean;
  onUndo: () => void;
  onClearAll: () => void;
  clearLabel?: string;
  compact?: boolean;
}

export function HandwritingToolbar({
  settings,
  onChangeSettings,
  canUndo,
  hasStrokes,
  onUndo,
  onClearAll,
  clearLabel = '全消去',
  compact = false,
}: HandwritingToolbarProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100/90 border border-slate-200 text-xs ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {/* ペン / 消しゴム切替 */}
        <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
          <button
            type="button"
            onClick={() => onChangeSettings({ ...settings, tool: 'pen' })}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              settings.tool === 'pen'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            ペン
          </button>
          <button
            type="button"
            onClick={() => onChangeSettings({ ...settings, tool: 'eraser' })}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              settings.tool === 'eraser'
                ? 'bg-slate-800 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            消しゴム
          </button>
        </div>

        {/* ペン色選択 */}
        {settings.tool === 'pen' && (
          <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-white border border-slate-200">
            {PEN_COLORS.map((c) => {
              const active = settings.color === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  title={`ペン色: ${c.label}`}
                  aria-label={`ペン色: ${c.label}`}
                  onClick={() =>
                    onChangeSettings({ ...settings, color: c.value })
                  }
                  style={{ backgroundColor: c.swatch ?? c.value }}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform border border-black/15 ${
                    active
                      ? 'ring-2 ring-indigo-600 ring-offset-1 scale-110'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* ペンの太さ */}
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-white border border-slate-200 p-0.5">
          {PEN_WIDTHS.map((w) => {
            const active = settings.width === w.value;
            return (
              <button
                key={w.value}
                type="button"
                title={`太さ: ${w.label}`}
                onClick={() =>
                  onChangeSettings({ ...settings, width: w.value })
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`rounded-full ${w.dotClass} ${
                    active ? 'bg-white' : 'bg-slate-700'
                  }`}
                />
                <span>{w.label}</span>
              </button>
            );
          })}
        </div>

        {/* パームリジェクション ON/OFF */}
        <button
          type="button"
          onClick={() =>
            onChangeSettings({
              ...settings,
              palmRejection: !settings.palmRejection,
            })
          }
          title={
            settings.palmRejection
              ? 'パームリジェクションON：スタイラス(pen)やマウスで描画し、指タッチ(touch)はスクロール・マスクタップに割り当てます'
              : 'パームリジェクションOFF：指タッチでもそのまま手書き描画できます'
          }
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
            settings.palmRejection
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          <span>
            パームリジェクション: {settings.palmRejection ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* Undo & 全消去 */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="1手戻る (Undo)"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-200 font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          1手戻る
        </button>

        <button
          type="button"
          disabled={!hasStrokes}
          onClick={onClearAll}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 border border-rose-200 font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {clearLabel}
        </button>
      </div>
    </div>
  );
}

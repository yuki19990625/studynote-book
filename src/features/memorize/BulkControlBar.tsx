import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Filter,
  Flame,
} from 'lucide-react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type {
  ColorFilterMode,
  MasteryLevel,
  MemorizeItemDescriptor,
  ReviewItemState,
} from '../../types';

interface BulkControlBarProps {
  isMemorizeMode: boolean;
  totalItemsCount: number;
  weakOrFuzzyCount: number;
  colorFilter: ColorFilterMode;
  weakOnlyFilter: boolean;
  onHideAll: () => void;
  onShowAll: () => void;
  onChangeColorFilter: (mode: ColorFilterMode) => void;
  onToggleWeakOnly: () => void;
  focusedItem: MemorizeItemDescriptor | null;
  focusedIndex: number;
  focusedMastery: MasteryLevel;
  focusedReviewState?: ReviewItemState;
  onStepFocus: (delta: -1 | 1) => void;
  onToggleFocusedReveal: () => void;
  onRateFocused: (next: MasteryLevel) => void;
}

const COLOR_FILTER_OPTIONS: Array<{
  mode: ColorFilterMode;
  label: string;
  dotColors: string[];
}> = [
  {
    mode: 'all',
    label: '全色',
    dotColors: ['bg-rose-500', 'bg-blue-500', 'bg-emerald-500'],
  },
  {
    mode: 'red_only',
    label: '赤のみ隠す',
    dotColors: ['bg-rose-500'],
  },
  {
    mode: 'red_blue',
    label: '赤＋青',
    dotColors: ['bg-rose-500', 'bg-blue-500'],
  },
];

export function BulkControlBar({
  isMemorizeMode,
  totalItemsCount,
  weakOrFuzzyCount,
  colorFilter,
  weakOnlyFilter,
  onHideAll,
  onShowAll,
  onChangeColorFilter,
  onToggleWeakOnly,
  focusedItem,
  focusedIndex,
  focusedMastery,
  focusedReviewState,
  onStepFocus,
  onToggleFocusedReveal,
  onRateFocused,
}: BulkControlBarProps) {
  return (
    <div className="bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-2.5 space-y-2 sticky top-0 z-20 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* 左側：一括開閉 ＆ 色フィルター ＆ ✕・△だけ隠す */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onHideAll}
            disabled={!isMemorizeMode}
            title={
              isMemorizeMode
                ? '現在のフィルター対象をすべてマスクで隠します'
                : '暗記モードに切り替えると使用できます'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <EyeOff className="w-3.5 h-3.5" />
            すべて隠す
          </button>

          <button
            type="button"
            onClick={onShowAll}
            disabled={!isMemorizeMode}
            title={
              isMemorizeMode
                ? 'ノート内のすべてのマスク・解答を一括表示します'
                : '暗記モードに切り替えると使用できます'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Eye className="w-3.5 h-3.5" />
            すべて表示
          </button>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-200 mx-0.5" />

          {/* 色フィルター */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <span className="inline-flex items-center gap-1 px-2 text-[11px] font-medium text-slate-500">
              <Filter className="w-3 h-3" />
              色:
            </span>
            {COLOR_FILTER_OPTIONS.map((opt) => {
              const active = colorFilter === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  disabled={!isMemorizeMode}
                  onClick={() => onChangeColorFilter(opt.mode)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center -space-x-0.5">
                    {opt.dotColors.map((dc, idx) => (
                      <span
                        key={idx}
                        className={`w-2 h-2 rounded-full ring-1 ring-white ${dc}`}
                      />
                    ))}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* ✕・△だけ隠す */}
          <button
            type="button"
            disabled={!isMemorizeMode}
            onClick={onToggleWeakOnly}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              weakOnlyFilter
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : 'bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border-slate-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>✕・△だけ隠す</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                weakOnlyFilter
                  ? 'bg-white/20 text-white'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              {weakOrFuzzyCount}
            </span>
          </button>
        </div>

        {/* 右側：暗記モード時のフォーカス＆クイック操作 */}
        {isMemorizeMode && totalItemsCount > 0 && (
          <div className="flex items-center gap-2 text-xs bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onStepFocus(-1)}
                title="前の暗記項目へ移動"
                className="p-0.5 rounded hover:bg-indigo-100 text-indigo-700 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-semibold text-indigo-900 tabular-nums">
                {focusedIndex >= 0 ? focusedIndex + 1 : 1} / {totalItemsCount}
              </span>
              <button
                type="button"
                onClick={() => onStepFocus(1)}
                title="次の暗記項目へ移動"
                className="p-0.5 rounded hover:bg-indigo-100 text-indigo-700 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {focusedItem && (
              <>
                <button
                  type="button"
                  onClick={onToggleFocusedReveal}
                  className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                  title="Spaceキーでも開閉できます"
                >
                  開閉 (Space)
                </button>
                <MasteryButtons
                  mastery={focusedMastery}
                  reviewState={focusedReviewState}
                  showIntervalLabel={true}
                  onChange={onRateFocused}
                />
              </>
            )}
          </div>
        )}
      </div>

      {isMemorizeMode && weakOnlyFilter && weakOrFuzzyCount === 0 && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
          このノートには現在「✕（苦手）」または「△（あいまい）」の項目がありません（各マスクの評価ボタンで記録すると対象になります）。
        </div>
      )}
    </div>
  );
}

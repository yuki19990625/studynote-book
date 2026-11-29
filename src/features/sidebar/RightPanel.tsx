import {
  Award,
  CheckSquare,
  HelpCircle,
  Keyboard,
  ListTree,
  Printer,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import type {
  ColorFilterMode,
  MasteryLevel,
  MemorizeItemDescriptor,
  OutlineHeading,
  QuestionMemo,
  TimerLapRecord,
} from '../../types';
import { TimerPanelSection } from '../timer/TimerWidgets';
import type { StudyTimerController } from '../timer/useStudyTimer';

interface RightPanelProps {
  timer: StudyTimerController;
  currentNoteId?: string;
  currentNoteTitle?: string;
  lapRecords: TimerLapRecord[];
  onOpenPrintModal: () => void;
  memorizeItems: MemorizeItemDescriptor[];
  getMastery: (itemId: string) => MasteryLevel;
  outline: OutlineHeading[];
  questionMemos: QuestionMemo[];
  onToggleMemoResolved: (memoId: string, resolved: boolean) => void;
  isMemorizeMode: boolean;
  colorFilter: ColorFilterMode;
  weakOnlyFilter: boolean;
  onHideAll: () => void;
  onShowAll: () => void;
  onChangeColorFilter: (mode: ColorFilterMode) => void;
  onToggleWeakOnly: () => void;
  onClosePanel?: () => void;
}

export function RightPanel({
  timer,
  currentNoteId,
  currentNoteTitle,
  lapRecords,
  onOpenPrintModal,
  memorizeItems,
  getMastery,
  outline,
  questionMemos,
  onToggleMemoResolved,
  isMemorizeMode,
  colorFilter,
  weakOnlyFilter,
  onHideAll,
  onShowAll,
  onChangeColorFilter,
  onToggleWeakOnly,
  onClosePanel,
}: RightPanelProps) {
  const total = memorizeItems.length;
  let masteredCount = 0;
  let fuzzyCount = 0;
  let weakCount = 0;
  let unratedCount = 0;

  for (const item of memorizeItems) {
    const m = getMastery(item.itemId);
    if (m === 'mastered') masteredCount++;
    else if (m === 'fuzzy') fuzzyCount++;
    else if (m === 'weak') weakCount++;
    else unratedCount++;
  }

  const masteryRate = total > 0 ? Math.round((masteredCount / total) * 100) : 0;

  const statusBadge =
    total === 0
      ? { label: '暗記項目なし', cls: 'bg-slate-100 text-slate-600' }
      : masteryRate >= 80
        ? { label: '仕上がり良好', cls: 'bg-emerald-100 text-emerald-800' }
        : masteryRate >= 50
          ? { label: 'あと一歩', cls: 'bg-amber-100 text-amber-800' }
          : { label: '重点復習', cls: 'bg-rose-100 text-rose-800' };

  const handleJumpToHeading = (targetId: string) => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (window.innerWidth < 1024) {
      onClosePanel?.();
    }
  };

  return (
    <aside className="h-full flex flex-col bg-white border-l border-slate-200 text-slate-800">
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <span className="font-bold text-sm text-slate-900">
          ノート分析・目次パネル
        </span>
        {onClosePanel && (
          <button
            type="button"
            onClick={onClosePanel}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="右パネルを閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* 0. 常駐内蔵タイマー（ポモドーロ／試験計測／周回ストップウォッチ） */}
        <TimerPanelSection
          timer={timer}
          currentNoteId={currentNoteId}
          currentNoteTitle={currentNoteTitle}
          lapRecords={lapRecords}
        />

        {/* 1. ノートの暗記達成率 */}
        <section className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Award className="w-4 h-4 text-indigo-600" />
              <span>ノートの暗記達成率</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {masteryRate}
              <span className="text-base font-bold text-slate-500 ml-0.5">
                %
              </span>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              ○ {masteredCount} / 全 {total} 項目
            </div>
          </div>

          {/* 4色スタックバー */}
          <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden flex">
            {total > 0 && (
              <>
                <div
                  style={{ width: `${(masteredCount / total) * 100}%` }}
                  className="bg-emerald-500 transition-all duration-300"
                  title={`覚えた (○): ${masteredCount}件`}
                />
                <div
                  style={{ width: `${(fuzzyCount / total) * 100}%` }}
                  className="bg-amber-400 transition-all duration-300"
                  title={`あいまい (△): ${fuzzyCount}件`}
                />
                <div
                  style={{ width: `${(weakCount / total) * 100}%` }}
                  className="bg-rose-500 transition-all duration-300"
                  title={`苦手 (✕): ${weakCount}件`}
                />
              </>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200/80 py-1.5">
              <div className="font-bold text-emerald-700">○ 覚えた</div>
              <div className="font-extrabold text-slate-900 tabular-nums">
                {masteredCount}
              </div>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-200/80 py-1.5">
              <div className="font-bold text-amber-700">△ 微妙</div>
              <div className="font-extrabold text-slate-900 tabular-nums">
                {fuzzyCount}
              </div>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200/80 py-1.5">
              <div className="font-bold text-rose-700">✕ 苦手</div>
              <div className="font-extrabold text-slate-900 tabular-nums">
                {weakCount}
              </div>
            </div>
            <div className="rounded-lg bg-white border border-slate-200 py-1.5">
              <div className="font-medium text-slate-500">未評価</div>
              <div className="font-bold text-slate-700 tabular-nums">
                {unratedCount}
              </div>
            </div>
          </div>
        </section>

        {/* 2. クイック一括操作 */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
            <span>赤シート一括操作</span>
          </div>
          <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!isMemorizeMode}
                onClick={onHideAll}
                className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold cursor-pointer disabled:cursor-not-allowed"
              >
                すべて隠す
              </button>
              <button
                type="button"
                disabled={!isMemorizeMode}
                onClick={onShowAll}
                className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold cursor-pointer disabled:cursor-not-allowed"
              >
                すべて表示
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'all', label: '全色' },
                  { id: 'red_only', label: '赤のみ' },
                  { id: 'red_blue', label: '赤＋青' },
                ] as Array<{ id: ColorFilterMode; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={!isMemorizeMode}
                  onClick={() => onChangeColorFilter(item.id)}
                  className={`py-1 rounded-md font-semibold border cursor-pointer disabled:opacity-40 ${
                    colorFilter === item.id
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!isMemorizeMode}
              onClick={onToggleWeakOnly}
              className={`w-full py-1.5 px-2.5 rounded-lg font-semibold border cursor-pointer disabled:opacity-40 ${
                weakOnlyFilter
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50'
              }`}
            >
              ✕・△だけ隠す（弱点集中）
            </button>

            <button
              type="button"
              onClick={onOpenPrintModal}
              className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              テスト用紙 印刷／PDF出力
            </button>
          </div>
        </section>

        {/* 3. 目次（アウトライン） */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <ListTree className="w-3.5 h-3.5 text-indigo-600" />
            <span>目次</span>
          </div>
          {outline.length === 0 ? (
            <p className="text-xs text-slate-400 px-1">
              見出し（# / ##）やQ&amp;Aを追加すると目次が表示されます。
            </p>
          ) : (
            <ul className="space-y-1 text-xs">
              {outline.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => handleJumpToHeading(h.id)}
                    className={`w-full text-left py-1.5 px-2 rounded-lg hover:bg-slate-100 text-slate-700 hover:text-indigo-700 truncate transition-colors cursor-pointer ${
                      h.level === 1
                        ? 'font-bold'
                        : h.level === 2
                          ? 'pl-4 font-medium'
                          : 'pl-6 text-slate-600'
                    }`}
                  >
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 4. このノートの「？あとで調べる」付箋 */}
        {questionMemos.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
              <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
              <span>あとで調べる付箋 ({questionMemos.length})</span>
            </div>
            <div className="space-y-1.5">
              {questionMemos.map((memo) => (
                <button
                  key={memo.id}
                  type="button"
                  onClick={() => onToggleMemoResolved(memo.id, !memo.resolved)}
                  className={`w-full text-left flex items-start gap-2 p-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                    memo.resolved
                      ? 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                      : 'bg-amber-50/70 border-amber-200 text-amber-950 hover:bg-amber-100/60'
                  }`}
                >
                  {memo.resolved ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{memo.text}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 5. キーボードショートカット早見表 */}
        <section className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <Keyboard className="w-3.5 h-3.5 text-slate-500" />
            <span>ショートカット</span>
          </div>
          <div className="space-y-1.5 text-[11px] text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span>選択語句をマスク化</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                Ctrl/⌘ + M
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>トグルQ&amp;Aを追加</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                Ctrl/⌘ + Shift + Q
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>暗記マスクを開閉</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                Space
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>理解度 ○ / △ / ✕ 記録</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                1 / 2 / 3
              </kbd>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}

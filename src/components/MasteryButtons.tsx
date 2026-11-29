import type { MouseEvent } from 'react';
import { computeNextIntervalDays } from '../db/database';
import type { MasteryLevel, ReviewGrade, ReviewItemState } from '../types';

interface MasteryButtonsProps {
  mastery: MasteryLevel;
  onChange: (next: MasteryLevel) => void;
  onSelectGrade?: (grade: ReviewGrade) => void;
  reviewState?: ReviewItemState;
  size?: 'xs' | 'sm' | 'lg';
  showIntervalLabel?: boolean;
}

const OPTIONS: Array<{
  value: Exclude<MasteryLevel, 'unrated'>;
  grade: ReviewGrade;
  symbol: string;
  shortWord: string;
  baseDays: number;
  title: string;
  activeCls: string;
  idleCls: string;
}> = [
  {
    value: 'mastered',
    grade: 'easy',
    symbol: '○',
    shortWord: '余裕',
    baseDays: 7,
    title: '余裕（+7日〜 / ショートカット: 1）',
    activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    idleCls:
      'bg-white text-emerald-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300',
  },
  {
    value: 'fuzzy',
    grade: 'normal',
    symbol: '△',
    shortWord: '普通',
    baseDays: 3,
    title: '普通（+3日〜 / ショートカット: 2）',
    activeCls: 'bg-amber-500 text-white border-amber-500 shadow-xs',
    idleCls:
      'bg-white text-amber-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300',
  },
  {
    value: 'weak',
    grade: 'hard',
    symbol: '✕',
    shortWord: '苦手',
    baseDays: 1,
    title: '苦手（+1日 / ショートカット: 3）',
    activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    idleCls:
      'bg-white text-rose-700 border-slate-200 hover:bg-rose-50 hover:border-rose-300',
  },
];

export function MasteryButtons({
  mastery,
  onChange,
  onSelectGrade,
  reviewState,
  size = 'sm',
  showIntervalLabel = false,
}: MasteryButtonsProps) {
  const handleClick = (
    e: MouseEvent<HTMLButtonElement>,
    opt: (typeof OPTIONS)[number],
  ) => {
    e.stopPropagation();
    if (onSelectGrade) {
      onSelectGrade(opt.grade);
      return;
    }
    onChange(mastery === opt.value ? 'unrated' : opt.value);
  };

  if (size === 'lg' || showIntervalLabel) {
    return (
      <span
        className="inline-flex flex-wrap items-center gap-1.5 align-middle select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {OPTIONS.map((opt) => {
          const isActive = mastery === opt.value;
          const nextDays = computeNextIntervalDays(reviewState, opt.grade);
          return (
            <button
              key={opt.value}
              type="button"
              title={opt.title}
              onClick={(e) => handleClick(e, opt)}
              className={`inline-flex items-center gap-1 rounded-lg border font-bold transition-all cursor-pointer ${
                size === 'lg'
                  ? 'px-4 py-2.5 text-sm'
                  : 'px-2 py-1 text-[11px]'
              } ${isActive ? opt.activeCls : opt.idleCls}`}
            >
              <span>{opt.symbol}</span>
              <span>{opt.shortWord}</span>
              <span
                className={`text-[10px] font-semibold opacity-85 ${
                  size === 'lg' ? 'ml-0.5 text-xs' : ''
                }`}
              >
                (+{nextDays}日)
              </span>
            </button>
          );
        })}
      </span>
    );
  }

  const sizeCls =
    size === 'xs'
      ? 'w-5 h-5 text-[11px] leading-none rounded'
      : 'w-6 h-6 text-xs leading-none rounded-md';

  return (
    <span
      className="inline-flex items-center gap-0.5 align-middle select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {OPTIONS.map((opt) => {
        const isActive = mastery === opt.value;
        const nextDays = computeNextIntervalDays(reviewState, opt.grade);
        return (
          <button
            key={opt.value}
            type="button"
            title={`${opt.symbol} ${opt.shortWord} (+${nextDays}日)`}
            aria-label={`${opt.symbol} ${opt.shortWord} (+${nextDays}日)`}
            onClick={(e) => handleClick(e, opt)}
            className={`inline-flex items-center justify-center font-bold border transition-colors cursor-pointer ${sizeCls} ${
              isActive ? opt.activeCls : opt.idleCls
            }`}
          >
            {opt.symbol}
          </button>
        );
      })}
    </span>
  );
}

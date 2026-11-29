import type { MouseEvent } from 'react';
import type { MasteryLevel } from '../types';

interface MasteryButtonsProps {
  mastery: MasteryLevel;
  onChange: (next: MasteryLevel) => void;
  size?: 'xs' | 'sm';
}

const OPTIONS: Array<{
  value: Exclude<MasteryLevel, 'unrated'>;
  symbol: string;
  title: string;
  activeCls: string;
  idleCls: string;
}> = [
  {
    value: 'mastered',
    symbol: '○',
    title: '覚えた (ショートカット: 1)',
    activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    idleCls:
      'bg-white text-emerald-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300',
  },
  {
    value: 'fuzzy',
    symbol: '△',
    title: 'あいまい (ショートカット: 2)',
    activeCls: 'bg-amber-500 text-white border-amber-500 shadow-xs',
    idleCls:
      'bg-white text-amber-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300',
  },
  {
    value: 'weak',
    symbol: '✕',
    title: '苦手 (ショートカット: 3)',
    activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    idleCls:
      'bg-white text-rose-700 border-slate-200 hover:bg-rose-50 hover:border-rose-300',
  },
];

export function MasteryButtons({
  mastery,
  onChange,
  size = 'sm',
}: MasteryButtonsProps) {
  const handleClick = (
    e: MouseEvent<HTMLButtonElement>,
    target: Exclude<MasteryLevel, 'unrated'>,
  ) => {
    e.stopPropagation();
    onChange(mastery === target ? 'unrated' : target);
  };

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
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.title}
            aria-label={opt.title}
            onClick={(e) => handleClick(e, opt.value)}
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

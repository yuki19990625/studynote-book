import type { MaskColor, MasteryLevel } from '../types';

export const MASK_COLOR_META: Record<
  MaskColor,
  {
    label: string;
    shortLabel: string;
    subLabel: string;
    hiddenBg: string;
    hiddenHover: string;
    hiddenBorder: string;
    revealedBg: string;
    revealedText: string;
    revealedBorder: string;
    dotBg: string;
    accentBorder: string;
    badgeCls: string;
  }
> = {
  red: {
    label: '赤（最重要）',
    shortLabel: '赤',
    subLabel: '最重要語句',
    hiddenBg: 'bg-rose-500 text-rose-500',
    hiddenHover: 'hover:bg-rose-600',
    hiddenBorder: 'border-rose-600',
    revealedBg: 'bg-rose-50',
    revealedText: 'text-rose-700',
    revealedBorder: 'border-rose-300',
    dotBg: 'bg-rose-500',
    accentBorder: 'border-l-rose-500',
    badgeCls: 'bg-rose-100 text-rose-700 border-rose-200',
  },
  blue: {
    label: '青（数値・年号）',
    shortLabel: '青',
    subLabel: '数値・年号',
    hiddenBg: 'bg-blue-500 text-blue-500',
    hiddenHover: 'hover:bg-blue-600',
    hiddenBorder: 'border-blue-600',
    revealedBg: 'bg-blue-50',
    revealedText: 'text-blue-700',
    revealedBorder: 'border-blue-300',
    dotBg: 'bg-blue-500',
    accentBorder: 'border-l-blue-500',
    badgeCls: 'bg-blue-100 text-blue-700 border-blue-200',
  },
  green: {
    label: '緑（補足）',
    shortLabel: '緑',
    subLabel: '人物・補足',
    hiddenBg: 'bg-emerald-500 text-emerald-500',
    hiddenHover: 'hover:bg-emerald-600',
    hiddenBorder: 'border-emerald-600',
    revealedBg: 'bg-emerald-50',
    revealedText: 'text-emerald-700',
    revealedBorder: 'border-emerald-300',
    dotBg: 'bg-emerald-500',
    accentBorder: 'border-l-emerald-500',
    badgeCls: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
};

export const MASTERY_META: Record<
  MasteryLevel,
  {
    symbol: string;
    label: string;
    pillCls: string;
    hiddenBadgeCls: string;
  }
> = {
  mastered: {
    symbol: '○',
    label: '覚えた',
    pillCls: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    hiddenBadgeCls: 'bg-emerald-100 text-emerald-800',
  },
  fuzzy: {
    symbol: '△',
    label: 'あいまい',
    pillCls: 'bg-amber-100 text-amber-800 border-amber-300',
    hiddenBadgeCls: 'bg-amber-100 text-amber-800',
  },
  weak: {
    symbol: '✕',
    label: '苦手',
    pillCls: 'bg-rose-100 text-rose-800 border-rose-300',
    hiddenBadgeCls: 'bg-rose-100 text-rose-800',
  },
  unrated: {
    symbol: '−',
    label: '未評価',
    pillCls: 'bg-slate-100 text-slate-500 border-slate-200',
    hiddenBadgeCls: 'bg-white/25 text-white',
  },
};

export const SUBJECT_PRESET_COLORS = [
  '#4f46e5', // インディゴ
  '#e11d48', // ローズ
  '#2563eb', // ブルー
  '#059669', // エメラルド
  '#d97706', // アンバー
  '#7c3aed', // バイオレット
  '#0891b2', // シアン
  '#475569', // スレート
];

import {
  ArrowUpDown,
  BarChart3,
  CalendarClock,
  ExternalLink,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Note, ReviewItemState, Subject } from '../../types';
import { extractNoteMemorizeItems } from '../../utils/markdownParser';

interface HeatmapDashboardViewProps {
  subjects: Subject[];
  notes: Note[];
  reviewItems: ReviewItemState[];
  onUpdateSubjectExamDate: (
    subjectId: string,
    examDate?: string,
  ) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onStartNoteQuiz: (noteId: string) => void;
}

function getExamCountdownInfo(examDate?: string): {
  label: string;
  daysLeft: number | null;
  urgent: boolean;
} {
  if (!examDate) {
    return { label: '試験日未設定', daysLeft: null, urgent: false };
  }
  const target = new Date(`${examDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) {
    return { label: '試験日未設定', daysLeft: null, urgent: false };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (diffDays > 0) {
    return {
      label: `あと ${diffDays} 日`,
      daysLeft: diffDays,
      urgent: diffDays <= 7,
    };
  }
  if (diffDays === 0) {
    return { label: '試験当日！', daysLeft: 0, urgent: true };
  }
  return {
    label: `終了 (${Math.abs(diffDays)}日前)`,
    daysLeft: diffDays,
    urgent: false,
  };
}

export function HeatmapDashboardView({
  subjects,
  notes,
  reviewItems,
  onUpdateSubjectExamDate,
  onOpenNote,
  onStartNoteQuiz,
}: HeatmapDashboardViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | 'all'>(
    'all',
  );
  const [sortOrder, setSortOrder] = useState<
    'rate_asc' | 'rate_desc' | 'updated_desc'
  >('rate_asc');

  const masteryMap = useMemo(() => {
    const map = new Map<string, ReviewItemState['mastery']>();
    for (const r of reviewItems) {
      map.set(r.itemId, r.mastery);
    }
    return map;
  }, [reviewItems]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  // 各ノートの達成率・内訳を算出
  const noteCards = useMemo(() => {
    const computed = notes
      .filter((n) =>
        selectedSubjectId === 'all' ? true : n.subjectId === selectedSubjectId,
      )
      .map((note) => {
        const items = extractNoteMemorizeItems(note);
        const total = items.length;
        let mastered = 0;
        let fuzzy = 0;
        let weak = 0;

        for (const item of items) {
          const m = masteryMap.get(item.itemId) ?? 'unrated';
          if (m === 'mastered') mastered++;
          else if (m === 'fuzzy') fuzzy++;
          else if (m === 'weak') weak++;
        }

        const rate = total > 0 ? Math.round((mastered / total) * 100) : 0;
        const level: 'red' | 'yellow' | 'green' =
          rate >= 80 ? 'green' : rate >= 50 ? 'yellow' : 'red';

        return {
          note,
          subject: subjectMap.get(note.subjectId),
          total,
          mastered,
          fuzzy,
          weak,
          unrated: Math.max(0, total - mastered - fuzzy - weak),
          rate,
          level,
        };
      });

    computed.sort((a, b) => {
      if (sortOrder === 'rate_asc') {
        if (a.rate !== b.rate) return a.rate - b.rate;
        return b.weak - a.weak;
      }
      if (sortOrder === 'rate_desc') {
        return b.rate - a.rate;
      }
      return b.note.updatedAt - a.note.updatedAt;
    });

    return computed;
  }, [notes, selectedSubjectId, masteryMap, subjectMap, sortOrder]);

  const redCount = noteCards.filter((c) => c.level === 'red').length;
  const yellowCount = noteCards.filter((c) => c.level === 'yellow').length;
  const greenCount = noteCards.filter((c) => c.level === 'green').length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* 1. 科目別 試験日カウントダウン・ダッシュボード */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <CalendarClock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                試験日カウントダウン ＆ 単元別「仕上がりヒートマップ」
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                試験までの残り日数を確認し、達成率が低い赤・黄色の単元から優先して攻略しましょう
              </p>
            </div>
          </div>
        </div>

        {/* 科目ごとの試験日カード */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {subjects.map((subj) => {
            const info = getExamCountdownInfo(subj.examDate);
            const subjNoteCount = notes.filter(
              (n) => n.subjectId === subj.id,
            ).length;

            return (
              <div
                key={subj.id}
                className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                  info.urgent
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: subj.color }}
                    />
                    <span className="font-bold text-sm text-slate-900 truncate">
                      {subj.name}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      ({subjNoteCount}単元)
                    </span>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold shrink-0 ${
                      info.daysLeft === null
                        ? 'bg-slate-200/80 text-slate-600'
                        : info.urgent
                          ? 'bg-rose-600 text-white'
                          : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {info.label}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">試験日設定:</span>
                  <input
                    type="date"
                    aria-label={`${subj.name}の試験日`}
                    value={subj.examDate ?? ''}
                    onChange={(e) =>
                      void onUpdateSubjectExamDate(
                        subj.id,
                        e.target.value || undefined,
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. ヒートマップフィルタ・凡例・ソートバー */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* 色分けサマリーバッジ */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 mr-1">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              仕上がり分布:
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-bold">
              赤 (0〜49%): {redCount} 単元
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
              黄 (50〜79%): {yellowCount} 単元
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold">
              緑 (80〜100%): {greenCount} 単元
            </span>
          </div>

          {/* ソート切替 */}
          <div className="flex items-center gap-1.5 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              aria-label="並び替え順"
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(
                  e.target.value as 'rate_asc' | 'rate_desc' | 'updated_desc',
                )
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 focus:outline-none focus:border-indigo-400"
            >
              <option value="rate_asc">達成率が低い順（弱点優先）</option>
              <option value="rate_desc">達成率が高い順</option>
              <option value="updated_desc">最終更新が新しい順</option>
            </select>
          </div>
        </div>

        {/* 科目フィルタボタン */}
        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 text-xs">
          <button
            type="button"
            onClick={() => setSelectedSubjectId('all')}
            className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              selectedSubjectId === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            全科目 ({notes.length})
          </button>
          {subjects.map((s) => {
            const active = selectedSubjectId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSubjectId(s.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: active ? '#ffffff' : s.color }}
                />
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>

        {/* ヒートマップカードグリッド */}
        {noteCards.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            表示対象のノートがありません。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            {noteCards.map((card) => {
              const theme =
                card.level === 'green'
                  ? {
                      cardCls:
                        'bg-emerald-50/75 border-emerald-300 hover:border-emerald-400',
                      barCls: 'bg-emerald-500',
                      badgeCls: 'bg-emerald-600 text-white',
                      statusText: '仕上がり良好',
                    }
                  : card.level === 'yellow'
                    ? {
                        cardCls:
                          'bg-amber-50/75 border-amber-300 hover:border-amber-400',
                        barCls: 'bg-amber-500',
                        badgeCls: 'bg-amber-500 text-white',
                        statusText: 'あと一歩',
                      }
                    : {
                        cardCls:
                          'bg-rose-50/75 border-rose-300 hover:border-rose-400',
                        barCls: 'bg-rose-500',
                        badgeCls: 'bg-rose-600 text-white',
                        statusText: '重点復習',
                      };

              return (
                <div
                  key={card.note.id}
                  onClick={() => onOpenNote(card.note.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpenNote(card.note.id);
                  }}
                  className={`rounded-2xl border-2 p-4 space-y-3 transition-all cursor-pointer shadow-2xs ${theme.cardCls}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-slate-600">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: card.subject?.color ?? '#6366f1',
                          }}
                        />
                        <span className="font-semibold truncate">
                          {card.subject?.name ?? '未分類'}
                        </span>
                      </div>
                      <h3 className="font-extrabold text-base text-slate-900 leading-snug">
                        {card.note.title || '無題のノート'}
                      </h3>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-none">
                        {card.rate}
                        <span className="text-xs font-bold text-slate-600 ml-0.5">
                          %
                        </span>
                      </div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${theme.badgeCls}`}
                      >
                        {theme.statusText}
                      </span>
                    </div>
                  </div>

                  {/* 達成率バー */}
                  <div className="h-2.5 w-full rounded-full bg-white/80 border border-black/5 overflow-hidden">
                    <div
                      style={{ width: `${card.rate}%` }}
                      className={`h-full transition-all duration-300 ${theme.barCls}`}
                    />
                  </div>

                  {/* 内訳とクイックアクション */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700 pt-0.5">
                    <div className="flex items-center gap-2 font-semibold tabular-nums">
                      <span className="text-emerald-800">○ {card.mastered}</span>
                      <span className="text-amber-800">△ {card.fuzzy}</span>
                      <span className="text-rose-800">✕ {card.weak}</span>
                      <span className="text-slate-500">
                        未 {card.unrated} / 計 {card.total}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {card.total > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartNoteQuiz(card.note.id);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 hover:bg-white text-slate-800 border border-slate-300 font-bold cursor-pointer"
                        >
                          <Zap className="w-3 h-3 text-amber-500" />
                          小テスト
                        </button>
                      )}
                      <span className="inline-flex items-center gap-0.5 font-bold text-indigo-700">
                        開く
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

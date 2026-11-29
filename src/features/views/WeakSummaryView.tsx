import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Headphones,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type {
  MasteryLevel,
  ReviewGrade,
  ReviewItemState,
  StudyQuestionItem,
  Subject,
} from '../../types';
import { MASK_COLOR_META, MASTERY_META } from '../../utils/maskStyles';

interface WeakSummaryViewProps {
  allQuestions: StudyQuestionItem[];
  subjects: Subject[];
  reviewItems: ReviewItemState[];
  onRecordGrade: (item: StudyQuestionItem, grade: ReviewGrade) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onStartWeakQuiz: (subjectId: string | 'all') => void;
  onStartWeakAudio: (subjectId: string | 'all') => void;
}

export function WeakSummaryView({
  allQuestions,
  subjects,
  reviewItems,
  onRecordGrade,
  onOpenNote,
  onStartWeakQuiz,
  onStartWeakAudio,
}: WeakSummaryViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | 'all'>(
    'all',
  );
  const [levelFilter, setLevelFilter] = useState<'both' | 'weak' | 'fuzzy'>(
    'both',
  );
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [recentlyMasteredMsg, setRecentlyMasteredMsg] = useState<string | null>(
    null,
  );

  const reviewById = useMemo(() => {
    const map = new Map<string, ReviewItemState>();
    for (const r of reviewItems) map.set(r.itemId, r);
    return map;
  }, [reviewItems]);

  const weakItems = useMemo(() => {
    return allQuestions
      .map((q) => ({
        question: q,
        state: reviewById.get(q.itemId),
      }))
      .filter(({ question, state }) => {
        const m: MasteryLevel = state?.mastery ?? 'unrated';
        if (m !== 'weak' && m !== 'fuzzy') return false;
        if (levelFilter === 'weak' && m !== 'weak') return false;
        if (levelFilter === 'fuzzy' && m !== 'fuzzy') return false;
        if (
          selectedSubjectId !== 'all' &&
          question.subjectId !== selectedSubjectId
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // ✕（苦手）を先頭に優先表示
        if (a.state?.mastery !== b.state?.mastery) {
          return a.state?.mastery === 'weak' ? -1 : 1;
        }
        return 0;
      });
  }, [allQuestions, reviewById, selectedSubjectId, levelFilter]);

  const toggleReveal = (itemId: string) => {
    setRevealedMap((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const handleShowAll = () => {
    const next: Record<string, boolean> = {};
    for (const { question } of weakItems) {
      next[question.itemId] = true;
    }
    setRevealedMap(next);
  };

  const handleHideAll = () => {
    setRevealedMap({});
  };

  const handleSelectGrade = async (
    item: StudyQuestionItem,
    grade: ReviewGrade,
  ) => {
    await onRecordGrade(item, grade);
    if (grade === 'easy') {
      setRecentlyMasteredMsg(
        `「${item.answerText.slice(0, 20)}」を ○（覚えた）に更新し、弱点シートから卒業しました！`,
      );
    } else {
      setRecentlyMasteredMsg(null);
    }
  };

  const kindLabel = (k: StudyQuestionItem['kind']) =>
    k === 'inline'
      ? 'インライン穴埋め'
      : k === 'toggle_qa'
        ? 'トグル Q&A'
        : k === 'table_cell'
          ? '表セル虫食い'
          : '図表マスク';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-5">
      {/* ヘッダー */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <Flame className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                「✕・△だけ」直前まとめシート
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                全ノートから苦手（✕）・あいまい（△）だけを自動集約。○ にするとリストから外れます。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={weakItems.length === 0}
              onClick={() => onStartWeakQuiz(selectedSubjectId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
            >
              <Zap className="w-3.5 h-3.5" />
              弱点だけで小テスト
            </button>
            <button
              type="button"
              disabled={weakItems.length === 0}
              onClick={() => onStartWeakAudio(selectedSubjectId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
            >
              <Headphones className="w-3.5 h-3.5" />
              弱点を聞き流し再生
            </button>
          </div>
        </div>

        {/* 科目フィルタ ＆ レベルフィルタ ＆ 一括開閉 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSubjectId('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                selectedSubjectId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              全科目
            </button>
            {subjects.map((subj) => {
              const active = selectedSubjectId === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => setSelectedSubjectId(subj.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: active ? '#ffffff' : subj.color,
                    }}
                  />
                  <span>{subj.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              {(
                [
                  { id: 'both', label: '✕＋△ すべて' },
                  { id: 'weak', label: '✕ のみ' },
                  { id: 'fuzzy', label: '△ のみ' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLevelFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    levelFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleHideAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              すべて隠す
            </button>
            <button
              type="button"
              onClick={handleShowAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              すべて表示
            </button>
          </div>
        </div>
      </div>

      {recentlyMasteredMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{recentlyMasteredMsg}</span>
        </div>
      )}

      {/* 集約リスト */}
      {weakItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            該当する ✕・△ の弱点項目はありません！
          </h2>
          <p className="text-xs text-slate-500">
            ノート暗記や小テストで ✕（苦手）・△（あいまい）を付けた項目がここに自動で集まります。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-xs font-bold text-slate-500 px-1">
            該当する弱点項目: {weakItems.length} 件（カードをタップで答えを開閉）
          </div>

          {weakItems.map(({ question, state }) => {
            const revealed = !!revealedMap[question.itemId];
            const mastery = state?.mastery ?? 'weak';
            const colorMeta = MASK_COLOR_META[question.maskColor];

            return (
              <div
                key={question.itemId}
                onClick={() => toggleReveal(question.itemId)}
                className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${colorMeta.accentBorder} p-4 sm:p-5 space-y-3 shadow-2xs hover:border-slate-300 transition-all cursor-pointer`}
              >
                {/* カード上部メタ */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full border font-bold ${MASTERY_META[mastery].pillCls}`}
                    >
                      {MASTERY_META[mastery].symbol} {MASTERY_META[mastery].label}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                      {kindLabel(question.kind)}
                    </span>
                    <span className="text-slate-400">|</span>
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: question.subjectColor }}
                    />
                    <span className="font-semibold text-slate-600">
                      {question.subjectName}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenNote(question.noteId);
                      }}
                      className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-medium cursor-pointer"
                    >
                      <span>{question.noteTitle}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>

                  <MasteryButtons
                    mastery={mastery}
                    reviewState={state}
                    showIntervalLabel={true}
                    onChange={() => {}}
                    onSelectGrade={(grade) =>
                      void handleSelectGrade(question, grade)
                    }
                  />
                </div>

                {/* 問題文とタップ開閉エリア */}
                {question.kind === 'inline' ? (
                  <div className="text-[15px] leading-relaxed text-slate-800">
                    <span>{question.contextBefore}</span>
                    <span
                      className={`inline-block mx-1.5 px-2.5 py-0.5 rounded-md border font-bold transition-colors ${
                        revealed
                          ? `${colorMeta.revealedBg} ${colorMeta.revealedText} ${colorMeta.revealedBorder}`
                          : `${colorMeta.hiddenBg} ${colorMeta.hiddenBorder}`
                      }`}
                    >
                      <span className={revealed ? '' : 'opacity-0 select-none'}>
                        {question.answerText}
                      </span>
                    </span>
                    <span>{question.contextAfter}</span>
                  </div>
                ) : question.kind === 'media_mask' && question.mediaPreview ? (
                  <div className="space-y-2">
                    <div className="text-sm font-bold text-slate-800">
                      {question.promptText}（タップして図表マスクをめくる）
                    </div>
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 max-w-md">
                      <img
                        src={question.mediaPreview.dataUrl}
                        alt="弱点図表"
                        className="block w-full h-auto"
                      />
                      <div
                        style={{
                          left: `${question.mediaPreview.targetMask.x}%`,
                          top: `${question.mediaPreview.targetMask.y}%`,
                          width: `${question.mediaPreview.targetMask.width}%`,
                          height: `${question.mediaPreview.targetMask.height}%`,
                        }}
                        className={`absolute rounded-md border-2 transition-all ${
                          revealed
                            ? 'bg-white/15 border-dashed border-rose-600'
                            : `${colorMeta.hiddenBg} ${colorMeta.hiddenBorder} ring-2 ring-amber-400`
                        }`}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[15px] font-bold text-slate-900">
                      Q. {question.promptText}
                    </div>
                    {revealed ? (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-sm font-bold whitespace-pre-wrap ${colorMeta.revealedBg} ${colorMeta.revealedBorder} ${colorMeta.revealedText}`}
                      >
                        A. {question.answerText}
                      </div>
                    ) : (
                      <div
                        className={`rounded-xl border px-3.5 py-2 text-xs font-semibold text-white/95 ${colorMeta.hiddenBg} ${colorMeta.hiddenBorder}`}
                      >
                        タップして答えを表示
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

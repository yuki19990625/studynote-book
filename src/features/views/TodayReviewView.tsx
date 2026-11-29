import {
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  ExternalLink,
  Eye,
  Flame,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type {
  ReviewGrade,
  ReviewItemState,
  StudyQuestionItem,
} from '../../types';
import { MASK_COLOR_META, MASTERY_META } from '../../utils/maskStyles';

interface TodayReviewViewProps {
  allQuestions: StudyQuestionItem[];
  reviewItems: ReviewItemState[];
  onRecordGrade: (item: StudyQuestionItem, grade: ReviewGrade) => Promise<void>;
  onOpenNote: (noteId: string) => void;
}

const MASTERY_PRIORITY: Record<string, number> = {
  weak: 0,
  fuzzy: 1,
  mastered: 2,
  unrated: 3,
};

export function TodayReviewView({
  allQuestions,
  reviewItems,
  onRecordGrade,
  onOpenNote,
}: TodayReviewViewProps) {
  const [referenceTime, setReferenceTime] = useState(() => Date.now());
  const [extraQueueIds, setExtraQueueIds] = useState<string[]>([]);
  const [isRevealed, setIsRevealed] = useState(false);
  const [completedInSession, setCompletedInSession] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  const reviewById = useMemo(() => {
    const map = new Map<string, ReviewItemState>();
    for (const r of reviewItems) map.set(r.itemId, r);
    return map;
  }, [reviewItems]);

  // 期限到来アイテム（nextReviewAt <= referenceTime）＋手動追加した前倒しキューを優先順ソート
  const dueQueue = useMemo(() => {
    const extraSet = new Set(extraQueueIds);
    const list: Array<{
      question: StudyQuestionItem;
      state?: ReviewItemState;
    }> = [];

    for (const q of allQuestions) {
      const st = reviewById.get(q.itemId);
      const isDue = st && st.mastery !== 'unrated' && st.nextReviewAt <= referenceTime;
      const isExtra =
        extraSet.has(q.itemId) && (!st || st.nextReviewAt <= referenceTime);
      if (isDue || isExtra) {
        list.push({ question: q, state: st });
      }
    }

    list.sort((a, b) => {
      const pa = MASTERY_PRIORITY[a.state?.mastery ?? 'unrated'] ?? 3;
      const pb = MASTERY_PRIORITY[b.state?.mastery ?? 'unrated'] ?? 3;
      if (pa !== pb) return pa - pb;
      return (a.state?.nextReviewAt ?? 0) - (b.state?.nextReviewAt ?? 0);
    });

    return list;
  }, [allQuestions, reviewById, referenceTime, extraQueueIds]);

  const currentEntry = dueQueue[0] ?? null;

  useEffect(() => {
    setIsRevealed(false);
  }, [currentEntry?.question.itemId]);

  // キーボード操作（Spaceで答え表示、1/2/3で余裕/普通/苦手）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!currentEntry) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsRevealed((v) => !v);
        return;
      }

      if (isRevealed && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          void handleAnswerGrade('easy');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleAnswerGrade('normal');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleAnswerGrade('hard');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEntry, isRevealed]);

  const handleAnswerGrade = async (grade: ReviewGrade) => {
    if (!currentEntry) return;
    const item = currentEntry.question;
    await onRecordGrade(item, grade);
    setExtraQueueIds((prev) => prev.filter((id) => id !== item.itemId));
    setCompletedInSession((c) => c + 1);
    setIsRevealed(false);

    const label =
      grade === 'easy'
        ? '○ 余裕（次回間隔を伸長）'
        : grade === 'normal'
          ? '△ 普通'
          : '✕ 苦手（明日再復習）';
    setLastFeedback(`「${item.answerText.slice(0, 18)}」を ${label} として記録しました`);
  };

  // 未評価アイテムを最大10件キューに追加
  const handleAddUnratedItems = () => {
    const unratedIds = allQuestions
      .filter((q) => !reviewById.has(q.itemId))
      .slice(0, 10)
      .map((q) => q.itemId);
    setReferenceTime(Date.now());
    setExtraQueueIds(unratedIds);
  };

  // ✕・△の弱点アイテムを前倒しで今すぐキューに載せる
  const handleAddEarlyWeakItems = async () => {
    const now = Date.now();
    const weakOrFuzzy = reviewItems.filter(
      (r) => r.mastery === 'weak' || r.mastery === 'fuzzy',
    );
    setReferenceTime(now + 365 * 24 * 60 * 60 * 1000);
    setExtraQueueIds(weakOrFuzzy.map((r) => r.itemId));
  };

  // 今後の復習予定集計
  const upcomingCount = reviewItems.filter(
    (r) => r.mastery !== 'unrated' && r.nextReviewAt > Date.now(),
  ).length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* ヘッダー */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              今日の復習キュー（忘却曲線ベース）
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              復習期限が到来した項目を優先順に出題します。連続正解すると復習間隔が1.5〜2倍に伸びます。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 font-bold border border-indigo-100">
            残り {dueQueue.length} 問
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 font-bold border border-emerald-100">
            今回完了 {completedInSession} 問
          </div>
        </div>
      </div>

      {lastFeedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium flex items-center justify-between">
          <span>{lastFeedback}</span>
          <span className="text-emerald-600 font-semibold">
            今後の予定キュー: {upcomingCount} 件
          </span>
        </div>
      )}

      {/* 出題カード or 完了画面 */}
      {currentEntry ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* カードメタ情報 */}
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: currentEntry.question.subjectColor }}
              />
              <span className="font-bold text-slate-700">
                {currentEntry.question.subjectName}
              </span>
              <span className="text-slate-300">/</span>
              <button
                type="button"
                onClick={() => onOpenNote(currentEntry.question.noteId)}
                className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-medium truncate cursor-pointer"
              >
                <span className="truncate max-w-[220px]">
                  {currentEntry.question.noteTitle}
                </span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {currentEntry.state && (
                <span
                  className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                    MASTERY_META[currentEntry.state.mastery].pillCls
                  }`}
                >
                  前回: {MASTERY_META[currentEntry.state.mastery].symbol}（間隔{' '}
                  {currentEntry.state.intervalDays}日）
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                  MASK_COLOR_META[currentEntry.question.maskColor].badgeCls
                }`}
              >
                {MASK_COLOR_META[currentEntry.question.maskColor].label}
              </span>
            </div>
          </div>

          {/* 問題本体 */}
          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                問題
              </div>
              {currentEntry.question.kind === 'inline' ? (
                <p className="text-lg sm:text-xl font-bold text-slate-900 leading-relaxed">
                  <span>{currentEntry.question.contextBefore}</span>
                  <span
                    className={`inline-block mx-1.5 px-3 py-0.5 rounded-lg border-2 font-extrabold ${
                      isRevealed
                        ? `${MASK_COLOR_META[currentEntry.question.maskColor].revealedBg} ${MASK_COLOR_META[currentEntry.question.maskColor].revealedText} ${MASK_COLOR_META[currentEntry.question.maskColor].revealedBorder}`
                        : 'bg-slate-900 text-white border-slate-900'
                    }`}
                  >
                    {isRevealed ? currentEntry.question.answerText : '？ 空欄 ？'}
                  </span>
                  <span>{currentEntry.question.contextAfter}</span>
                </p>
              ) : (
                <p className="text-lg sm:text-xl font-bold text-slate-900 leading-relaxed">
                  {currentEntry.question.promptText}
                </p>
              )}

              {currentEntry.question.detailText &&
                currentEntry.question.kind !== 'toggle_qa' && (
                  <p className="text-xs text-slate-500">
                    {currentEntry.question.detailText}
                  </p>
                )}
            </div>

            {/* 図表マスクプレビュー */}
            {currentEntry.question.mediaPreview && (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 max-w-xl mx-auto">
                <img
                  src={currentEntry.question.mediaPreview.dataUrl}
                  alt="復習図表"
                  className="block w-full h-auto"
                />
                {(() => {
                  const m = currentEntry.question.mediaPreview.targetMask;
                  return (
                    <div
                      onClick={() => setIsRevealed((v) => !v)}
                      style={{
                        left: `${m.x}%`,
                        top: `${m.y}%`,
                        width: `${m.width}%`,
                        height: `${m.height}%`,
                      }}
                      className={`absolute rounded-md border-2 cursor-pointer transition-all ${
                        isRevealed
                          ? 'bg-white/15 border-dashed border-rose-600 ring-2 ring-indigo-500'
                          : 'bg-rose-600 border-rose-700 ring-4 ring-amber-400 shadow-lg'
                      }`}
                    />
                  );
                })()}
              </div>
            )}

            {/* 答え表示ボタン or 正解＆間隔反復ボタン */}
            {!isRevealed ? (
              <button
                type="button"
                onClick={() => setIsRevealed(true)}
                className="w-full py-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>答えを確認する（Spaceキー）</span>
              </button>
            ) : (
              <div className="space-y-5 pt-2 border-t border-slate-100">
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-4 space-y-1.5">
                  <div className="text-xs font-bold text-indigo-700">
                    正解・解説
                  </div>
                  <div className="text-lg font-extrabold text-slate-900 whitespace-pre-wrap">
                    {currentEntry.question.answerText}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600 text-center">
                    定着度を選んで次回の復習日をスケジュール（キーボード 1 / 2 / 3）
                  </div>
                  <div className="flex justify-center">
                    <MasteryButtons
                      mastery="unrated"
                      reviewState={currentEntry.state}
                      size="lg"
                      onChange={() => {}}
                      onSelectGrade={(grade) => void handleAnswerGrade(grade)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* 今日の復習完了カード */
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-5 shadow-2xs">
          <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CalendarCheck2 className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-slate-900">
              今日の復習キューはすべて完了しました！
            </h2>
            <p className="text-sm text-slate-500">
              現在スケジュールされている今後の復習アイテムは {upcomingCount} 件です。
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddUnratedItems}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              未評価の問題を10問追加して学習する
            </button>

            <button
              type="button"
              onClick={() => void handleAddEarlyWeakItems()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <Flame className="w-4 h-4" />
              ✕・△の弱点問題を前倒しで復習する
            </button>
          </div>
        </div>
      )}

      {/* 待機中のキュープレビュー */}
      {dueQueue.length > 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>このあとに控えている復習アイテム ({dueQueue.length - 1}件)</span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {dueQueue.slice(1, 6).map(({ question, state }) => (
              <div
                key={question.itemId}
                className="py-2 flex items-center justify-between gap-2 text-slate-600"
              >
                <span className="truncate">{question.promptText}</span>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {state ? MASTERY_META[state.mastery].symbol : '新規'} /{' '}
                  {question.subjectName}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

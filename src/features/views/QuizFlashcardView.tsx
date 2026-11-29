import {
  Award,
  Eye,
  Flame,
  RotateCcw,
  Shuffle,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type {
  Note,
  ReviewGrade,
  ReviewItemState,
  StudyQuestionItem,
  Subject,
} from '../../types';
import { MASK_COLOR_META } from '../../utils/maskStyles';
import { shuffleItems } from '../../utils/studyExtractor';

export type QuizScopePreset =
  | { kind: 'note'; noteId: string }
  | { kind: 'subject'; subjectId: string }
  | { kind: 'weak'; subjectId: string | 'all' }
  | { kind: 'all' };

interface QuizFlashcardViewProps {
  allQuestions: StudyQuestionItem[];
  notes: Note[];
  subjects: Subject[];
  reviewItems: ReviewItemState[];
  initialScope: QuizScopePreset;
  onRecordGrade: (item: StudyQuestionItem, grade: ReviewGrade) => Promise<void>;
}

interface QuizAnswerRecord {
  question: StudyQuestionItem;
  grade: ReviewGrade;
}

export function QuizFlashcardView({
  allQuestions,
  notes,
  subjects,
  reviewItems,
  initialScope,
  onRecordGrade,
}: QuizFlashcardViewProps) {
  const [scopeKind, setScopeKind] = useState<'note' | 'subject' | 'weak' | 'all'>(
    initialScope.kind,
  );
  const [targetNoteId, setTargetNoteId] = useState<string>(
    initialScope.kind === 'note'
      ? initialScope.noteId
      : notes[0]?.id ?? '',
  );
  const [targetSubjectId, setTargetSubjectId] = useState<string>(
    initialScope.kind === 'subject'
      ? initialScope.subjectId
      : initialScope.kind === 'weak' && initialScope.subjectId !== 'all'
        ? initialScope.subjectId
        : subjects[0]?.id ?? '',
  );
  const [maxCount, setMaxCount] = useState<number | 'all'>(10);

  const [deck, setDeck] = useState<StudyQuestionItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRevealed, setIsRevealed] = useState(false);
  const [records, setRecords] = useState<QuizAnswerRecord[]>([]);
  const [isFinished, setIsFinished] = useState(false);

  useEffect(() => {
    setScopeKind(initialScope.kind);
    if (initialScope.kind === 'note') {
      setTargetNoteId(initialScope.noteId);
    } else if (initialScope.kind === 'subject') {
      setTargetSubjectId(initialScope.subjectId);
    } else if (
      initialScope.kind === 'weak' &&
      initialScope.subjectId !== 'all'
    ) {
      setTargetSubjectId(initialScope.subjectId);
    }
  }, [initialScope]);

  const reviewById = useMemo(() => {
    const map = new Map<string, ReviewItemState>();
    for (const r of reviewItems) map.set(r.itemId, r);
    return map;
  }, [reviewItems]);

  // インライン穴埋め・トグルQ&A・表セル問題（仕様対象3種）を対象スコープから抽出
  const candidatePool = useMemo(() => {
    return allQuestions.filter((q) => {
      if (
        q.kind !== 'inline' &&
        q.kind !== 'toggle_qa' &&
        q.kind !== 'table_cell'
      ) {
        return false;
      }
      if (scopeKind === 'note') {
        return q.noteId === targetNoteId;
      }
      if (scopeKind === 'subject') {
        return q.subjectId === targetSubjectId;
      }
      if (scopeKind === 'weak') {
        const m = reviewById.get(q.itemId)?.mastery;
        return m === 'weak' || m === 'fuzzy';
      }
      return true;
    });
  }, [allQuestions, scopeKind, targetNoteId, targetSubjectId, reviewById]);

  const startNewQuiz = useCallback(
    (customList?: StudyQuestionItem[]) => {
      const source = customList ?? candidatePool;
      const shuffled = shuffleItems(source);
      const sliced =
        maxCount === 'all' || customList
          ? shuffled
          : shuffled.slice(0, maxCount);
      setDeck(sliced);
      setCurrentIndex(0);
      setIsRevealed(false);
      setRecords([]);
      setIsFinished(false);
    },
    [candidatePool, maxCount],
  );

  // スコープや問題数設定が変わったら自動でシャッフルして出題セット構築
  useEffect(() => {
    startNewQuiz();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKind, targetNoteId, targetSubjectId, maxCount, allQuestions.length]);

  const currentQuestion =
    !isFinished && deck[currentIndex] ? deck[currentIndex] : null;

  const handleSelectGrade = useCallback(
    async (grade: ReviewGrade) => {
      if (!currentQuestion) return;
      await onRecordGrade(currentQuestion, grade);

      const nextRecords = [...records, { question: currentQuestion, grade }];
      setRecords(nextRecords);
      setIsRevealed(false);

      if (currentIndex + 1 >= deck.length) {
        setIsFinished(true);
      } else {
        setCurrentIndex((idx) => idx + 1);
      }
    },
    [currentQuestion, onRecordGrade, records, currentIndex, deck.length],
  );

  // キーボード操作（Spaceで開閉、1/2/3で記録）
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
      if (!currentQuestion || isFinished) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsRevealed((v) => !v);
        return;
      }

      if (isRevealed && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          void handleSelectGrade('easy');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleSelectGrade('normal');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleSelectGrade('hard');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentQuestion, isFinished, isRevealed, handleSelectGrade]);

  const easyCount = records.filter((r) => r.grade === 'easy').length;
  const normalCount = records.filter((r) => r.grade === 'normal').length;
  const hardCount = records.filter((r) => r.grade === 'hard').length;
  // ○（余裕）＋△（普通）を正答カウントとしつつ内訳も明示
  const accuracyRate =
    records.length > 0
      ? Math.round(((easyCount + normalCount) / records.length) * 100)
      : 0;
  const missedQuestions = records
    .filter((r) => r.grade === 'hard' || r.grade === 'normal')
    .map((r) => r.question);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* ヘッダー＆出題設定バー */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                ランダム小テスト（フラッシュカード）
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                穴埋め・トグルQ&amp;A・表セル問題を自動抽出してシャッフル出題します
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={candidatePool.length === 0}
            onClick={() => startNewQuiz()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            再シャッフルして最初から
          </button>
        </div>

        {/* 出題範囲・上限選択 */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs">
          <span className="font-semibold text-slate-600">出題範囲:</span>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                { id: 'note', label: 'ノート単位' },
                { id: 'subject', label: '科目単位' },
                { id: 'weak', label: '✕・△ 弱点のみ' },
                { id: 'all', label: '全ノート' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScopeKind(opt.id)}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  scopeKind === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {scopeKind === 'note' && (
            <select
              value={targetNoteId}
              onChange={(e) => setTargetNoteId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 max-w-[230px]"
            >
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || '無題のノート'}
                </option>
              ))}
            </select>
          )}

          {scopeKind === 'subject' && (
            <select
              value={targetSubjectId}
              onChange={(e) => setTargetSubjectId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-slate-500">出題数:</span>
            {([5, 10, 20, 'all'] as const).map((cnt) => (
              <button
                key={String(cnt)}
                type="button"
                onClick={() => setMaxCount(cnt)}
                className={`px-2 py-1 rounded-md border font-semibold cursor-pointer ${
                  maxCount === cnt
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cnt === 'all' ? '全問' : `${cnt}問`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 問題ゼロ時 */}
      {deck.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <p className="font-bold text-slate-800">
            選択した範囲に出題可能な問題がありません
          </p>
          <p className="text-xs text-slate-500">
            別のノート・科目を選択するか、ノートに穴埋めマスク・Q&amp;A・表マスクを追加してください。
          </p>
        </div>
      ) : isFinished ? (
        /* リザルト画面 */
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <Award className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              小テスト結果リザルト
            </h2>
            <p className="text-xs text-slate-500">
              全 {records.length} 問の演習が完了し、復習スケジュールへ反映されました
            </p>
          </div>

          {/* 正答率と内訳 */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4">
              <div className="text-xs font-bold text-indigo-700">正答率</div>
              <div className="text-3xl font-extrabold text-indigo-950 mt-1 tabular-nums">
                {accuracyRate}%
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
              <div className="text-xs font-bold text-emerald-700">
                ○ 余裕（定着）
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {easyCount} 問
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
              <div className="text-xs font-bold text-amber-700">
                △ 普通（要確認）
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {normalCount} 問
              </div>
            </div>
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
              <div className="text-xs font-bold text-rose-700">
                ✕ 苦手（明日復習）
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {hardCount} 問
              </div>
            </div>
          </div>

          {/* 苦手・要確認問題一覧 */}
          {missedQuestions.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-sm font-bold text-rose-700">
                <Flame className="w-4 h-4" />
                <span>今回 ✕・△ だった要復習問題リスト ({missedQuestions.length}問)</span>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {records
                  .filter((r) => r.grade !== 'easy')
                  .map(({ question, grade }, i) => (
                    <div
                      key={`${question.itemId}_${i}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">
                          Q. {question.promptText}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold shrink-0 ${
                            grade === 'hard'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {grade === 'hard' ? '✕ 苦手' : '△ 普通'}
                        </span>
                      </div>
                      <div className="text-indigo-700 font-bold">
                        正解: {question.answerText}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* アクションボタン */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {missedQuestions.length > 0 && (
              <button
                type="button"
                onClick={() => startNewQuiz(missedQuestions)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Flame className="w-4 h-4" />
                苦手・△の {missedQuestions.length} 問だけで再テスト
              </button>
            )}
            <button
              type="button"
              onClick={() => startNewQuiz()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              全問シャッフルしてもう一度挑戦
            </button>
          </div>
        </div>
      ) : (
        /* フラッシュカード出題中 */
        currentQuestion && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {/* 進捗バー */}
            <div className="h-1.5 w-full bg-slate-100">
              <div
                style={{
                  width: `${((currentIndex + 1) / deck.length) * 100}%`,
                }}
                className="h-full bg-indigo-600 transition-all duration-300"
              />
            </div>

            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-extrabold tabular-nums">
                  第 {currentIndex + 1} 問 / {deck.length}
                </span>
                <span className="text-slate-500 truncate">
                  {currentQuestion.subjectName} / {currentQuestion.noteTitle}
                </span>
              </div>

              {records.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsFinished(true)}
                  className="text-slate-500 hover:text-indigo-600 font-semibold cursor-pointer shrink-0"
                >
                  ここまでの結果を見る
                </button>
              )}
            </div>

            <div className="p-6 sm:p-10 space-y-7">
              {/* 問題文表示 */}
              <div
                onClick={() => setIsRevealed((v) => !v)}
                className="min-h-[140px] flex flex-col justify-center cursor-pointer space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-slate-400">
                  <span>
                    {currentQuestion.kind === 'inline'
                      ? '穴埋め問題（前後文脈）'
                      : currentQuestion.kind === 'toggle_qa'
                        ? '一問一答 Q&A'
                        : '比較表セル問題'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] ${
                      MASK_COLOR_META[currentQuestion.maskColor].badgeCls
                    }`}
                  >
                    {MASK_COLOR_META[currentQuestion.maskColor].label}
                  </span>
                </div>

                {currentQuestion.kind === 'inline' ? (
                  <p className="text-lg sm:text-2xl font-bold text-slate-900 leading-relaxed">
                    <span>{currentQuestion.contextBefore}</span>
                    <span
                      className={`inline-block mx-1.5 px-3 py-0.5 rounded-lg border-2 font-extrabold ${
                        isRevealed
                          ? `${MASK_COLOR_META[currentQuestion.maskColor].revealedBg} ${MASK_COLOR_META[currentQuestion.maskColor].revealedText} ${MASK_COLOR_META[currentQuestion.maskColor].revealedBorder}`
                          : 'bg-indigo-600 text-white border-indigo-600'
                      }`}
                    >
                      {isRevealed ? currentQuestion.answerText : '　？　'}
                    </span>
                    <span>{currentQuestion.contextAfter}</span>
                  </p>
                ) : (
                  <p className="text-lg sm:text-2xl font-extrabold text-slate-900 leading-snug">
                    {currentQuestion.promptText}
                  </p>
                )}
              </div>

              {!isRevealed ? (
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="w-full py-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>タップまたは Space キーで答えを表示</span>
                </button>
              ) : (
                <div className="space-y-5 pt-4 border-t border-slate-100">
                  <div className="rounded-2xl bg-indigo-50/75 border border-indigo-100 p-5 space-y-1.5">
                    <div className="text-xs font-bold text-indigo-700">
                      答え
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 whitespace-pre-wrap">
                      {currentQuestion.answerText}
                    </div>
                    {currentQuestion.detailText &&
                      currentQuestion.kind === 'table_cell' && (
                        <div className="text-xs text-slate-500 pt-1">
                          行全体: {currentQuestion.detailText}
                        </div>
                      )}
                  </div>

                  <div className="space-y-2 text-center">
                    <div className="text-xs font-semibold text-slate-500">
                      手応えを記録して次のカードへ（キーボード 1 / 2 / 3）
                    </div>
                    <div className="flex justify-center">
                      <MasteryButtons
                        mastery="unrated"
                        reviewState={reviewById.get(currentQuestion.itemId)}
                        size="lg"
                        onChange={() => {}}
                        onSelectGrade={(grade) => void handleSelectGrade(grade)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}

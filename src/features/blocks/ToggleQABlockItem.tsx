import { ChevronDown, ChevronRight, MessageSquareQuote } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type { MaskColor, MasteryLevel } from '../../types';
import {
  buildReviewItemId,
  parseMarkdownBlock,
} from '../../utils/markdownParser';
import { MASK_COLOR_META } from '../../utils/maskStyles';
import { InlineSegmentsView } from './InlineSegmentsView';

interface ToggleQABlockItemProps {
  noteId: string;
  blockId: string;
  question: string;
  answer: string;
  maskColor: MaskColor;
  isMemorizeMode: boolean;
  autoFocusQuestion?: boolean;
  onClearAutoFocus?: () => void;
  onChangeQuestion: (next: string) => void;
  onChangeAnswer: (next: string) => void;
  onChangeMaskColor: (next: MaskColor) => void;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

export function ToggleQABlockItem({
  noteId,
  blockId,
  question,
  answer,
  maskColor,
  isMemorizeMode,
  autoFocusQuestion,
  onClearAutoFocus,
  onChangeQuestion,
  onChangeAnswer,
  onChangeMaskColor,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: ToggleQABlockItemProps) {
  const questionInputRef = useRef<HTMLInputElement | null>(null);
  const answerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (autoFocusQuestion && questionInputRef.current && !isMemorizeMode) {
      questionInputRef.current.focus();
      onClearAutoFocus?.();
    }
  }, [autoFocusQuestion, isMemorizeMode, onClearAutoFocus]);

  const qaItemId = buildReviewItemId(noteId, blockId, 'qa');
  const colorMeta = MASK_COLOR_META[maskColor];
  const mastery = getMastery(qaItemId);
  const isAnswerHidden = isMemorizeMode
    ? isItemHidden(qaItemId, maskColor)
    : false;
  const isFocused = focusedItemId === qaItemId;

  const wrapAnswerMask = (c: MaskColor) => {
    const el = answerTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = answer.slice(start, end) || '重要語句';
    const wrapped = `==[${c}]${selected}==`;
    const next = answer.slice(0, start) + wrapped + answer.slice(end);
    onChangeAnswer(next);
    requestAnimationFrame(() => {
      el.focus();
      const s = start + `==[${c}]`.length;
      el.setSelectionRange(s, s + selected.length);
    });
  };

  const handleAnswerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      wrapAnswerMask(maskColor);
    }
  };

  const answerLines = parseMarkdownBlock(`${blockId}_ans`, answer);

  if (isMemorizeMode) {
    return (
      <div
        id={`block-${blockId}`}
        data-item-id={qaItemId}
        className={`rounded-xl border border-slate-200 border-l-4 ${colorMeta.accentBorder} bg-white overflow-hidden transition-all scroll-mt-28 ${
          isFocused ? 'ring-2 ring-indigo-600 ring-offset-2' : 'shadow-2xs'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            onFocusItem(qaItemId);
            onToggleItem(qaItemId, maskColor);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onFocusItem(qaItemId);
              onToggleItem(qaItemId, maskColor);
            }
          }}
          className="w-full flex items-start justify-between gap-3 px-4 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer select-none transition-colors"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md bg-indigo-100 text-indigo-700 text-xs font-extrabold shrink-0">
              Q
            </span>
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-slate-900 text-[15px] leading-snug">
                {question || '（問題文が未入力です）'}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-medium ${colorMeta.badgeCls}`}
                >
                  {colorMeta.label}
                </span>
                <span>
                  {isAnswerHidden
                    ? 'タップで解答・解説を展開'
                    : 'タップで解答を閉じる'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <MasteryButtons
              mastery={mastery}
              showIntervalLabel={true}
              onChange={(next) => {
                onFocusItem(qaItemId);
                onRateMastery(qaItemId, next);
              }}
            />
            {isAnswerHidden ? (
              <ChevronRight className="w-5 h-5 text-slate-400" />
            ) : (
              <ChevronDown className="w-5 h-5 text-indigo-600" />
            )}
          </div>
        </div>

        {!isAnswerHidden && (
          <div className="px-4 py-3.5 bg-white border-t border-slate-100 space-y-1.5 text-sm text-slate-800 leading-relaxed">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 mb-1">
              <MessageSquareQuote className="w-3.5 h-3.5" />
              <span>解答・解説</span>
            </div>
            {answerLines.map((line) =>
              line.kind === 'empty' ? (
                <div key={line.lineIndex} className="h-1.5" />
              ) : (
                <div key={line.lineIndex}>
                  <InlineSegmentsView
                    noteId={noteId}
                    blockId={blockId}
                    subIdPrefix="ans_"
                    segments={line.segments}
                    isMemorizeMode={true}
                    focusedItemId={focusedItemId}
                    getMastery={getMastery}
                    isItemHidden={isItemHidden}
                    onToggleItem={onToggleItem}
                    onFocusItem={onFocusItem}
                    onRateMastery={onRateMastery}
                  />
                </div>
              ),
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      id={`block-${blockId}`}
      className={`rounded-xl border border-slate-200 border-l-4 ${colorMeta.accentBorder} bg-slate-50/40 p-4 space-y-3 scroll-mt-28`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-xs font-bold">
            トグル Q&amp;A
          </span>
          <span className="text-xs text-slate-500">重要度カラー:</span>
          {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
            const m = MASK_COLOR_META[c];
            const active = maskColor === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => onChangeMaskColor(c)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border cursor-pointer transition-all ${
                  m.badgeCls
                } ${active ? 'ring-2 ring-indigo-500/40' : 'opacity-65 hover:opacity-100'}`}
              >
                <span className={`w-2 h-2 rounded-full ${m.dotBg}`} />
                {m.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500">理解度:</span>
          <MasteryButtons
            mastery={mastery}
            size="sm"
            onChange={(next) => onRateMastery(qaItemId, next)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-slate-600">
          問題文（Q）
        </label>
        <input
          ref={questionInputRef}
          type="text"
          value={question}
          onChange={(e) => onChangeQuestion(e.target.value)}
          placeholder="例: 1871年に断行された中央集権化政策は何か？"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-600">
            解答・解説（A）※解説文の中にも色別マスクを入れられます
          </label>
          <div className="flex items-center gap-1">
            {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
              const m = MASK_COLOR_META[c];
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => wrapAnswerMask(c)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${m.badgeCls}`}
                >
                  ＋{m.shortLabel}マスク
                </button>
              );
            })}
          </div>
        </div>
        <textarea
          ref={answerTextareaRef}
          rows={Math.max(2, answer.split('\n').length)}
          value={answer}
          onChange={(e) => onChangeAnswer(e.target.value)}
          onKeyDown={handleAnswerKeyDown}
          placeholder="解答や詳しい解説を入力…"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 resize-y"
        />
      </div>
    </div>
  );
}

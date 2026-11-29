import { HelpCircle } from 'lucide-react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type { MaskColor, MasteryLevel } from '../../types';
import {
  buildReviewItemId,
  type InlineSegment,
} from '../../utils/markdownParser';
import { MASK_COLOR_META, MASTERY_META } from '../../utils/maskStyles';

interface InlineSegmentsViewProps {
  noteId: string;
  blockId: string;
  subIdPrefix?: string;
  segments: InlineSegment[];
  isMemorizeMode: boolean;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

export function InlineSegmentsView({
  noteId,
  blockId,
  subIdPrefix = '',
  segments,
  isMemorizeMode,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: InlineSegmentsViewProps) {
  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.text}</span>;
        }

        if (seg.type === 'bold') {
          return (
            <strong key={idx} className="font-bold text-slate-900">
              {seg.text}
            </strong>
          );
        }

        if (seg.type === 'question_memo') {
          return (
            <span
              key={idx}
              data-question-memo={seg.text}
              className="inline-flex items-center gap-1.5 my-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium shadow-2xs transition-all"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>あとで調べる：{seg.text}</span>
            </span>
          );
        }

        // seg.type === 'mask'
        const fullSubId = subIdPrefix ? `${subIdPrefix}${seg.subId}` : seg.subId;
        const itemId = buildReviewItemId(noteId, blockId, fullSubId);
        const colorMeta = MASK_COLOR_META[seg.color];
        const mastery = getMastery(itemId);
        const masteryMeta = MASTERY_META[mastery];
        const hidden = isMemorizeMode
          ? isItemHidden(itemId, seg.color)
          : false;
        const isFocused = focusedItemId === itemId;

        if (hidden) {
          return (
            <span
              key={idx}
              data-item-id={itemId}
              role="button"
              tabIndex={0}
              onClick={() => {
                onFocusItem(itemId);
                onToggleItem(itemId, seg.color);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onFocusItem(itemId);
                  onToggleItem(itemId, seg.color);
                }
              }}
              title="タップまたはSpaceキーで答えを表示"
              className={`inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-md border select-none cursor-pointer transition-all align-baseline ${
                colorMeta.hiddenBg
              } ${colorMeta.hiddenHover} ${colorMeta.hiddenBorder} ${
                isFocused
                  ? 'ring-2 ring-indigo-600 ring-offset-2'
                  : 'shadow-2xs'
              }`}
            >
              {mastery !== 'unrated' && (
                <span
                  className={`inline-flex items-center justify-center w-4 h-4 rounded-xs text-[10px] font-bold shrink-0 ${masteryMeta.hiddenBadgeCls}`}
                >
                  {masteryMeta.symbol}
                </span>
              )}
              <span
                aria-hidden="true"
                className="opacity-0 select-none font-semibold tracking-wide"
              >
                {seg.answer}
              </span>
            </span>
          );
        }

        return (
          <span
            key={idx}
            data-item-id={itemId}
            className={`inline-flex items-center gap-1.5 mx-0.5 px-2 py-0.5 rounded-md border align-baseline transition-all ${
              colorMeta.revealedBg
            } ${colorMeta.revealedBorder} ${
              isFocused ? 'ring-2 ring-indigo-600 ring-offset-1' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onFocusItem(itemId);
                if (isMemorizeMode) {
                  onToggleItem(itemId, seg.color);
                }
              }}
              title={
                isMemorizeMode
                  ? 'タップで再びマスクする'
                  : `マスク色: ${colorMeta.label}`
              }
              className={`font-bold underline decoration-2 underline-offset-2 cursor-pointer ${colorMeta.revealedText}`}
            >
              {seg.answer}
            </button>
            <MasteryButtons
              mastery={mastery}
              size="xs"
              onChange={(next) => {
                onFocusItem(itemId);
                onRateMastery(itemId, next);
              }}
            />
          </span>
        );
      })}
    </>
  );
}

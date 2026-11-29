import { Eye, Heading2, HelpCircle, List } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { MaskColor, MasteryLevel } from '../../types';
import { parseMarkdownBlock } from '../../utils/markdownParser';
import { MASK_COLOR_META } from '../../utils/maskStyles';
import { InlineSegmentsView } from './InlineSegmentsView';

interface MarkdownBlockItemProps {
  noteId: string;
  blockId: string;
  content: string;
  isMemorizeMode: boolean;
  activeMaskColor: MaskColor;
  onChangeActiveMaskColor: (color: MaskColor) => void;
  onChangeContent: (next: string) => void;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

export function MarkdownBlockItem({
  noteId,
  blockId,
  content,
  isMemorizeMode,
  activeMaskColor,
  onChangeActiveMaskColor,
  onChangeContent,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: MarkdownBlockItemProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showLivePreview, setShowLivePreview] = useState(true);

  const applyMaskToSelection = (color: MaskColor) => {
    onChangeActiveMaskColor(color);
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);
    const placeholder = selected || '重要語句';
    const wrapped = `==[${color}]${placeholder}==`;
    const nextValue = content.slice(0, start) + wrapped + content.slice(end);

    onChangeContent(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const innerStart = start + `==[${color}]`.length;
      const innerEnd = innerStart + placeholder.length;
      el.setSelectionRange(innerStart, innerEnd);
    });
  };

  const insertSnippet = (prefix: string, defaultText: string, suffix = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || defaultText;
    const inserted = `${prefix}${selected}${suffix}`;
    const nextValue = content.slice(0, start) + inserted + content.slice(end);
    onChangeContent(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const selStart = start + prefix.length;
      el.setSelectionRange(selStart, selStart + selected.length);
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      applyMaskToSelection(activeMaskColor);
    }
  };

  const parsedLines = parseMarkdownBlock(blockId, content);
  const rowCount = Math.max(4, Math.min(18, content.split('\n').length + 1));

  const renderFormattedContent = (memorizeFlag: boolean) => (
    <div className="space-y-2 leading-relaxed text-slate-800 text-[15px]">
      {parsedLines.map((line) => {
        if (line.kind === 'empty') {
          return <div key={line.lineIndex} className="h-2" />;
        }

        if (line.kind === 'h1') {
          return (
            <h2
              key={line.lineIndex}
              id={line.headingId}
              className="text-xl font-bold text-slate-900 pt-2 pb-1 border-b border-slate-200 scroll-mt-28"
            >
              <InlineSegmentsView
                noteId={noteId}
                blockId={blockId}
                segments={line.segments}
                isMemorizeMode={memorizeFlag}
                focusedItemId={focusedItemId}
                getMastery={getMastery}
                isItemHidden={isItemHidden}
                onToggleItem={onToggleItem}
                onFocusItem={onFocusItem}
                onRateMastery={onRateMastery}
              />
            </h2>
          );
        }

        if (line.kind === 'h2') {
          return (
            <h3
              key={line.lineIndex}
              id={line.headingId}
              className="text-lg font-bold text-slate-900 pt-2 flex items-center gap-2 scroll-mt-28"
            >
              <span className="w-1.5 h-5 rounded-full bg-indigo-500 shrink-0" />
              <span>
                <InlineSegmentsView
                  noteId={noteId}
                  blockId={blockId}
                  segments={line.segments}
                  isMemorizeMode={memorizeFlag}
                  focusedItemId={focusedItemId}
                  getMastery={getMastery}
                  isItemHidden={isItemHidden}
                  onToggleItem={onToggleItem}
                  onFocusItem={onFocusItem}
                  onRateMastery={onRateMastery}
                />
              </span>
            </h3>
          );
        }

        if (line.kind === 'h3') {
          return (
            <h4
              key={line.lineIndex}
              id={line.headingId}
              className="text-base font-bold text-slate-800 pt-1 scroll-mt-28"
            >
              <InlineSegmentsView
                noteId={noteId}
                blockId={blockId}
                segments={line.segments}
                isMemorizeMode={memorizeFlag}
                focusedItemId={focusedItemId}
                getMastery={getMastery}
                isItemHidden={isItemHidden}
                onToggleItem={onToggleItem}
                onFocusItem={onFocusItem}
                onRateMastery={onRateMastery}
              />
            </h4>
          );
        }

        if (line.kind === 'bullet') {
          return (
            <div key={line.lineIndex} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <InlineSegmentsView
                  noteId={noteId}
                  blockId={blockId}
                  segments={line.segments}
                  isMemorizeMode={memorizeFlag}
                  focusedItemId={focusedItemId}
                  getMastery={getMastery}
                  isItemHidden={isItemHidden}
                  onToggleItem={onToggleItem}
                  onFocusItem={onFocusItem}
                  onRateMastery={onRateMastery}
                />
              </div>
            </div>
          );
        }

        if (line.kind === 'numbered') {
          return (
            <div key={line.lineIndex} className="flex items-start gap-2 pl-1">
              <span className="font-semibold text-slate-500 shrink-0 select-none">
                {line.numberLabel}
              </span>
              <div className="flex-1 min-w-0">
                <InlineSegmentsView
                  noteId={noteId}
                  blockId={blockId}
                  segments={line.segments}
                  isMemorizeMode={memorizeFlag}
                  focusedItemId={focusedItemId}
                  getMastery={getMastery}
                  isItemHidden={isItemHidden}
                  onToggleItem={onToggleItem}
                  onFocusItem={onFocusItem}
                  onRateMastery={onRateMastery}
                />
              </div>
            </div>
          );
        }

        return (
          <p key={line.lineIndex}>
            <InlineSegmentsView
              noteId={noteId}
              blockId={blockId}
              segments={line.segments}
              isMemorizeMode={memorizeFlag}
              focusedItemId={focusedItemId}
              getMastery={getMastery}
              isItemHidden={isItemHidden}
              onToggleItem={onToggleItem}
              onFocusItem={onFocusItem}
              onRateMastery={onRateMastery}
            />
          </p>
        );
      })}
    </div>
  );

  if (isMemorizeMode) {
    return (
      <div id={`block-${blockId}`} className="py-1 scroll-mt-28">
        {content.trim() ? (
          renderFormattedContent(true)
        ) : (
          <p className="text-sm text-slate-400 italic">（空のテキストブロック）</p>
        )}
      </div>
    );
  }

  return (
    <div id={`block-${blockId}`} className="space-y-3 scroll-mt-28">
      {/* 編集ツールバー */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500 mr-1">
            選択語句をマスク化:
          </span>
          {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
            const meta = MASK_COLOR_META[c];
            const isSelected = activeMaskColor === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => applyMaskToSelection(c)}
                title={`${meta.label} でマスク化 (Ctrl/Cmd + M)`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border transition-all cursor-pointer ${
                  meta.badgeCls
                } ${isSelected ? 'ring-2 ring-indigo-500/40' : 'opacity-85 hover:opacity-100'}`}
              >
                <span className={`w-2 h-2 rounded-full ${meta.dotBg}`} />
                {meta.label}
              </button>
            );
          })}

          <span className="h-4 w-px bg-slate-200 mx-1" />

          <button
            type="button"
            onClick={() => insertSnippet('## ', '見出しタイトル')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
            title="見出しを挿入"
          >
            <Heading2 className="w-3.5 h-3.5" />
            見出し
          </button>

          <button
            type="button"
            onClick={() => insertSnippet('- ', '箇条書き項目')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
            title="箇条書きを挿入"
          >
            <List className="w-3.5 h-3.5" />
            箇条書き
          </button>

          <button
            type="button"
            onClick={() => insertSnippet('[? ', 'あとで調べる内容', ']')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
            title="「あとで調べる（？）」付箋を挿入"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
            ？付箋
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowLivePreview((v) => !v)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
            showLivePreview
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          プレビュー
        </button>
      </div>

      <textarea
        ref={textareaRef}
        rows={rowCount}
        value={content}
        onChange={(e) => onChangeContent(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="まとめテキストを入力…（語句を選択して Ctrl/Cmd + M または上の色ボタンで ==[red]重要語句== のようにマスク化できます）"
        className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 resize-y font-sans"
      />

      {showLivePreview && content.trim() !== '' && (
        <div className="rounded-xl bg-slate-50/80 border border-dashed border-slate-200 p-3.5">
          <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
            表示プレビュー（暗記モードに切り替えるとタップで隠れます）
          </div>
          {renderFormattedContent(false)}
        </div>
      )}
    </div>
  );
}

import { FileCheck2, FileQuestion, Printer, X } from 'lucide-react';
import { useState } from 'react';
import type { Note, Subject } from '../../types';
import {
  parseMarkdownBlock,
  type InlineSegment,
} from '../../utils/markdownParser';

export type PrintSheetMode = 'worksheet' | 'answer_key';

interface PrintSheetModalProps {
  isOpen: boolean;
  note: Note;
  subject?: Subject;
  onClose: () => void;
}

export function PrintSheetModal({
  isOpen,
  note,
  subject,
  onClose,
}: PrintSheetModalProps) {
  const [sheetMode, setSheetMode] = useState<PrintSheetMode>('worksheet');
  const [showExamHeader, setShowExamHeader] = useState(true);

  if (!isOpen) return null;

  let blankCounter = 0;
  const nextBlankNumber = () => {
    blankCounter += 1;
    return blankCounter;
  };

  const renderPrintSegments = (segments: InlineSegment[]) =>
    segments.map((seg, idx) => {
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
        return null; // テスト印刷時は個人用疑問付箋を除外して美しく整形
      }

      const num = nextBlankNumber();
      if (sheetMode === 'worksheet') {
        // 問題用紙モード：マスク部分を白抜き＋下線＋問題番号
        const minChars = Math.max(4, seg.answer.length + 2);
        return (
          <span
            key={idx}
            style={{ minWidth: `${minChars}em` }}
            className="inline-flex items-baseline justify-start mx-1 px-1.5 border-b-2 border-slate-800 bg-white align-baseline"
          >
            <span className="text-[10px] font-bold text-slate-500 mr-1 select-none">
              ({num})
            </span>
            <span className="opacity-0 select-none">{seg.answer}</span>
          </span>
        );
      }

      // 解答用紙モード：マスク部分を赤字強調＋赤下線
      return (
        <span
          key={idx}
          className="inline-flex items-baseline mx-1 px-1 border-b-2 border-red-600 text-red-600 font-extrabold bg-red-50/60 rounded-t-xs"
        >
          <span className="text-[10px] font-bold text-red-500 mr-1">
            ({num})
          </span>
          <span>{seg.answer}</span>
        </span>
      );
    });

  return (
    <div
      id="print-modal-backdrop"
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex flex-col overflow-y-auto"
    >
      {/* 上部ツールバー（印刷時は非表示 .no-print） */}
      <div className="sticky top-0 z-20 bg-slate-900 text-white px-4 sm:px-6 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-indigo-400" />
            <span className="font-bold text-sm">
              テスト用紙 印刷／PDF出力プレビュー
            </span>
          </div>

          {/* 問題用紙モード ⇔ 解答用紙モード切替 */}
          <div className="inline-flex rounded-xl bg-slate-800 p-1 border border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setSheetMode('worksheet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                sheetMode === 'worksheet'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileQuestion className="w-3.5 h-3.5 text-indigo-600" />
              問題用紙モード（白抜き＋下線）
            </button>
            <button
              type="button"
              onClick={() => setSheetMode('answer_key')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                sheetMode === 'answer_key'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              解答用紙モード（赤字強調）
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showExamHeader}
              onChange={(e) => setShowExamHeader(e.target.checked)}
              className="rounded accent-indigo-500"
            />
            <span>氏名・得点欄ヘッダーを表示</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold shadow-sm cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            印刷 ／ PDFとして保存
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="プレビューを閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* A4縦シートプレビュー本体（@media print ではこの領域のみがA4出力される） */}
      <div className="flex-1 py-6 px-3 sm:px-6 print-sheet-wrapper">
        <article
          id="print-sheet-area"
          className="max-w-[210mm] mx-auto bg-white text-slate-900 shadow-2xl rounded-lg p-8 sm:p-12 space-y-6 print:shadow-none print:rounded-none print:p-0 print:max-w-none"
        >
          {/* テスト用紙タイトル＆氏名・得点ヘッダー */}
          <header className="border-b-2 border-slate-900 pb-4 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-bold text-slate-600">
                  {subject?.name ?? '学習確認プリント'} ｜{' '}
                  {sheetMode === 'worksheet' ? '【問題用紙】' : '【解答・解説】'}
                </div>
                <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">
                  {note.title || '無題のノート'}
                </h1>
              </div>

              <span
                className={`px-3 py-1 rounded border text-xs font-extrabold shrink-0 ${
                  sheetMode === 'worksheet'
                    ? 'border-slate-800 text-slate-900'
                    : 'border-red-600 text-red-600 bg-red-50'
                }`}
              >
                {sheetMode === 'worksheet' ? '問題プリント' : '模範解答'}
              </span>
            </div>

            {showExamHeader && (
              <div className="grid grid-cols-3 gap-4 pt-2 text-xs text-slate-700">
                <div className="border-b border-slate-400 pb-1">
                  実施日：　　年　　月　　日
                </div>
                <div className="border-b border-slate-400 pb-1">
                  氏名：
                </div>
                <div className="border-b border-slate-400 pb-1 text-right">
                  得点：　　　　 / 　　　　点
                </div>
              </div>
            )}
          </header>

          {/* ブロック本文の整形出力 */}
          <div className="space-y-6 text-[13.5px] leading-relaxed">
            {note.blocks.map((block) => {
              if (block.type === 'markdown') {
                const lines = parseMarkdownBlock(block.id, block.content);
                return (
                  <section key={block.id} className="space-y-2 break-inside-avoid-page">
                    {lines.map((line) => {
                      if (line.kind === 'empty') {
                        return <div key={line.lineIndex} className="h-1.5" />;
                      }
                      if (line.kind === 'h1') {
                        return (
                          <h2
                            key={line.lineIndex}
                            className="text-lg font-extrabold text-slate-900 border-b border-slate-300 pb-1 pt-2"
                          >
                            {renderPrintSegments(line.segments)}
                          </h2>
                        );
                      }
                      if (line.kind === 'h2') {
                        return (
                          <h3
                            key={line.lineIndex}
                            className="text-base font-bold text-slate-900 pt-1.5"
                          >
                            ■ {renderPrintSegments(line.segments)}
                          </h3>
                        );
                      }
                      if (line.kind === 'h3') {
                        return (
                          <h4
                            key={line.lineIndex}
                            className="text-sm font-bold text-slate-800 pt-1"
                          >
                            {renderPrintSegments(line.segments)}
                          </h4>
                        );
                      }
                      if (line.kind === 'bullet') {
                        return (
                          <div
                            key={line.lineIndex}
                            className="flex items-start gap-2 pl-2"
                          >
                            <span className="font-bold">・</span>
                            <div className="flex-1">
                              {renderPrintSegments(line.segments)}
                            </div>
                          </div>
                        );
                      }
                      if (line.kind === 'numbered') {
                        return (
                          <div
                            key={line.lineIndex}
                            className="flex items-start gap-2 pl-2"
                          >
                            <span className="font-bold">{line.numberLabel}</span>
                            <div className="flex-1">
                              {renderPrintSegments(line.segments)}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <p key={line.lineIndex}>
                          {renderPrintSegments(line.segments)}
                        </p>
                      );
                    })}
                  </section>
                );
              }

              if (block.type === 'toggle_qa') {
                const ansLines = parseMarkdownBlock(
                  `${block.id}_ans`,
                  block.answer,
                );
                return (
                  <section
                    key={block.id}
                    className="rounded-lg border border-slate-400 p-3.5 space-y-2 break-inside-avoid"
                  >
                    <div className="font-bold text-slate-900">
                      問：{block.question}
                    </div>
                    {sheetMode === 'worksheet' ? (
                      <div className="pt-2 space-y-4">
                        <div className="border-b border-dashed border-slate-400 h-5 text-xs text-slate-400">
                          解答欄：
                        </div>
                        <div className="border-b border-dashed border-slate-400 h-5" />
                      </div>
                    ) : (
                      <div className="pt-1.5 border-t border-slate-200 text-red-600 font-bold space-y-1">
                        <div>【解答・解説】</div>
                        {ansLines.map((l) =>
                          l.kind === 'empty' ? null : (
                            <div key={l.lineIndex}>
                              {renderPrintSegments(l.segments)}
                            </div>
                          ),
                        )}
                      </div>
                    )}
                  </section>
                );
              }

              if (block.type === 'table') {
                return (
                  <section key={block.id} className="break-inside-avoid">
                    <table className="w-full border-collapse border border-slate-600 text-xs">
                      <thead>
                        <tr className="bg-slate-100">
                          {block.headers.map((h, i) => (
                            <th
                              key={i}
                              className="border border-slate-600 px-2.5 py-2 text-left font-bold text-slate-900"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {block.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell) => {
                              if (!cell.isMasked || !cell.text.trim()) {
                                return (
                                  <td
                                    key={cell.id}
                                    className="border border-slate-600 px-2.5 py-2 text-slate-900"
                                  >
                                    {cell.text}
                                  </td>
                                );
                              }

                              const num = nextBlankNumber();
                              if (sheetMode === 'worksheet') {
                                return (
                                  <td
                                    key={cell.id}
                                    className="border border-slate-600 px-2.5 py-2.5 bg-white"
                                  >
                                    <div className="border-b border-slate-700 pb-0.5 text-slate-500 font-bold">
                                      ({num})
                                    </div>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={cell.id}
                                  className="border border-slate-600 px-2.5 py-2 bg-red-50/50 text-red-600 font-extrabold"
                                >
                                  ({num}) {cell.text}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                );
              }

              if (block.type === 'media') {
                return (
                  <section
                    key={block.id}
                    className="space-y-2 break-inside-avoid"
                  >
                    <div className="relative w-full max-w-[165mm] mx-auto border border-slate-300 rounded overflow-hidden">
                      <img
                        src={block.dataUrl}
                        alt="印刷図表"
                        className="block w-full h-auto"
                      />
                      {block.masks.map((m) => {
                        const num = nextBlankNumber();
                        return (
                          <div
                            key={m.id}
                            style={{
                              left: `${m.x}%`,
                              top: `${m.y}%`,
                              width: `${m.width}%`,
                              height: `${m.height}%`,
                            }}
                            className={`absolute flex items-center justify-center rounded-xs ${
                              sheetMode === 'worksheet'
                                ? 'bg-white border-2 border-slate-900 text-slate-900 font-bold text-xs'
                                : 'bg-red-50/25 border-2 border-red-600 text-red-700 font-extrabold text-xs'
                            }`}
                          >
                            <span className="bg-white/90 px-1 rounded">
                              ({num})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              }

              return null;
            })}
          </div>
        </article>
      </div>
    </div>
  );
}

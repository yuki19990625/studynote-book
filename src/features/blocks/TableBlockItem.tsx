import {
  Columns3,
  Eraser,
  EyeOff,
  Plus,
  Rows3,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { MasteryButtons } from '../../components/MasteryButtons';
import type { MaskColor, MasteryLevel, TableCell } from '../../types';
import { buildReviewItemId } from '../../utils/markdownParser';
import { MASK_COLOR_META, MASTERY_META } from '../../utils/maskStyles';

interface TableBlockItemProps {
  noteId: string;
  blockId: string;
  headers: string[];
  rows: TableCell[][];
  isMemorizeMode: boolean;
  onChangeTable: (nextHeaders: string[], nextRows: TableCell[][]) => void;
  onResetBlockReveals: (blockId: string) => void;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

function makeCellId(): string {
  return `cell_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function TableBlockItem({
  noteId,
  blockId,
  headers,
  rows,
  isMemorizeMode,
  onChangeTable,
  onResetBlockReveals,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: TableBlockItemProps) {
  const [toolColor, setToolColor] = useState<MaskColor>('red');

  // 列単位で一括マスク / 解除トグル
  const handleToggleColumnMask = (colIndex: number) => {
    const nonEmptyInCol = rows.filter(
      (r) => r[colIndex] && r[colIndex].text.trim() !== '',
    );
    const targetList = nonEmptyInCol.length > 0 ? nonEmptyInCol : rows;
    const allMaskedWithSameColor =
      targetList.length > 0 &&
      targetList.every(
        (r) =>
          r[colIndex]?.isMasked && r[colIndex]?.maskColor === toolColor,
      );

    const nextRows = rows.map((row) =>
      row.map((cell, cIdx) => {
        if (cIdx !== colIndex) return cell;
        if (allMaskedWithSameColor) {
          return { ...cell, isMasked: false };
        }
        return {
          ...cell,
          isMasked: cell.text.trim() !== '' || !isMemorizeMode,
          maskColor: toolColor,
        };
      }),
    );

    onChangeTable(headers, nextRows);
    onResetBlockReveals(blockId);
  };

  // ランダムで50%のセルを虫食いマスク化
  const handleRandomHalfMask = () => {
    const candidates: Array<{ r: number; c: number }> = [];
    rows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (cell.text.trim() !== '') {
          candidates.push({ r: rIdx, c: cIdx });
        }
      });
    });

    if (candidates.length === 0) return;

    // Fisher-Yates シャッフル
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const maskTargetCount = Math.max(1, Math.round(shuffled.length * 0.5));
    const chosenSet = new Set(
      shuffled.slice(0, maskTargetCount).map((pos) => `${pos.r}:${pos.c}`),
    );

    const nextRows = rows.map((row, rIdx) =>
      row.map((cell, cIdx) => {
        const shouldMask = chosenSet.has(`${rIdx}:${cIdx}`);
        return {
          ...cell,
          isMasked: shouldMask,
          maskColor: shouldMask ? cell.maskColor || toolColor : cell.maskColor,
        };
      }),
    );

    onChangeTable(headers, nextRows);
    onResetBlockReveals(blockId);
  };

  // 表のマスク全解除
  const handleClearAllMasks = () => {
    const nextRows = rows.map((row) =>
      row.map((cell) => ({ ...cell, isMasked: false })),
    );
    onChangeTable(headers, nextRows);
    onResetBlockReveals(blockId);
  };

  // 行の追加
  const handleAddRow = () => {
    const newRow: TableCell[] = headers.map(() => ({
      id: makeCellId(),
      text: '',
      isMasked: false,
      maskColor: toolColor,
    }));
    onChangeTable(headers, [...rows, newRow]);
  };

  // 行の削除
  const handleDeleteRow = (rowIndex: number) => {
    if (rows.length <= 1) return;
    onChangeTable(
      headers,
      rows.filter((_, idx) => idx !== rowIndex),
    );
  };

  // 列の追加
  const handleAddColumn = () => {
    const nextHeaders = [...headers, `列 ${headers.length + 1}`];
    const nextRows = rows.map((row) => [
      ...row,
      {
        id: makeCellId(),
        text: '',
        isMasked: false,
        maskColor: toolColor,
      },
    ]);
    onChangeTable(nextHeaders, nextRows);
  };

  // 列の削除
  const handleDeleteColumn = (colIndex: number) => {
    if (headers.length <= 1) return;
    const nextHeaders = headers.filter((_, idx) => idx !== colIndex);
    const nextRows = rows.map((row) =>
      row.filter((_, idx) => idx !== colIndex),
    );
    onChangeTable(nextHeaders, nextRows);
  };

  return (
    <div id={`block-${blockId}`} className="space-y-2.5 scroll-mt-28">
      {/* 表ツールバー（虫食い一括操作） */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/90 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-600 mr-0.5">
            表の虫食い操作:
          </span>

          {/* 適用マスク色 */}
          <div className="inline-flex items-center rounded-md bg-white border border-slate-200 p-0.5">
            {(['red', 'blue', 'green'] as MaskColor[]).map((c) => {
              const m = MASK_COLOR_META[c];
              const active = toolColor === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setToolColor(c)}
                  title={`一括マスクに使う色: ${m.label}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? `${m.badgeCls} shadow-2xs`
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${m.dotBg}`} />
                  {m.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRandomHalfMask}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors cursor-pointer shadow-2xs"
            title="表内のセルからランダムに50%を虫食いマスクにします"
          >
            <Shuffle className="w-3.5 h-3.5" />
            ランダムで50%をマスク
          </button>

          <button
            type="button"
            onClick={handleClearAllMasks}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-medium transition-colors cursor-pointer"
            title="この表のすべてのマスク設定を解除します"
          >
            <Eraser className="w-3.5 h-3.5 text-slate-500" />
            表のマスク全解除
          </button>
        </div>

        {/* 列単位の一括マスクボタン群 */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-slate-500">列一括マスク:</span>
          {headers.map((h, cIdx) => {
            const anyMasked = rows.some((r) => r[cIdx]?.isMasked);
            return (
              <button
                key={cIdx}
                type="button"
                onClick={() => handleToggleColumnMask(cIdx)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                  anyMasked
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                title={`「${h || `列${cIdx + 1}`}」列を一括マスク／解除`}
              >
                <EyeOff className="w-3 h-3" />
                {h ? (h.length > 6 ? `${h.slice(0, 6)}…` : h) : `列${cIdx + 1}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* テーブル本体 */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {headers.map((header, cIdx) => (
                <th
                  key={cIdx}
                  className="px-3 py-2.5 text-left font-bold text-slate-700 border-r border-slate-200 last:border-r-0 min-w-[130px]"
                >
                  {isMemorizeMode ? (
                    <span>{header || `列 ${cIdx + 1}`}</span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={header}
                        onChange={(e) => {
                          const next = [...headers];
                          next[cIdx] = e.target.value;
                          onChangeTable(next, rows);
                        }}
                        placeholder={`見出し ${cIdx + 1}`}
                        className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-400"
                      />
                      {headers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteColumn(cIdx)}
                          title="この列を削除"
                          className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </th>
              ))}
              {!isMemorizeMode && (
                <th className="w-10 px-2 py-2 text-center text-xs text-slate-400">
                  行
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/40"
              >
                {row.map((cell, cIdx) => {
                  const cellItemId = buildReviewItemId(
                    noteId,
                    blockId,
                    `cell:${cell.id}`,
                  );
                  const colorMeta = MASK_COLOR_META[cell.maskColor];
                  const mastery = getMastery(cellItemId);
                  const masteryMeta = MASTERY_META[mastery];
                  const isFocused = focusedItemId === cellItemId;

                  if (isMemorizeMode) {
                    const isMaskable = cell.isMasked && cell.text.trim() !== '';
                    if (!isMaskable) {
                      return (
                        <td
                          key={cell.id}
                          className="px-3 py-2.5 text-slate-800 border-r border-slate-100 last:border-r-0 align-middle"
                        >
                          {cell.text || (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    }

                    const hidden = isItemHidden(cellItemId, cell.maskColor);

                    return (
                      <td
                        key={cell.id}
                        data-item-id={cellItemId}
                        onClick={() => {
                          onFocusItem(cellItemId);
                          onToggleItem(cellItemId, cell.maskColor);
                        }}
                        className={`px-2.5 py-2 border-r border-slate-100 last:border-r-0 align-middle cursor-pointer select-none transition-all ${
                          isFocused
                            ? 'ring-2 ring-inset ring-indigo-600 bg-indigo-50/30'
                            : ''
                        }`}
                      >
                        {hidden ? (
                          <div
                            className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${colorMeta.hiddenBg} ${colorMeta.hiddenHover} ${colorMeta.hiddenBorder}`}
                          >
                            <span className="text-[11px] font-semibold text-white/90">
                              タップで表示
                            </span>
                            {mastery !== 'unrated' && (
                              <span
                                className={`inline-flex items-center justify-center w-5 h-5 rounded text-xs font-bold shrink-0 ${masteryMeta.hiddenBadgeCls}`}
                              >
                                {masteryMeta.symbol}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            className={`w-full px-2.5 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 ${colorMeta.revealedBg} ${colorMeta.revealedBorder}`}
                          >
                            <span
                              className={`font-bold text-sm ${colorMeta.revealedText}`}
                            >
                              {cell.text}
                            </span>
                            <MasteryButtons
                              mastery={mastery}
                              size="xs"
                              onChange={(next) => {
                                onFocusItem(cellItemId);
                                onRateMastery(cellItemId, next);
                              }}
                            />
                          </div>
                        )}
                      </td>
                    );
                  }

                  // 編集モード時のセル
                  return (
                    <td
                      key={cell.id}
                      className="p-2 border-r border-slate-100 last:border-r-0 align-top"
                    >
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={cell.text}
                          onChange={(e) => {
                            const nextRows = rows.map((r, ri) =>
                              ri === rIdx
                                ? r.map((c, ci) =>
                                    ci === cIdx
                                      ? { ...c, text: e.target.value }
                                      : c,
                                  )
                                : r,
                            );
                            onChangeTable(headers, nextRows);
                          }}
                          placeholder="セル内容…"
                          className={`w-full rounded-md border px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                            cell.isMasked
                              ? `${colorMeta.revealedBg} ${colorMeta.revealedBorder} font-semibold`
                              : 'bg-white border-slate-200'
                          }`}
                        />
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const nextRows = rows.map((r, ri) =>
                                ri === rIdx
                                  ? r.map((c, ci) =>
                                      ci === cIdx
                                        ? {
                                            ...c,
                                            isMasked: !c.isMasked,
                                            maskColor: !c.isMasked
                                              ? c.maskColor || toolColor
                                              : c.maskColor,
                                          }
                                        : c,
                                    )
                                  : r,
                              );
                              onChangeTable(headers, nextRows);
                            }}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                              cell.isMasked
                                ? colorMeta.badgeCls
                                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <EyeOff className="w-3 h-3" />
                            {cell.isMasked
                              ? `マスク(${colorMeta.shortLabel})`
                              : 'マスクなし'}
                          </button>

                          {cell.isMasked && (
                            <div className="flex items-center gap-1">
                              {(['red', 'blue', 'green'] as MaskColor[]).map(
                                (mc) => (
                                  <button
                                    key={mc}
                                    type="button"
                                    onClick={() => {
                                      const nextRows = rows.map((r, ri) =>
                                        ri === rIdx
                                          ? r.map((c, ci) =>
                                              ci === cIdx
                                                ? { ...c, maskColor: mc }
                                                : c,
                                            )
                                          : r,
                                      );
                                      onChangeTable(headers, nextRows);
                                    }}
                                    title={MASK_COLOR_META[mc].label}
                                    className={`w-3.5 h-3.5 rounded-full cursor-pointer border ${
                                      MASK_COLOR_META[mc].dotBg
                                    } ${
                                      cell.maskColor === mc
                                        ? 'ring-2 ring-offset-1 ring-slate-600 border-white'
                                        : 'opacity-45 hover:opacity-100 border-transparent'
                                    }`}
                                  />
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  );
                })}

                {!isMemorizeMode && (
                  <td className="px-1.5 py-2 text-center align-middle">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(rIdx)}
                        title="この行を削除"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 編集モード時の行・列追加フッター */}
      {!isMemorizeMode && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
          >
            <Rows3 className="w-3.5 h-3.5" />
            <Plus className="w-3 h-3 -ml-1" />
            行を追加
          </button>
          <button
            type="button"
            onClick={handleAddColumn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
          >
            <Columns3 className="w-3.5 h-3.5" />
            <Plus className="w-3 h-3 -ml-1" />
            列を追加
          </button>
        </div>
      )}
    </div>
  );
}

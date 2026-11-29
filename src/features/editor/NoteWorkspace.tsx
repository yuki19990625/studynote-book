import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  HelpCircle,
  PenTool,
  Plus,
  Table2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  HandwritingToolState,
  MaskColor,
  MasteryLevel,
  Note,
  NoteBlock,
  Subject,
} from '../../types';
import { MarkdownBlockItem } from '../blocks/MarkdownBlockItem';
import { MediaBlockItem } from '../blocks/MediaBlockItem';
import { TableBlockItem } from '../blocks/TableBlockItem';
import { ToggleQABlockItem } from '../blocks/ToggleQABlockItem';
import { HandwritingCanvasLayer } from '../handwriting/HandwritingCanvasLayer';
import {
  HandwritingToolbar,
  PEN_COLORS,
  PEN_WIDTHS,
} from '../handwriting/HandwritingToolbar';
import {
  MediaImportModal,
  type ImportedMediaPayload,
} from '../media/MediaImportModal';

interface NoteWorkspaceProps {
  note: Note;
  subjects: Subject[];
  isMemorizeMode: boolean;
  activeMaskColor: MaskColor;
  autoFocusQaBlockId: string | null;
  onClearAutoFocusQa: () => void;
  onChangeActiveMaskColor: (color: MaskColor) => void;
  onUpdateNote: (updater: (prev: Note) => Note) => void;
  onResetBlockReveals: (blockId: string) => void;
  focusedItemId: string | null;
  getMastery: (itemId: string) => MasteryLevel;
  isItemHidden: (itemId: string, color: MaskColor) => boolean;
  onToggleItem: (itemId: string, color: MaskColor) => void;
  onFocusItem: (itemId: string) => void;
  onRateMastery: (itemId: string, next: MasteryLevel) => void;
}

export function createNewBlock(
  type: 'markdown' | 'toggle_qa' | 'table',
): NoteBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  if (type === 'markdown') {
    return {
      id,
      type: 'markdown',
      content: '',
    };
  }

  if (type === 'toggle_qa') {
    return {
      id,
      type: 'toggle_qa',
      question: '',
      answer: '',
      maskColor: 'red',
    };
  }

  const mkCell = (
    text = '',
    isMasked = false,
    maskColor: MaskColor = 'red',
  ) => ({
    id: `cell_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    text,
    isMasked,
    maskColor,
  });

  return {
    id,
    type: 'table',
    headers: ['項目', '重要語句・年号', '特徴・解説'],
    rows: [
      [
        mkCell('', false, 'red'),
        mkCell('', true, 'red'),
        mkCell('', false, 'green'),
      ],
      [
        mkCell('', false, 'red'),
        mkCell('', true, 'blue'),
        mkCell('', false, 'green'),
      ],
    ],
  };
}

export function NoteWorkspace({
  note,
  subjects,
  isMemorizeMode,
  activeMaskColor,
  autoFocusQaBlockId,
  onClearAutoFocusQa,
  onChangeActiveMaskColor,
  onUpdateNote,
  onResetBlockReveals,
  focusedItemId,
  getMastery,
  isItemHidden,
  onToggleItem,
  onFocusItem,
  onRateMastery,
}: NoteWorkspaceProps) {
  const [tagInput, setTagInput] = useState('');
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);

  // ノート上・メディアブロック共通の手書きペン設定
  const [handwritingSettings, setHandwritingSettings] =
    useState<HandwritingToolState>({
      tool: 'pen',
      color: PEN_COLORS[1].value, // デフォルト赤ペン
      width: PEN_WIDTHS[1].value,
      palmRejection: true, // デフォルトON（pen優先、touchはスクロール・タップ透過）
    });

  // ノート全体に重なる手書き注釈モードのON/OFFと表示切替
  const [noteHandwritingActive, setNoteHandwritingActive] = useState(false);
  const [hideNoteStrokes, setHideNoteStrokes] = useState(false);

  const noteStrokes = note.handwritingStrokes ?? [];

  const handleAddTag = () => {
    const cleaned = tagInput.trim().replace(/^#/, '');
    if (!cleaned) return;
    if (!note.tags.includes(cleaned)) {
      onUpdateNote((prev) => ({
        ...prev,
        tags: [...prev.tags, cleaned],
      }));
    }
    setTagInput('');
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const handleRemoveTag = (target: string) => {
    onUpdateNote((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== target),
    }));
  };

  const handleMoveBlock = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= note.blocks.length) return;
    onUpdateNote((prev) => {
      const next = [...prev.blocks];
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      return { ...prev, blocks: next };
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    onUpdateNote((prev) => {
      const filtered = prev.blocks.filter((b) => b.id !== blockId);
      return {
        ...prev,
        blocks: filtered.length > 0 ? filtered : [createNewBlock('markdown')],
      };
    });
  };

  const handleInsertBlockAfter = (
    index: number,
    type: 'markdown' | 'toggle_qa' | 'table',
  ) => {
    const newBlk = createNewBlock(type);
    onUpdateNote((prev) => {
      const next = [...prev.blocks];
      next.splice(index + 1, 0, newBlk);
      return { ...prev, blocks: next };
    });
  };

  const handleImportMediaList = (items: ImportedMediaPayload[]) => {
    if (items.length === 0) return;
    const now = Date.now();
    const mediaBlocks: NoteBlock[] = items.map((item, idx) => ({
      id: `blk_media_${(now + idx).toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'media',
      mimeType: item.mimeType,
      dataUrl: item.dataUrl,
      masks: item.masks ?? [],
      strokes: [],
    }));

    onUpdateNote((prev) => ({
      ...prev,
      blocks: [...prev.blocks, ...mediaBlocks],
    }));
  };

  // メディアブロック以外でスタイラスペン(pointerType === 'pen')を当てた場合にノート手書きレイヤーを自動起動
  const handleBodyPointerDownCapture = (
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType !== 'pen' || noteHandwritingActive) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-media-block="true"]')) {
      return;
    }
    setNoteHandwritingActive(true);
    setHideNoteStrokes(false);
  };

  const currentSubject = subjects.find((s) => s.id === note.subjectId);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-5 pb-24">
      {/* ノートヘッダーカード */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {isMemorizeMode ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: currentSubject?.color ?? '#4f46e5' }}
              />
              <span>{currentSubject?.name ?? '未分類'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">科目フォルダ:</span>
              <select
                value={note.subjectId}
                onChange={(e) =>
                  onUpdateNote((prev) => ({
                    ...prev,
                    subjectId: e.target.value,
                  }))
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-400"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {/* ノート全体への手書き注釈レイヤートグル */}
            {noteStrokes.length > 0 && !noteHandwritingActive && (
              <button
                type="button"
                onClick={() => setHideNoteStrokes((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium cursor-pointer"
              >
                {hideNoteStrokes ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    手書き表示 ({noteStrokes.length})
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    手書きを隠す
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNoteHandwritingActive((v) => !v);
                setHideNoteStrokes(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                noteHandwritingActive
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="ノート全体の上に重なる透明手書きレイヤーで赤ペン添削や矢印を書き込めます"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>
                ノート手書き注釈 {noteHandwritingActive ? 'ON' : 'OFF'}
              </span>
              {noteStrokes.length > 0 && (
                <span
                  className={`px-1.5 rounded-full text-[10px] font-bold ${
                    noteHandwritingActive
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-50 text-indigo-700'
                  }`}
                >
                  {noteStrokes.length}
                </span>
              )}
            </button>

            <span className="text-slate-400">
              最終更新:{' '}
              {new Date(note.updatedAt).toLocaleString('ja-JP', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </div>

        {/* タイトル */}
        {isMemorizeMode ? (
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
            {note.title || '無題のノート'}
          </h1>
        ) : (
          <input
            type="text"
            value={note.title}
            onChange={(e) =>
              onUpdateNote((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="ノートのタイトルを入力…"
            className="w-full text-xl sm:text-3xl font-extrabold text-slate-900 placeholder:text-slate-300 border-b border-slate-200 focus:border-indigo-400 pb-1.5 focus:outline-none"
          />
        )}

        {/* タグ領域 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-slate-400 mr-0.5 shrink-0" />
          {note.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-xs font-medium"
            >
              #{tag}
              {!isMemorizeMode && (
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  className="text-indigo-400 hover:text-indigo-800 cursor-pointer"
                  aria-label={`${tag}タグを削除`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}

          {!isMemorizeMode && (
            <div className="inline-flex items-center gap-1">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagKeyDown}
                onBlur={handleAddTag}
                placeholder="＋タグを追加 (Enter)"
                className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400 w-36"
              />
            </div>
          )}

          {isMemorizeMode && note.tags.length === 0 && (
            <span className="text-xs text-slate-400">タグなし</span>
          )}
        </div>

        {/* ノート手書き注釈モードON時のツールバー */}
        {noteHandwritingActive && (
          <div className="pt-1">
            <HandwritingToolbar
              settings={handwritingSettings}
              onChangeSettings={setHandwritingSettings}
              canUndo={noteStrokes.length > 0}
              hasStrokes={noteStrokes.length > 0}
              onUndo={() =>
                onUpdateNote((prev) => ({
                  ...prev,
                  handwritingStrokes: (prev.handwritingStrokes ?? []).slice(
                    0,
                    -1,
                  ),
                }))
              }
              onClearAll={() =>
                onUpdateNote((prev) => ({
                  ...prev,
                  handwritingStrokes: [],
                }))
              }
              clearLabel="ノート手書きを全消去"
            />
          </div>
        )}
      </div>

      {/* ブロック一覧 ＋ ノート全体手書き透明Canvasオーバーレイ */}
      <div
        onPointerDownCapture={handleBodyPointerDownCapture}
        className="relative"
      >
        <div className="space-y-4">
          {note.blocks.map((block, index) => {
            const blockTypeLabel =
              block.type === 'markdown'
                ? 'テキスト・インライン穴埋め'
                : block.type === 'toggle_qa'
                  ? 'トグル Q&A'
                  : block.type === 'table'
                    ? '比較表・セル虫食い'
                    : '図表・PDF（自由マスク＆手書き）';

            return (
              <div
                key={block.id}
                data-media-block={block.type === 'media' ? 'true' : undefined}
                className={`bg-white rounded-2xl border border-slate-200/90 shadow-2xs transition-all ${
                  isMemorizeMode ? 'p-5 sm:p-6' : 'p-4 sm:p-5'
                }`}
              >
                {/* 編集モード時のブロックヘッダー操作バー */}
                {!isMemorizeMode && (
                  <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-100 text-xs text-slate-400">
                    <span className="font-semibold text-slate-500">
                      ブロック {index + 1}：{blockTypeLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveBlock(index, -1)}
                        title="ブロックを上へ移動"
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === note.blocks.length - 1}
                        onClick={() => handleMoveBlock(index, 1)}
                        title="ブロックを下へ移動"
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(block.id)}
                        title="このブロックを削除"
                        className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* ブロック種別ごとのレンダリング */}
                {block.type === 'markdown' && (
                  <MarkdownBlockItem
                    noteId={note.id}
                    blockId={block.id}
                    content={block.content}
                    isMemorizeMode={isMemorizeMode}
                    activeMaskColor={activeMaskColor}
                    onChangeActiveMaskColor={onChangeActiveMaskColor}
                    onChangeContent={(nextContent) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'markdown'
                            ? { ...b, content: nextContent }
                            : b,
                        ),
                      }))
                    }
                    focusedItemId={focusedItemId}
                    getMastery={getMastery}
                    isItemHidden={isItemHidden}
                    onToggleItem={onToggleItem}
                    onFocusItem={onFocusItem}
                    onRateMastery={onRateMastery}
                  />
                )}

                {block.type === 'toggle_qa' && (
                  <ToggleQABlockItem
                    noteId={note.id}
                    blockId={block.id}
                    question={block.question}
                    answer={block.answer}
                    maskColor={block.maskColor}
                    isMemorizeMode={isMemorizeMode}
                    autoFocusQuestion={autoFocusQaBlockId === block.id}
                    onClearAutoFocus={onClearAutoFocusQa}
                    onChangeQuestion={(q) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'toggle_qa'
                            ? { ...b, question: q }
                            : b,
                        ),
                      }))
                    }
                    onChangeAnswer={(a) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'toggle_qa'
                            ? { ...b, answer: a }
                            : b,
                        ),
                      }))
                    }
                    onChangeMaskColor={(mc) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'toggle_qa'
                            ? { ...b, maskColor: mc }
                            : b,
                        ),
                      }))
                    }
                    focusedItemId={focusedItemId}
                    getMastery={getMastery}
                    isItemHidden={isItemHidden}
                    onToggleItem={onToggleItem}
                    onFocusItem={onFocusItem}
                    onRateMastery={onRateMastery}
                  />
                )}

                {block.type === 'table' && (
                  <TableBlockItem
                    noteId={note.id}
                    blockId={block.id}
                    headers={block.headers}
                    rows={block.rows}
                    isMemorizeMode={isMemorizeMode}
                    onChangeTable={(nextHeaders, nextRows) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'table'
                            ? { ...b, headers: nextHeaders, rows: nextRows }
                            : b,
                        ),
                      }))
                    }
                    onResetBlockReveals={onResetBlockReveals}
                    focusedItemId={focusedItemId}
                    getMastery={getMastery}
                    isItemHidden={isItemHidden}
                    onToggleItem={onToggleItem}
                    onFocusItem={onFocusItem}
                    onRateMastery={onRateMastery}
                  />
                )}

                {block.type === 'media' && (
                  <MediaBlockItem
                    noteId={note.id}
                    blockId={block.id}
                    dataUrl={block.dataUrl}
                    masks={block.masks}
                    strokes={block.strokes}
                    isMemorizeMode={isMemorizeMode}
                    toolSettings={handwritingSettings}
                    onChangeToolSettings={setHandwritingSettings}
                    onChangeMasks={(nextMasks) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'media'
                            ? { ...b, masks: nextMasks }
                            : b,
                        ),
                      }))
                    }
                    onChangeStrokes={(nextStrokes) =>
                      onUpdateNote((prev) => ({
                        ...prev,
                        blocks: prev.blocks.map((b) =>
                          b.id === block.id && b.type === 'media'
                            ? { ...b, strokes: nextStrokes }
                            : b,
                        ),
                      }))
                    }
                    focusedItemId={focusedItemId}
                    getMastery={getMastery}
                    isItemHidden={isItemHidden}
                    onToggleItem={onToggleItem}
                    onFocusItem={onFocusItem}
                    onRateMastery={onRateMastery}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* ノート全体に重なる透明手書き注釈レイヤー */}
        {!hideNoteStrokes &&
          (noteHandwritingActive || noteStrokes.length > 0) && (
            <div
              className={`absolute inset-0 z-30 ${
                noteHandwritingActive
                  ? 'pointer-events-auto ring-2 ring-indigo-400/50 rounded-2xl'
                  : 'pointer-events-none'
              }`}
            >
              <HandwritingCanvasLayer
                strokes={noteStrokes}
                onChangeStrokes={(nextStrokes) =>
                  onUpdateNote((prev) => ({
                    ...prev,
                    handwritingStrokes: nextStrokes,
                  }))
                }
                interactive={noteHandwritingActive}
                toolSettings={handwritingSettings}
              />
            </div>
          )}
      </div>

      {/* 編集モード時の新規ブロック追加バー */}
      {!isMemorizeMode && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/70 p-4 flex flex-wrap items-center justify-center gap-2.5">
          <span className="text-xs font-semibold text-slate-500 mr-1">
            ブロックを追加:
          </span>
          <button
            type="button"
            onClick={() =>
              handleInsertBlockAfter(note.blocks.length - 1, 'markdown')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-indigo-600" />
            <Plus className="w-3 h-3 -ml-1" />
            テキスト・穴埋め
          </button>

          <button
            type="button"
            onClick={() =>
              handleInsertBlockAfter(note.blocks.length - 1, 'toggle_qa')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-semibold transition-colors cursor-pointer"
            title="ショートカット: Ctrl/Cmd + Shift + Q"
          >
            <HelpCircle className="w-4 h-4 text-indigo-600" />
            <Plus className="w-3 h-3 -ml-1" />
            トグル Q&amp;A
          </button>

          <button
            type="button"
            onClick={() =>
              handleInsertBlockAfter(note.blocks.length - 1, 'table')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Table2 className="w-4 h-4 text-emerald-600" />
            <Plus className="w-3 h-3 -ml-1" />
            比較表（セル虫食い）
          </button>

          <button
            type="button"
            onClick={() => setIsMediaModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
          >
            <FileImage className="w-4 h-4 text-rose-600" />
            <Plus className="w-3 h-3 -ml-1" />
            画像・PDF図表を取り込む
          </button>
        </div>
      )}

      {/* 画像・PDF取り込みモーダル */}
      <MediaImportModal
        isOpen={isMediaModalOpen}
        onClose={() => setIsMediaModalOpen(false)}
        onImportMediaList={handleImportMediaList}
      />
    </div>
  );
}

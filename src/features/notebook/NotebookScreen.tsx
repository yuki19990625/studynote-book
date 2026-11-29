import {
  ChevronLeft,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  Hand,
  Highlighter,
  LayoutGrid,
  Minus,
  PenTool,
  RotateCcw,
  Type,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db, makeId, useDexieLiveQuery } from '../../db/database';
import type {
  ActiveTool,
  Notebook,
  NotebookPage,
  PaperTemplate,
  TapeColor,
} from '../../types';
import { PageSheetCanvas, TAPE_STYLES } from './PageSheetCanvas';
import { PageThumbnailsDrawer } from './PageThumbnailsDrawer';

const INK_COLORS = [
  '#0f172a', // ブラック
  '#ef4444', // レッド
  '#2563eb', // ブルー
  '#059669', // グリーン
  '#eab308', // イエロー
];

const STROKE_WIDTHS = [
  { value: 2.2, label: '細' },
  { value: 4.0, label: '中' },
  { value: 7.5, label: '太' },
];

interface NotebookScreenProps {
  notebook: Notebook;
  onBackToBookshelf: () => void;
}

export function NotebookScreen({
  notebook,
  onBackToBookshelf,
}: NotebookScreenProps) {
  // 初期はマスキングテープめくりや閲覧がすぐできる view モード
  const [activeTool, setActiveTool] = useState<ActiveTool>('view');
  const [penColor, setPenColor] = useState<string>(INK_COLORS[0]);
  const [penWidth, setPenWidth] = useState<number>(STROKE_WIDTHS[1].value);
  const [tapeColor, setTapeColor] = useState<TapeColor>('red');
  const [palmRejection, setPalmRejection] = useState<boolean>(true);

  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(notebook.title);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    setTitleDraft(notebook.title);
  }, [notebook.title]);

  const pages = useDexieLiveQuery<NotebookPage[]>(
    () =>
      db.pages
        .where('notebookId')
        .equals(notebook.id)
        .sortBy('order'),
    [notebook.id],
    [],
  );

  // スクロール位置から現在のページ番号を自動検出
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || pages.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let maxRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > maxRatio) {
            maxRatio = entry.intersectionRatio;
            const idxAttr = entry.target.getAttribute('data-page-index');
            if (idxAttr !== null) bestIdx = Number(idxAttr);
          }
        }
        if (bestIdx >= 0) {
          setCurrentPageIndex(bestIdx);
        }
      },
      {
        root,
        threshold: [0.25, 0.5, 0.75],
      },
    );

    for (const el of pageRefs.current.values()) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [pages.length]);

  const scrollToPage = (index: number) => {
    const el = pageRefs.current.get(index);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPageIndex(index);
    }
  };

  // ページ更新（IndexedDB即時保存）
  const handleUpdatePage = useCallback(
    (pageId: string, updater: (prev: NotebookPage) => NotebookPage) => {
      void db.transaction('rw', [db.pages, db.notebooks], async () => {
        const current = await db.pages.get(pageId);
        if (!current) return;
        const now = Date.now();
        const updated = {
          ...updater(current),
          updatedAt: now,
        };
        await db.pages.put(updated);
        await db.notebooks.update(notebook.id, { updatedAt: now });
      });
    },
    [notebook.id],
  );

  // 現在ページの最後のストローク（またはテープ）を1手戻す
  const currentPage = pages[currentPageIndex] ?? pages[0];
  const canUndo =
    !!currentPage &&
    (currentPage.strokes.length > 0 ||
      (activeTool === 'tape' && currentPage.tapes.length > 0));

  const handleUndo = () => {
    if (!currentPage) return;
    if (activeTool === 'tape' && currentPage.tapes.length > 0) {
      handleUpdatePage(currentPage.id, (prev) => ({
        ...prev,
        tapes: prev.tapes.slice(0, -1),
      }));
      return;
    }
    if (currentPage.strokes.length > 0) {
      handleUpdatePage(currentPage.id, (prev) => ({
        ...prev,
        strokes: prev.strokes.slice(0, -1),
      }));
    }
  };

  // ノート内の全マスキングテープを一括で隠す／めくる
  const totalTapesCount = useMemo(
    () => pages.reduce((acc, p) => acc + p.tapes.length, 0),
    [pages],
  );
  const anyTapeRevealed = useMemo(
    () => pages.some((p) => p.tapes.some((t) => t.isRevealed)),
    [pages],
  );

  const handleToggleAllTapes = async () => {
    const nextRevealed = !anyTapeRevealed;
    await db.transaction('rw', db.pages, async () => {
      for (const p of pages) {
        if (p.tapes.length === 0) continue;
        await db.pages.update(p.id, {
          tapes: p.tapes.map((t) => ({ ...t, isRevealed: nextRevealed })),
        });
      }
    });
  };

  // ページ追加（テンプレート指定）
  const handleAddTemplatePage = async (template: PaperTemplate) => {
    const now = Date.now();
    const newOrder = pages.length;
    const created: NotebookPage = {
      id: makeId('pg'),
      notebookId: notebook.id,
      order: newOrder,
      template,
      strokes: [],
      tapes: [],
      textBoxes: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.pages, db.notebooks], async () => {
      await db.pages.add(created);
      await db.notebooks.update(notebook.id, { updatedAt: now });
    });
    window.setTimeout(() => scrollToPage(newOrder), 80);
  };

  // 画像・PDFページを末尾に一括追加
  const handleAddBackgroundPages = async (dataUrls: string[]) => {
    const now = Date.now();
    const startOrder = pages.length;
    const newPages: NotebookPage[] = dataUrls.map((url, idx) => ({
      id: makeId('pg'),
      notebookId: notebook.id,
      order: startOrder + idx,
      template: 'blank',
      backgroundDataUrl: url,
      strokes: [],
      tapes: [],
      textBoxes: [],
      createdAt: now + idx,
      updatedAt: now + idx,
    }));
    await db.transaction('rw', [db.pages, db.notebooks], async () => {
      await db.pages.bulkAdd(newPages);
      await db.notebooks.update(notebook.id, { updatedAt: now });
    });
    window.setTimeout(() => scrollToPage(startOrder), 100);
  };

  // ページの並び替え
  const handleMovePage = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    const reordered = [...pages];
    [reordered[index], reordered[targetIdx]] = [
      reordered[targetIdx],
      reordered[index],
    ];
    await db.transaction('rw', db.pages, async () => {
      for (let i = 0; i < reordered.length; i++) {
        await db.pages.update(reordered[i].id, { order: i });
      }
    });
    setCurrentPageIndex(targetIdx);
  };

  // ページの削除
  const handleDeletePage = async (pageId: string) => {
    if (pages.length <= 1) return;
    const remaining = pages.filter((p) => p.id !== pageId);
    await db.transaction('rw', [db.pages, db.notebooks], async () => {
      await db.pages.delete(pageId);
      for (let i = 0; i < remaining.length; i++) {
        await db.pages.update(remaining[i].id, { order: i });
      }
      await db.notebooks.update(notebook.id, { updatedAt: Date.now() });
    });
    setCurrentPageIndex((prev) => Math.min(prev, remaining.length - 1));
  };

  const handleSaveTitle = async () => {
    setEditingTitle(false);
    const cleaned = titleDraft.trim() || '無題のノート';
    setTitleDraft(cleaned);
    if (cleaned !== notebook.title) {
      await db.notebooks.update(notebook.id, {
        title: cleaned,
        updatedAt: Date.now(),
      });
    }
  };

  return (
    <div className="h-screen w-full flex flex-col bg-[#e9edf2] text-slate-800 overflow-hidden">
      {/* Goodnotes風 上部スリムツールバー（高さ 52px、残りの画面すべてが紙のキャンバス） */}
      <header className="h-13 shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        {/* 左：戻る・サムネイル一覧・タイトル */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBackToBookshelf}
            title="本棚へ戻る"
            aria-label="本棚へ戻る"
            className="p-2 rounded-full hover:bg-slate-100 text-sky-600 transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setThumbnailsOpen(true)}
            title="ページ一覧（追加・削除・移動）"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <LayoutGrid className="w-4 h-4 text-slate-600" />
            <span className="tabular-nums">
              {Math.min(currentPageIndex + 1, Math.max(1, pages.length))} /{' '}
              {pages.length}
            </span>
          </button>

          {editingTitle ? (
            <input
              type="text"
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void handleSaveTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveTitle();
              }}
              className="hidden md:block text-sm font-semibold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-sky-400 max-w-[200px]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="クリックしてタイトル編集"
              className="hidden md:block text-sm font-semibold text-slate-800 hover:text-sky-600 truncate max-w-[200px] px-1.5 cursor-pointer"
            >
              {notebook.title}
            </button>
          )}
        </div>

        {/* 中央：スリムなアイコン中心ツールバー */}
        <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-100/90 p-1 rounded-full border border-slate-200/80 overflow-x-auto">
          {/* 閲覧・テープめくりモード */}
          <button
            type="button"
            onClick={() => setActiveTool('view')}
            title="閲覧・暗記モード（スクロール＆マスキングテープめくり）"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTool === 'view'
                ? 'bg-sky-500 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span className="hidden lg:inline">暗記・閲覧</span>
          </button>

          {/* ペン */}
          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            title="ボールペン"
            aria-label="ボールペン"
            className={`p-1.5 rounded-full transition-all cursor-pointer shrink-0 ${
              activeTool === 'pen'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <PenTool className="w-4 h-4" />
          </button>

          {/* 蛍光マーカー */}
          <button
            type="button"
            onClick={() => {
              setActiveTool('highlighter');
              if (penColor === INK_COLORS[0]) {
                setPenColor('#eab308');
              }
            }}
            title="蛍光マーカー"
            aria-label="蛍光マーカー"
            className={`p-1.5 rounded-full transition-all cursor-pointer shrink-0 ${
              activeTool === 'highlighter'
                ? 'bg-amber-400 text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <Highlighter className="w-4 h-4" />
          </button>

          {/* マスキングテープ */}
          <button
            type="button"
            onClick={() => setActiveTool('tape')}
            title="マスキングテープ（ドラッグで貼る）"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTool === 'tape'
                ? 'bg-rose-500 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <Minus className="w-4 h-4 stroke-[3.5]" />
            <span className="hidden xl:inline">テープ</span>
          </button>

          {/* テキスト */}
          <button
            type="button"
            onClick={() => setActiveTool('text')}
            title="テキスト入力"
            aria-label="テキスト入力"
            className={`p-1.5 rounded-full transition-all cursor-pointer shrink-0 ${
              activeTool === 'text'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <Type className="w-4 h-4" />
          </button>

          {/* 消しゴム */}
          <button
            type="button"
            onClick={() => setActiveTool('eraser')}
            title="消しゴム"
            aria-label="消しゴム"
            className={`p-1.5 rounded-full transition-all cursor-pointer shrink-0 ${
              activeTool === 'eraser'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <Eraser className="w-4 h-4" />
          </button>

          {/* 色・太さミニパレット（ペン / マーカー / テキスト / テープ選択時） */}
          {(activeTool === 'pen' ||
            activeTool === 'highlighter' ||
            activeTool === 'text') && (
            <div className="hidden sm:flex items-center gap-1 pl-1.5 ml-0.5 border-l border-slate-300/80">
              {INK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPenColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                    penColor === c
                      ? 'ring-2 ring-offset-1 ring-slate-800 scale-110'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                />
              ))}
              {activeTool !== 'text' && (
                <div className="flex items-center gap-0.5 ml-1">
                  {STROKE_WIDTHS.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      onClick={() => setPenWidth(sw.value)}
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                        penWidth === sw.value
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {sw.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTool === 'tape' && (
            <div className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-slate-300/80">
              {(['red', 'blue', 'green', 'yellow'] as TapeColor[]).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  title={TAPE_STYLES[tc].label}
                  onClick={() => setTapeColor(tc)}
                  style={{ backgroundColor: TAPE_STYLES[tc].dot }}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                    tapeColor === tc
                      ? 'ring-2 ring-offset-1 ring-slate-800 scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Undo */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            title="1手戻る"
            aria-label="1手戻る"
            className="p-1.5 rounded-full text-slate-600 hover:bg-white disabled:opacity-30 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* 右：テープ一括開閉・指描画切替・新規ページ追加 */}
        <div className="flex items-center gap-1 shrink-0">
          {(activeTool === 'pen' ||
            activeTool === 'highlighter' ||
            activeTool === 'eraser') && (
            <button
              type="button"
              onClick={() => setPalmRejection((v) => !v)}
              title={
                palmRejection
                  ? 'ペン優先（指はスクロール）'
                  : '指でも描画モード'
              }
              className={`hidden md:inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                palmRejection
                  ? 'bg-white text-slate-600 border-slate-200'
                  : 'bg-sky-50 text-sky-700 border-sky-200'
              }`}
            >
              {palmRejection ? '指スクロール' : '指でも描く'}
            </button>
          )}

          {totalTapesCount > 0 && (
            <button
              type="button"
              onClick={() => void handleToggleAllTapes()}
              title={
                anyTapeRevealed
                  ? 'すべてのテープを隠す'
                  : 'すべてのテープをめくる'
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              {anyTapeRevealed ? (
                <>
                  <EyeOff className="w-4 h-4 text-rose-500" />
                  <span className="hidden sm:inline">すべて隠す</span>
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4 text-sky-600" />
                  <span className="hidden sm:inline">すべて表示</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleAddTemplatePage(notebook.defaultTemplate)}
            title="新しいページを末尾に追加"
            aria-label="ページを追加"
            className="p-2 rounded-full hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* メインキャンバス領域（画面の90%以上を使うA4縦スクロールビュー） */}
      <main
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-2 sm:px-6 py-5 sm:py-8"
      >
        <div className="max-w-[820px] mx-auto space-y-6 pb-16">
          {pages.map((page, idx) => (
            <div
              key={page.id}
              data-page-index={idx}
              ref={(el) => {
                if (el) pageRefs.current.set(idx, el);
                else pageRefs.current.delete(idx);
              }}
            >
              <PageSheetCanvas
                page={page}
                pageNumber={idx + 1}
                activeTool={activeTool}
                penColor={penColor}
                penWidth={penWidth}
                tapeColor={tapeColor}
                palmRejection={palmRejection}
                onUpdatePage={handleUpdatePage}
              />
            </div>
          ))}

          {/* 最下部の直感的な「＋ ページを追加」ボタン */}
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() =>
                void handleAddTemplatePage(notebook.defaultTemplate)
              }
              className="px-5 py-2.5 rounded-full bg-white/80 hover:bg-white text-slate-600 hover:text-sky-600 border border-slate-300/80 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
            >
              ＋ 新しいページを追加
            </button>
          </div>
        </div>
      </main>

      {/* ページ一覧（サムネイル）ドロワー */}
      <PageThumbnailsDrawer
        isOpen={thumbnailsOpen}
        pages={pages}
        currentPageIndex={currentPageIndex}
        onClose={() => setThumbnailsOpen(false)}
        onSelectPage={scrollToPage}
        onAddTemplatePage={handleAddTemplatePage}
        onAddBackgroundPages={handleAddBackgroundPages}
        onMovePage={handleMovePage}
        onDeletePage={handleDeletePage}
      />
    </div>
  );
}

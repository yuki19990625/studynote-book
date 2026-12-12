import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FileImage,
  FilePlus2,
  FileText,
  Grid3X3,
  Hand,
  Highlighter,
  Layers,
  LayoutGrid,
  List,
  ListOrdered,
  Loader2,
  MoreHorizontal,
  PenTool,
  Plus,
  Printer,
  Redo2,
  Rows3,
  Share2,
  Square,
  Stamp,
  Sticker,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  GoogleDriveModal,
  type DriveInsertPosition,
  type DriveModalTab,
} from '../../components/GoogleDriveModal';
import { db, makeId, useDexieLiveQuery } from '../../db/database';
import type {
  ActiveTool,
  MaskingTape,
  Notebook,
  NotebookPage,
  PaperTemplate,
  StampKind,
  TapeColor,
  TapePrintMode,
  TextBoxItem,
} from '../../types';
import { sanitizeDocHtml } from '../../utils/docHtmlHelper';
import {
  convertPdfToPages,
  getPdfPageCount,
  loadImageFileWithAspect,
} from '../../utils/mediaLoader';
import {
  exportNotebookToPdf,
  mergePdfFilesToPdf,
} from '../../utils/pdfExport';
import {
  clampPct,
  isLandscapeSheet,
  PageSheetCanvas,
  TAPE_PALETTE,
  TEXT_COLOR_PRESETS,
} from './PageSheetCanvas';
import {
  PageThumbnailsDrawer,
  type BackgroundPageImportInput,
} from './PageThumbnailsDrawer';

const PEN_COLOR_PRESETS = [
  { value: '#0f172a', label: '黒' },
  { value: '#dc2626', label: '赤' },
  { value: '#2563eb', label: '青' },
  { value: '#059669', label: '緑' },
];

const PEN_WIDTH_PRESETS = [
  { value: 2.2, label: '細', dotSize: 'w-1.5 h-1.5' },
  { value: 4.2, label: '中', dotSize: 'w-2.5 h-2.5' },
  { value: 7.5, label: '太', dotSize: 'w-3.5 h-3.5' },
];

const HIGHLIGHTER_COLOR_PRESETS = [
  { value: '#facc15', label: '黄' },
  { value: '#f472b6', label: 'ピンク' },
  { value: '#38bdf8', label: '水色' },
  { value: '#4ade80', label: 'ライム' },
];

const HIGHLIGHTER_WIDTH_PRESETS = [
  { value: 6, label: '中' },
  { value: 9, label: '太' },
  { value: 13, label: '極太' },
];

const STAMP_COLOR_PRESETS = [
  { value: '#ef4444', label: '赤' },
  { value: '#2563eb', label: '青' },
  { value: '#16a34a', label: '緑' },
  { value: '#0f172a', label: '黒' },
];

const STAMP_SIZE_PRESETS = [
  { value: 4.5, label: '小' },
  { value: 6.8, label: '中' },
  { value: 9.8, label: '大' },
];

type BlockHeadingTag = 'H1' | 'H2' | 'P';

const FINGER_SCROLL_STORAGE_KEY = 'studynote_pencil_only_edit_v2';

interface SelectionPopupState {
  top: number;
  left: number;
}

interface SavedSelectionLineRectPct {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SavedSelectionSnapshot {
  text: string;
  pageId: string;
  isInWordDoc: boolean;
  lineRectsPct: SavedSelectionLineRectPct[];
  range: Range;
  capturedAt: number;
}

interface HistoryEntry {
  pageId: string;
  before: Pick<
    NotebookPage,
    'docHtml' | 'strokes' | 'tapes' | 'textBoxes' | 'stamps' | 'template'
  >;
  after: Pick<
    NotebookPage,
    'docHtml' | 'strokes' | 'tapes' | 'textBoxes' | 'stamps' | 'template'
  >;
}

interface NotebookScreenProps {
  notebook: Notebook;
  onBackToBookshelf: () => void;
}

function rgbToHexOrRaw(color: string): string {
  const m = color.match(/rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/i);
  if (!m) return color.toLowerCase();
  const hex = [Number(m[1]), Number(m[2]), Number(m[3])]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
  return `#${hex}`;
}

export function NotebookScreen({
  notebook,
  onBackToBookshelf,
}: NotebookScreenProps) {
  // 1. ツール状態（初期は誤タッチゼロの「暗記・閲覧モード」）
  const [activeTool, setActiveTool] = useState<ActiveTool>('view');

  // 2. マスキングテープ設定（黄・赤・青の3色）
  const [tapeColor, setTapeColor] = useState<TapeColor>('yellow');

  // 3. ペン設定（4色＋3段階）
  const [penColor, setPenColor] = useState<string>(PEN_COLOR_PRESETS[0].value);
  const [penWidth, setPenWidth] = useState<number>(PEN_WIDTH_PRESETS[1].value);

  // 4. 蛍光ペン設定（半透明4色＋太め3段階）
  const [highlighterColor, setHighlighterColor] = useState<string>(
    HIGHLIGHTER_COLOR_PRESETS[0].value,
  );
  const [highlighterWidth, setHighlighterWidth] = useState<number>(
    HIGHLIGHTER_WIDTH_PRESETS[1].value,
  );

  // 4-B. ○・×スタンプ設定
  const [stampKind, setStampKind] = useState<StampKind>('circle');
  const [stampColor, setStampColor] = useState<string>(
    STAMP_COLOR_PRESETS[0].value,
  );
  const [stampSize, setStampSize] = useState<number>(
    STAMP_SIZE_PRESETS[1].value,
  );

  // 5. テキスト書式＆自由テキスト枠設定
  const [textBoxDefaultColor] = useState<string>(TEXT_COLOR_PRESETS[0].value);
  const [textBoxDefaultSize] = useState<number>(20);
  const [requestedFocusTextBoxId, setRequestedFocusTextBoxId] = useState<
    string | null
  >(null);

  const [focusedPageId, setFocusedPageId] = useState<string | null>(null);
  const [activeBlockTag, setActiveBlockTag] = useState<BlockHeadingTag>('P');
  const [isBoldActive, setIsBoldActive] = useState<boolean>(false);
  const [activeTextColor, setActiveTextColor] = useState<string>(
    TEXT_COLOR_PRESETS[0].value,
  );
  const [isBulletList, setIsBulletList] = useState<boolean>(false);
  const [isNumberList, setIsNumberList] = useState<boolean>(false);

  // 紙面編集のApple Pencil専用モード設定（初期値はtrue：指はスクロール・ズーム・暗記タップ専用）
  const [fingerScrollOnly, setFingerScrollOnly] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(FINGER_SCROLL_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const handleToggleFingerScrollOnly = useCallback((next?: boolean) => {
    setFingerScrollOnly((prev) => {
      const value = typeof next === 'boolean' ? next : !prev;
      try {
        window.localStorage.setItem(FINGER_SCROLL_STORAGE_KEY, String(value));
      } catch {
        // ignore
      }
      return value;
    });
  }, []);

  // ズーム倍率（50% 〜 200%）
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  // UIドロワー・メニュー・印刷モーダル・通知状態
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [addPageMenuOpen, setAddPageMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [activePrintMode, setActivePrintMode] = useState<TapePrintMode | null>(
    null,
  );
  const [selectedPrintOption, setSelectedPrintOption] =
    useState<TapePrintMode>('blank_box');
  const [exportPageScope, setExportPageScope] = useState<
    'all' | 'current' | 'selected'
  >('all');
  const [selectedExportPageIds, setSelectedExportPageIds] = useState<string[]>(
    [],
  );
  const [activePrintPageIds, setActivePrintPageIds] = useState<string[] | null>(
    null,
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportedPdf, setExportedPdf] = useState<{
    blobUrl: string;
    file: File;
    fileName: string;
    pageCount: number;
  } | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const exportedPdfUrlRef = useRef<string | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveModalTab, setDriveModalTab] = useState<DriveModalTab>('import');
  const [driveLocalStats, setDriveLocalStats] = useState({
    notebooksCount: 1,
    pagesCount: 1,
    foldersCount: 0,
  });
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeQueue, setMergeQueue] = useState<
    Array<{ id: string; file: File; pageCount: number | null }>
  >([]);
  const [mergeInsertPosition, setMergeInsertPosition] = useState<
    'after_current' | 'end' | 'start'
  >('after_current');
  const [isMergingPdf, setIsMergingPdf] = useState(false);
  const [mergeProgressText, setMergeProgressText] = useState<string | null>(
    null,
  );
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergedPdf, setMergedPdf] = useState<{
    blobUrl: string;
    file: File;
    fileName: string;
    pageCount: number;
  } | null>(null);
  const mergedPdfUrlRef = useRef<string | null>(null);
  const mergeAddInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInsertTargetIndexRef = useRef<number | undefined>(undefined);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const isIosDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }, []);

  const isIosStandalonePwa = useMemo(() => {
    if (!isIosDevice || typeof window === 'undefined') return false;
    const navStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone,
    );
    const displayStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    return navStandalone || displayStandalone;
  }, [isIosDevice]);

  const clearExportedPdf = useCallback(() => {
    if (exportedPdfUrlRef.current) {
      URL.revokeObjectURL(exportedPdfUrlRef.current);
      exportedPdfUrlRef.current = null;
    }
    setExportedPdf(null);
    setPrintError(null);
  }, []);

  const closePrintDialog = useCallback(() => {
    setPrintDialogOpen(false);
    clearExportedPdf();
  }, [clearExportedPdf]);

  useEffect(() => {
    if (!driveModalOpen) return;
    let active = true;
    Promise.all([db.notebooks.count(), db.pages.count(), db.folders.count()])
      .then(([notebooksCount, pagesCount, foldersCount]) => {
        if (active) {
          setDriveLocalStats({ notebooksCount, pagesCount, foldersCount });
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [driveModalOpen]);

  const clearMergedPdf = useCallback(() => {
    if (mergedPdfUrlRef.current) {
      URL.revokeObjectURL(mergedPdfUrlRef.current);
      mergedPdfUrlRef.current = null;
    }
    setMergedPdf(null);
    setMergeError(null);
  }, []);

  const closeMergeModal = useCallback(() => {
    setMergeModalOpen(false);
    clearMergedPdf();
    setMergeProgressText(null);
  }, [clearMergedPdf]);

  useEffect(() => {
    return () => {
      if (exportedPdfUrlRef.current) {
        URL.revokeObjectURL(exportedPdfUrlRef.current);
        exportedPdfUrlRef.current = null;
      }
      if (mergedPdfUrlRef.current) {
        URL.revokeObjectURL(mergedPdfUrlRef.current);
        mergedPdfUrlRef.current = null;
      }
    };
  }, []);

  // 選択中テキストに対するフローティングポップアップ（「コピー」／「テープで隠す」）
  const [selectionPopup, setSelectionPopup] =
    useState<SelectionPopupState | null>(null);
  const isPointerSelectingRef = useRef<boolean>(false);
  const isImeComposingRef = useRef<boolean>(false);
  const savedSelectionRef = useRef<SavedSelectionSnapshot | null>(null);
  const lastWordRangeRef = useRef<Range | null>(null);

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(notebook.title);

  // Undo / Redo スタック
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const pdfInsertInputRef = useRef<HTMLInputElement | null>(null);
  const imageInsertInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNoticeMessage(msg);
    window.setTimeout(() => {
      setNoticeMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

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

  const currentPage = pages[currentPageIndex] ?? pages[0];

  // スクロールに応じた現在ページ番号の自動追従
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
            const attr = entry.target.getAttribute('data-page-index');
            if (attr !== null) bestIdx = Number(attr);
          }
        }
        if (bestIdx >= 0) setCurrentPageIndex(bestIdx);
      },
      { root, threshold: [0.2, 0.5, 0.8] },
    );

    for (const el of pageRefs.current.values()) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [pages.length, zoomPercent]);

  const scrollToPage = (index: number) => {
    const el = pageRefs.current.get(index);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPageIndex(index);
    }
  };

  // Word風エディタ内のカーソル位置から現在の書式状態を同期（＆直前のRangeを保持）
  const refreshTextFormatState = useCallback(() => {
    if (typeof document === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const anchor = sel.anchorNode;
    const anchorEl =
      anchor?.nodeType === Node.ELEMENT_NODE
        ? (anchor as HTMLElement)
        : anchor?.parentElement;
    if (!anchorEl || !anchorEl.closest('.word-doc-layer')) return;

    lastWordRangeRef.current = sel.getRangeAt(0).cloneRange();

    if (anchorEl.closest('h1')) {
      setActiveBlockTag('H1');
    } else if (anchorEl.closest('h2')) {
      setActiveBlockTag('H2');
    } else {
      setActiveBlockTag('P');
    }

    try {
      setIsBoldActive(document.queryCommandState('bold'));
      setIsBulletList(document.queryCommandState('insertUnorderedList'));
      setIsNumberList(document.queryCommandState('insertOrderedList'));
      const rawColor = document.queryCommandValue('foreColor');
      if (rawColor) {
        const hex = rgbToHexOrRaw(rawColor);
        const matched = TEXT_COLOR_PRESETS.find((c) => c.value === hex);
        if (matched) setActiveTextColor(matched.value);
      }
    } catch {
      // queryCommand未対応環境は無視
    }
  }, []);

  // 「テキスト（T）」ツール選択時に通常ページであればWord余白内へ自然にカーソルを出す
  const handleSelectTextTool = () => {
    setActiveTool('text');
    window.requestAnimationFrame(() => {
      const targetPage =
        pages.find((p) => p.id === focusedPageId) ?? currentPage;
      if (!targetPage || targetPage.backgroundDataUrl) return;
      const editorEl = document.querySelector<HTMLDivElement>(
        `[data-sheet-page-id="${targetPage.id}"] .word-doc-layer`,
      );
      if (!editorEl) return;
      if (document.activeElement !== editorEl) {
        editorEl.focus({ preventScroll: true });
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(editorEl);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      refreshTextFormatState();
    });
  };

  // 書式ボタン押下時に選択範囲を失わないようにする共通ガード（Mouse＋Pointer両対応）
  const keepEditorSelection = (
    e: ReactMouseEvent<HTMLButtonElement> | ReactPointerEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
  };

  const ensureActiveEditorElement = (): HTMLDivElement | null => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const node = sel.anchorNode;
      const el =
        node?.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node?.parentElement;
      const inside = el?.closest<HTMLDivElement>('.word-doc-layer');
      if (inside) return inside;
    }

    // iPadOS Safariでボタンタップ時に一時的に選択が外れた場合は直前のRangeを復元
    const savedRange = lastWordRangeRef.current;
    if (savedRange && savedRange.startContainer.isConnected) {
      const node = savedRange.commonAncestorContainer;
      const el =
        node.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node.parentElement;
      const inside = el?.closest<HTMLDivElement>('.word-doc-layer');
      if (inside && inside.isContentEditable) {
        inside.focus({ preventScroll: true });
        if (sel) {
          try {
            sel.removeAllRanges();
            sel.addRange(savedRange.cloneRange());
          } catch {
            // ignore
          }
        }
        return inside;
      }
    }

    const targetId = focusedPageId || currentPage?.id;
    if (!targetId) return null;
    const fallback = document.querySelector<HTMLDivElement>(
      `[data-sheet-page-id="${targetId}"] .word-doc-layer`,
    );
    if (fallback) {
      fallback.focus({ preventScroll: true });
      const nextSel = window.getSelection();
      if (nextSel && nextSel.rangeCount === 0) {
        const range = document.createRange();
        range.selectNodeContents(fallback);
        range.collapse(false);
        nextSel.addRange(range);
      }
    }
    return fallback;
  };

  // 見出しサイズ（大見出し H1 / 中見出し H2 / 本文 P）適用
  const handleApplyBlockTag = (tag: BlockHeadingTag) => {
    const editor = ensureActiveEditorElement();
    if (!editor) return;

    // 空ページでいきなり見出しボタンを押した場合も1文字目から反映させる
    if ((editor.textContent ?? '').trim() === '' && editor.innerHTML.trim() === '') {
      const lower = tag.toLowerCase();
      editor.innerHTML = `<${lower}><br></${lower}>`;
      const targetNode = editor.firstElementChild ?? editor;
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.setStart(targetNode, 0);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } else {
      try {
        if (document.queryCommandState('insertUnorderedList')) {
          document.execCommand('insertUnorderedList', false);
        }
        if (document.queryCommandState('insertOrderedList')) {
          document.execCommand('insertOrderedList', false);
        }
      } catch {
        // ignore
      }
      document.execCommand('formatBlock', false, tag);
    }

    setActiveBlockTag(tag);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    refreshTextFormatState();
  };

  // 太字（B）切替
  const handleToggleBold = () => {
    const editor = ensureActiveEditorElement();
    if (!editor) return;
    document.execCommand('bold', false);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    refreshTextFormatState();
  };

  // 文字色（黒・赤・青）適用
  const handleApplyTextColor = (color: string) => {
    const editor = ensureActiveEditorElement();
    if (!editor) return;
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // ignore
    }
    document.execCommand('foreColor', false, color);
    setActiveTextColor(color);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    refreshTextFormatState();
  };

  // 箇条書きリスト（・） / 番号付きリスト（1.）切替
  const handleToggleList = (ordered: boolean) => {
    const editor = ensureActiveEditorElement();
    if (!editor) return;
    document.execCommand(
      ordered ? 'insertOrderedList' : 'insertUnorderedList',
      false,
    );
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    refreshTextFormatState();
  };

  // Undo / Redo 履歴付きのページ更新＆自動保存
  const handleCommitPageChange = useCallback(
    (pageId: string, updater: (prev: NotebookPage) => NotebookPage) => {
      void db.transaction('rw', [db.pages, db.notebooks], async () => {
        const current = await db.pages.get(pageId);
        if (!current) return;

        const beforeSnap: HistoryEntry['before'] = {
          docHtml: current.docHtml,
          strokes: structuredClone(current.strokes),
          tapes: structuredClone(current.tapes),
          textBoxes: structuredClone(current.textBoxes),
          stamps: structuredClone(current.stamps ?? []),
          template: current.template,
        };

        const now = Date.now();
        const nextPage: NotebookPage = {
          ...updater(current),
          updatedAt: now,
        };

        const afterSnap: HistoryEntry['after'] = {
          docHtml: nextPage.docHtml,
          strokes: structuredClone(nextPage.strokes),
          tapes: structuredClone(nextPage.tapes),
          textBoxes: structuredClone(nextPage.textBoxes),
          stamps: structuredClone(nextPage.stamps ?? []),
          template: nextPage.template,
        };

        await db.pages.put(nextPage);
        await db.notebooks.update(notebook.id, { updatedAt: now });

        // 暗記モード中の単なるテープめくり(isRevealedのみの変化)はUndo履歴を汚さない
        const isOnlyRevealToggle =
          beforeSnap.docHtml === afterSnap.docHtml &&
          beforeSnap.strokes.length === afterSnap.strokes.length &&
          JSON.stringify(beforeSnap.textBoxes) ===
            JSON.stringify(afterSnap.textBoxes) &&
          JSON.stringify(beforeSnap.stamps) ===
            JSON.stringify(afterSnap.stamps) &&
          beforeSnap.template === afterSnap.template &&
          beforeSnap.tapes.length === afterSnap.tapes.length &&
          beforeSnap.tapes.every(
            (bt, idx) =>
              bt.id === afterSnap.tapes[idx]?.id &&
              bt.x === afterSnap.tapes[idx]?.x &&
              bt.y === afterSnap.tapes[idx]?.y &&
              bt.width === afterSnap.tapes[idx]?.width &&
              bt.height === afterSnap.tapes[idx]?.height &&
              bt.color === afterSnap.tapes[idx]?.color,
          );

        if (!isOnlyRevealToggle) {
          setUndoStack((prev) => [
            ...prev.slice(-49),
            { pageId, before: beforeSnap, after: afterSnap },
          ]);
          setRedoStack([]);
        }
      });
    },
    [notebook.id],
  );

  // 現在ページへ自由配置テキストボックスをワンタップ挿入する
  const handleInsertTextBoxOnCurrentPage = () => {
    const targetPage =
      pages.find((p) => p.id === focusedPageId) ?? currentPage;
    if (!targetPage) return;
    const offsetStep = (targetPage.textBoxes.length % 5) * 6;
    const newTb: TextBoxItem = {
      id: makeId('tb'),
      x: clampPct(18 + (targetPage.textBoxes.length % 3) * 4),
      y: clampPct(24 + offsetStep),
      width: 48,
      text: '',
      fontSize: textBoxDefaultSize,
      color: textBoxDefaultColor,
    };
    handleCommitPageChange(targetPage.id, (prev) => ({
      ...prev,
      textBoxes: [...prev.textBoxes, newTb],
    }));
    setRequestedFocusTextBoxId(newTb.id);
  };

  // 文字選択中のテキストをクリップボードへコピー（iPadタッチタップでの選択解除フォールバック付き）
  const handleCopySelectedText = async () => {
    const sel = window.getSelection();
    const liveText = sel?.toString() ?? '';
    const saved = savedSelectionRef.current;
    const text =
      liveText.trim().length > 0
        ? liveText
        : saved && Date.now() - saved.capturedAt < 15000
          ? saved.text
          : '';
    if (!text.trim()) return;

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus({ preventScroll: true });
        ta.select();
        ta.setSelectionRange(0, text.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        // ignore
      }
    }

    if (!copied) {
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
    }

    savedSelectionRef.current = null;
    setSelectionPopup(null);
    showNotice('コピーしました');
  };

  // Range からシート相対(%)の行単位矩形配列を計算するヘルパー
  const extractLineRectsPct = (
    range: Range,
    sheetEl: HTMLElement,
  ): SavedSelectionLineRectPct[] => {
    const sheetRect = sheetEl.getBoundingClientRect();
    if (sheetRect.width <= 0 || sheetRect.height <= 0) return [];

    const rawRects = Array.from(range.getClientRects()).filter(
      (r) => r.width >= 2 && r.height >= 2,
    );
    if (rawRects.length === 0) return [];

    interface LineRect {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }
    const mergedLines: LineRect[] = [];
    for (const r of rawRects) {
      const midY = (r.top + r.bottom) / 2;
      const sameLine = mergedLines.find(
        (m) => midY >= m.top - 2 && midY <= m.bottom + 2,
      );
      if (sameLine) {
        sameLine.left = Math.min(sameLine.left, r.left);
        sameLine.top = Math.min(sameLine.top, r.top);
        sameLine.right = Math.max(sameLine.right, r.right);
        sameLine.bottom = Math.max(sameLine.bottom, r.bottom);
      } else {
        mergedLines.push({
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
        });
      }
    }

    return mergedLines.map((line) => ({
      x: ((line.left - sheetRect.left) / sheetRect.width) * 100,
      y: ((line.top - sheetRect.top) / sheetRect.height) * 100,
      width: ((line.right - line.left) / sheetRect.width) * 100,
      height: ((line.bottom - line.top) / sheetRect.height) * 100,
    }));
  };

  // 選択中の文字の上にワンタップで「マスキングテープ（穴埋め）」を自動配置する（PDF・Word本文・自由テキスト枠 共通）
  const handleMaskSelectedText = (overrideColor?: TapeColor) => {
    const sel = window.getSelection();
    let targetPageId: string | null = null;
    let lineRectsPct: SavedSelectionLineRectPct[] = [];
    let isInWordDoc = false;
    let targetSheetEl: HTMLElement | null = null;

    if (
      sel &&
      !sel.isCollapsed &&
      sel.rangeCount > 0 &&
      sel.toString().trim().length > 0
    ) {
      const range = sel.getRangeAt(0);
      const containerNode = range.commonAncestorContainer;
      const containerEl =
        containerNode.nodeType === Node.ELEMENT_NODE
          ? (containerNode as HTMLElement)
          : containerNode.parentElement;
      const sheetEl = containerEl?.closest<HTMLElement>('[data-sheet-page-id]');
      const pageId = sheetEl?.getAttribute('data-sheet-page-id') ?? null;
      if (sheetEl && pageId) {
        targetSheetEl = sheetEl;
        targetPageId = pageId;
        isInWordDoc = Boolean(containerEl?.closest('.word-doc-layer'));
        lineRectsPct = extractLineRectsPct(range, sheetEl);
      }
    } else {
      const saved = savedSelectionRef.current;
      if (
        saved &&
        Date.now() - saved.capturedAt < 15000 &&
        saved.lineRectsPct.length > 0
      ) {
        targetPageId = saved.pageId;
        lineRectsPct = saved.lineRectsPct;
        isInWordDoc = saved.isInWordDoc;
        targetSheetEl = document.querySelector<HTMLElement>(
          `[data-sheet-page-id="${saved.pageId}"]`,
        );
      }
    }

    if (!targetPageId) {
      showNotice(
        '隠したい文字をドラッグで選択してから「テープで隠す」を押してください',
      );
      return;
    }

    if (lineRectsPct.length === 0) {
      showNotice('選択範囲の座標を取得できませんでした');
      return;
    }

    const appliedColor = overrideColor ?? tapeColor;
    if (overrideColor) {
      setTapeColor(overrideColor);
    }

    const padX = 0.45;
    const padY = 0.16;
    const createdTapes: MaskingTape[] = lineRectsPct.map((line) => {
      const x = clampPct(line.x - padX);
      const y = clampPct(line.y - padY);
      return {
        id: makeId('tape'),
        x,
        y,
        width: clampPct(Math.min(100 - x, Math.max(2.5, line.width + padX * 2))),
        height: clampPct(
          Math.min(100 - y, Math.max(2.2, line.height + padY * 2)),
        ),
        color: appliedColor,
        isRevealed: false,
      };
    });

    // Word本文内の選択だった場合のみ docHtml も同時にフラッシュする
    const editorEl =
      isInWordDoc && targetSheetEl
        ? targetSheetEl.querySelector<HTMLDivElement>('.word-doc-layer')
        : null;
    const latestHtml = editorEl
      ? sanitizeDocHtml(editorEl.innerHTML)
      : undefined;

    handleCommitPageChange(targetPageId, (prev) => ({
      ...prev,
      docHtml: latestHtml !== undefined ? latestHtml : prev.docHtml,
      tapes: [...prev.tapes, ...createdTapes],
    }));

    if (sel && !sel.isCollapsed) {
      try {
        sel.collapseToEnd();
      } catch {
        // ignore
      }
    }
    savedSelectionRef.current = null;
    setSelectionPopup(null);
    showNotice('選択した文字にマスキングテープを貼りました');
  };

  // 文字選択範囲の直上／直下へフローティングポップアップ座標を算出・追従（visualViewport・iPad仮想キーボード対応）
  const updateSelectionPopup = useCallback(() => {
    if (
      activePrintMode !== null ||
      isPointerSelectingRef.current ||
      isImeComposingRef.current
    ) {
      return;
    }

    const sel = window.getSelection();
    if (
      !sel ||
      sel.isCollapsed ||
      sel.rangeCount === 0 ||
      sel.toString().trim().length === 0
    ) {
      if (
        savedSelectionRef.current &&
        Date.now() - savedSelectionRef.current.capturedAt > 450
      ) {
        savedSelectionRef.current = null;
      }
      setSelectionPopup(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const el =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as HTMLElement)
        : node.parentElement;
    const sheetEl = el?.closest<HTMLElement>('[data-sheet-page-id]');
    const pageId = sheetEl?.getAttribute('data-sheet-page-id');
    if (!el || !sheetEl || !pageId) {
      setSelectionPopup(null);
      return;
    }

    const inSelectableLayer = Boolean(
      el.closest('.pdf-text-layer') ||
        el.closest('.word-doc-layer') ||
        el.closest('.floating-textbox-content'),
    );
    if (!inSelectableLayer) {
      setSelectionPopup(null);
      return;
    }

    const isInWordDoc = Boolean(el.closest('.word-doc-layer'));
    if (isInWordDoc) {
      lastWordRangeRef.current = range.cloneRange();
    }

    const lineRectsPct = extractLineRectsPct(range, sheetEl);
    if (lineRectsPct.length > 0) {
      savedSelectionRef.current = {
        text: sel.toString(),
        pageId,
        isInWordDoc,
        lineRectsPct,
        range: range.cloneRange(),
        capturedAt: Date.now(),
      };
    }

    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 || r.height > 0,
    );
    const fallbackRect = range.getBoundingClientRect();
    const targetRects =
      rects.length > 0
        ? rects
        : fallbackRect.width > 0 || fallbackRect.height > 0
          ? [fallbackRect]
          : [];
    if (targetRects.length === 0) {
      setSelectionPopup(null);
      return;
    }

    let minLeft = Infinity;
    let minTop = Infinity;
    let maxRight = -Infinity;
    let maxBottom = -Infinity;
    for (const r of targetRects) {
      minLeft = Math.min(minLeft, r.left);
      minTop = Math.min(minTop, r.top);
      maxRight = Math.max(maxRight, r.right);
      maxBottom = Math.max(maxBottom, r.bottom);
    }

    const vv = window.visualViewport;
    const vvLeft = vv?.offsetLeft ?? 0;
    const vvTop = vv?.offsetTop ?? 0;
    const vvWidth = vv?.width ?? window.innerWidth;
    const vvHeight = vv?.height ?? window.innerHeight;
    const vvBottom = vvTop + vvHeight;

    if (maxBottom < vvTop + 48 || minTop > vvBottom) {
      setSelectionPopup(null);
      return;
    }

    const centerX = (minLeft + maxRight) / 2;
    const halfMargin = Math.min(150, vvWidth / 2 - 12);
    const clampedLeft = Math.max(
      vvLeft + halfMargin,
      Math.min(vvLeft + vvWidth - halfMargin, centerX),
    );

    const isCoarsePointer =
      window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const minBarTop = vvTop + 68;
    const maxBarTop = vvBottom - 56;

    // タッチ端末ではSafari標準の黒色コールアウトが選択範囲の上に出るため、下側を優先配置する
    const top = isCoarsePointer
      ? maxBottom + 14 <= maxBarTop
        ? maxBottom + 14
        : Math.max(minBarTop, minTop - 52)
      : minTop >= vvTop + 112
        ? minTop - 46
        : Math.min(maxBarTop, maxBottom + 8);

    setSelectionPopup({ top, left: clampedLeft });
  }, [activePrintMode]);

  useEffect(() => {
    setSelectionPopup(null);
  }, [activeTool]);

  useEffect(() => {
    let timer: number | null = null;
    const scheduleUpdate = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const node = sel.anchorNode;
        const el =
          node?.nodeType === Node.ELEMENT_NODE
            ? (node as HTMLElement)
            : node?.parentElement;
        if (el?.closest('.word-doc-layer')) {
          lastWordRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
      }
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        updateSelectionPopup();
      }, 55);
    };

    const onSelectionDone = () => {
      isPointerSelectingRef.current = false;
      window.setTimeout(updateSelectionPopup, 25);
    };

    const onCompStart = () => {
      isImeComposingRef.current = true;
      setSelectionPopup(null);
    };

    const onCompEnd = () => {
      isImeComposingRef.current = false;
      scheduleUpdate();
    };

    document.addEventListener('selectionchange', scheduleUpdate);
    document.addEventListener('pointerup', onSelectionDone);
    document.addEventListener('pointercancel', onSelectionDone);
    document.addEventListener('touchend', onSelectionDone);
    document.addEventListener('touchcancel', onSelectionDone);
    document.addEventListener('compositionstart', onCompStart);
    document.addEventListener('compositionend', onCompEnd);
    window.visualViewport?.addEventListener('resize', scheduleUpdate);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('selectionchange', scheduleUpdate);
      document.removeEventListener('pointerup', onSelectionDone);
      document.removeEventListener('pointercancel', onSelectionDone);
      document.removeEventListener('touchend', onSelectionDone);
      document.removeEventListener('touchcancel', onSelectionDone);
      document.removeEventListener('compositionstart', onCompStart);
      document.removeEventListener('compositionend', onCompEnd);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
    };
  }, [updateSelectionPopup]);

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);

    await db.pages.update(last.pageId, {
      ...last.before,
      updatedAt: Date.now(),
    });
  }, [undoStack]);

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, entry]);

    await db.pages.update(entry.pageId, {
      ...entry.after,
      updatedAt: Date.now(),
    });
  }, [redoStack]);

  // キーボードショートカット (Ctrl/Cmd+Z, Ctrl/Cmd+Y / Ctrl+Shift+Z, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddPageMenuOpen(false);
        setMoreMenuOpen(false);
        closePrintDialog();
        closeMergeModal();
        setDriveModalOpen(false);
        setSelectionPopup(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        e.preventDefault();
        void handleUndo();
      } else if (
        ((e.ctrlKey || e.metaKey) &&
          e.shiftKey &&
          e.key.toLowerCase() === 'z') ||
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        void handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // テープ一括「すべて隠す／すべて表示」
  const totalTapesCount = useMemo(
    () => pages.reduce((acc, p) => acc + p.tapes.length, 0),
    [pages],
  );
  const allTapesRevealed = useMemo(
    () =>
      totalTapesCount > 0 &&
      pages.every((p) => p.tapes.every((t) => !!t.isRevealed)),
    [pages, totalTapesCount],
  );

  const handleToggleAllTapes = async () => {
    const nextRevealed = !allTapesRevealed;
    await db.transaction('rw', db.pages, async () => {
      for (const p of pages) {
        if (p.tapes.length === 0) continue;
        await db.pages.update(p.id, {
          tapes: p.tapes.map((t) => ({ ...t, isRevealed: nextRevealed })),
        });
      }
    });
  };

  // ページ操作（追加・移動・削除・テンプレート変更）
  const handleAddTemplatePage = async (template: PaperTemplate) => {
    const now = Date.now();
    const newOrder = pages.length;
    const created: NotebookPage = {
      id: makeId('pg'),
      notebookId: notebook.id,
      order: newOrder,
      template,
      docHtml: '',
      strokes: [],
      tapes: [],
      textBoxes: [],
      stamps: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.pages, db.notebooks], async () => {
      await db.pages.add(created);
      await db.notebooks.update(notebook.id, { updatedAt: now });
    });
    window.setTimeout(() => scrollToPage(newOrder), 80);
  };

  const handleAddBackgroundPages = async (
    items: BackgroundPageImportInput[],
    insertAtIndex?: number,
  ) => {
    if (items.length === 0) return;
    const now = Date.now();
    const safeInsertIndex =
      typeof insertAtIndex === 'number'
        ? Math.max(0, Math.min(pages.length, insertAtIndex))
        : pages.length;

    const newPages: NotebookPage[] = items.map((item, idx) => ({
      id: makeId('pg'),
      notebookId: notebook.id,
      order: safeInsertIndex + idx,
      template: 'blank',
      backgroundDataUrl: item.dataUrl,
      backgroundAspectRatio: item.aspectRatio,
      pdfTextItems: item.textItems,
      docHtml: '',
      strokes: [],
      tapes: [],
      textBoxes: [],
      stamps: [],
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    await db.transaction('rw', [db.pages, db.notebooks], async () => {
      if (safeInsertIndex < pages.length) {
        for (let i = safeInsertIndex; i < pages.length; i++) {
          await db.pages.update(pages[i].id, {
            order: i + newPages.length,
          });
        }
      }
      await db.pages.bulkAdd(newPages);
      await db.notebooks.update(notebook.id, { updatedAt: now });
    });
    setCurrentPageIndex(safeInsertIndex);
    window.setTimeout(() => scrollToPage(safeInsertIndex), 100);
  };

  // ＋ボタンからの PDF / 画像ダイレクト挿入・追加
  const handleImportPdfFiles = async (
    files: FileList | File[] | null,
    insertAtIndex?: number,
  ) => {
    if (!files || files.length === 0) return;
    const fileList = Array.from(files);
    setBusyMessage('PDFページを読み込んでいます…');
    try {
      const allExtracted: BackgroundPageImportInput[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const f = fileList[i];
        const extracted = await convertPdfToPages(f, (curr, total) => {
          setBusyMessage(
            fileList.length > 1
              ? `PDF変換中 (${i + 1}/${fileList.length}件目: ${curr} / ${total} ページ)…`
              : `PDF変換中 (${curr} / ${total} ページ)…`,
          );
        });
        allExtracted.push(...extracted);
      }
      if (allExtracted.length > 0) {
        await handleAddBackgroundPages(allExtracted, insertAtIndex);
        const insertedLabel =
          typeof insertAtIndex === 'number' && insertAtIndex < pages.length
            ? `${insertAtIndex + 1}ページ目にPDFから ${allExtracted.length} ページを挿入しました`
            : `PDFから ${allExtracted.length} ページを追加しました`;
        showNotice(insertedLabel);
      }
    } catch (err) {
      console.error(err);
      showNotice('PDFの読み込みに失敗しました');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportImagesAppend = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyMessage('画像をページへ追加しています…');
    try {
      const items: BackgroundPageImportInput[] = [];
      for (const f of Array.from(files)) {
        if (f.type.startsWith('image/')) {
          const loaded = await loadImageFileWithAspect(f);
          items.push({
            dataUrl: loaded.dataUrl,
            aspectRatio: loaded.aspectRatio,
          });
        }
      }
      if (items.length > 0) {
        await handleAddBackgroundPages(items);
        showNotice(`画像 ${items.length} ページを追加しました`);
      }
    } catch (err) {
      console.error(err);
      showNotice('画像の読み込みに失敗しました');
    } finally {
      setBusyMessage(null);
    }
  };

  // Googleドライブから取得したPDF・画像を現在ノートの指定位置へ挿入
  const handleImportFilesFromDrive = async (
    files: File[],
    insertPosition: DriveInsertPosition,
  ) => {
    if (files.length === 0) return;
    setBusyMessage('Google ドライブの資料をページへ変換しています…');
    try {
      const allExtracted: BackgroundPageImportInput[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const isPdf =
          f.type === 'application/pdf' ||
          f.name.toLowerCase().endsWith('.pdf');
        if (isPdf) {
          const extracted = await convertPdfToPages(f, (curr, total) => {
            setBusyMessage(
              `変換中 (${i + 1}/${files.length}件目: ${curr} / ${total} ページ)…`,
            );
          });
          allExtracted.push(...extracted);
        } else if (f.type.startsWith('image/')) {
          setBusyMessage(`画像を取り込み中 (${i + 1}/${files.length}件目)…`);
          const loaded = await loadImageFileWithAspect(f);
          allExtracted.push({
            dataUrl: loaded.dataUrl,
            aspectRatio: loaded.aspectRatio,
          });
        }
      }

      if (allExtracted.length > 0) {
        const insertIdx =
          insertPosition === 'start'
            ? 0
            : insertPosition === 'after_current'
              ? Math.min(currentPageIndex + 1, pages.length)
              : pages.length;
        await handleAddBackgroundPages(allExtracted, insertIdx);
        showNotice(
          `Google ドライブから ${allExtracted.length} ページを挿入しました`,
        );
      }
    } catch (err) {
      console.error(err);
      showNotice('Google ドライブ資料の読み込みに失敗しました');
    } finally {
      setBusyMessage(null);
    }
  };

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

  const handleChangeCurrentPageTemplate = async (nextTpl: PaperTemplate) => {
    if (!currentPage) return;
    handleCommitPageChange(currentPage.id, (prev) => ({
      ...prev,
      template: nextTpl,
    }));
    await db.notebooks.update(notebook.id, { defaultTemplate: nextTpl });
    setMoreMenuOpen(false);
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

  // ズーム操作（ボタン・Ctrl+ホイール）
  const stepZoom = (delta: number) => {
    setZoomPercent((prev) => Math.max(50, Math.min(200, prev + delta)));
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 10 : -10);
    }
  };

  const canSharePdfFile = (file: File): boolean => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function'
    ) {
      return false;
    }
    try {
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  };

  const triggerPdfDownload = (blobUrl: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShareReadyPdf = async (file: File, fileName: string) => {
    try {
      await navigator.share({
        files: [file],
        title: fileName,
      });
      showNotice('PDFを共有しました');
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'AbortError') return;
      if (errName === 'NotAllowedError') {
        setPrintError(
          '自動共有が制限されました。下の「共有 ／ プリント」ボタンをもう一度タップしてください。',
        );
        return;
      }
      setPrintError(
        '共有シートを開けませんでした。「PDFをダウンロード」または「別タブで開く」をご利用ください。',
      );
    }
  };

  const targetExportPages = useMemo(() => {
    if (exportPageScope === 'current') {
      return currentPage ? [currentPage] : [];
    }
    if (exportPageScope === 'selected') {
      return pages.filter((p) => selectedExportPageIds.includes(p.id));
    }
    return pages;
  }, [exportPageScope, currentPage, pages, selectedExportPageIds]);

  const handleExportSelectedPages = useCallback(
    (pageIds: string[]) => {
      setThumbnailsOpen(false);
      setExportPageScope('selected');
      setSelectedExportPageIds(pageIds);
      clearExportedPdf();
      setPrintDialogOpen(true);
    },
    [clearExportedPdf],
  );

  // オフライン完結・マルチページPDFの生成と保存／共有
  const handleExportPdf = async () => {
    if (isExportingPdf || targetExportPages.length === 0) return;
    setIsExportingPdf(true);
    clearExportedPdf();
    try {
      const result = await exportNotebookToPdf({
        notebookTitle: notebook.title,
        pages: targetExportPages,
        printMode: selectedPrintOption,
        isPartialSelection: exportPageScope !== 'all',
      });
      const blobUrl = URL.createObjectURL(result.blob);
      exportedPdfUrlRef.current = blobUrl;
      const ready = {
        blobUrl,
        file: result.file,
        fileName: result.fileName,
        pageCount: result.pageCount,
      };
      setExportedPdf(ready);

      if (canSharePdfFile(result.file)) {
        await handleShareReadyPdf(result.file, result.fileName);
      } else {
        triggerPdfDownload(blobUrl, result.fileName);
        showNotice(`${result.pageCount}ページのPDFを保存しました`);
      }
    } catch (err) {
      console.error('[PDF Export Error]', err);
      setPrintError(
        err instanceof Error ? err.message : 'PDFの作成に失敗しました',
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  // ブラウザ直接印刷の実行（クリックイベント内で同期的に window.print() を呼び出し、afterprint で元に戻す）
  const handleExecutePrint = () => {
    if (targetExportPages.length === 0) return;
    const targetIds =
      exportPageScope === 'all' ? null : targetExportPages.map((p) => p.id);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.removeEventListener('afterprint', cleanup);
      setActivePrintMode(null);
      setActivePrintPageIds(null);
    };

    flushSync(() => {
      closePrintDialog();
      setActivePrintPageIds(targetIds);
      setActivePrintMode(selectedPrintOption);
    });

    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  // --- 複数PDFの結合・挿入 ---
  const handleAddFilesToMergeQueue = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    clearMergedPdf();
    const added = Array.from(files).map((file) => ({
      id: makeId('mpdf'),
      file,
      pageCount: null as number | null,
    }));
    setMergeQueue((prev) => [...prev, ...added]);

    for (const item of added) {
      try {
        const count = await getPdfPageCount(item.file);
        setMergeQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, pageCount: count } : q)),
        );
      } catch {
        // ページ数取得失敗時は null のまま
      }
    }
  };

  const handleMoveMergeItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= mergeQueue.length) return;
    clearMergedPdf();
    setMergeQueue((prev) => {
      const copy = [...prev];
      [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
      return copy;
    });
  };

  const handleRemoveMergeItem = (id: string) => {
    clearMergedPdf();
    setMergeQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleInsertMergedIntoNotebook = async () => {
    if (isMergingPdf || mergeQueue.length === 0) return;
    setIsMergingPdf(true);
    clearMergedPdf();
    setMergeProgressText('PDFを読み込んで結合しています…');
    try {
      const allExtracted: BackgroundPageImportInput[] = [];
      for (let i = 0; i < mergeQueue.length; i++) {
        const f = mergeQueue[i].file;
        const extracted = await convertPdfToPages(f, (curr, total) => {
          setMergeProgressText(
            `結合・変換中 (${i + 1}/${mergeQueue.length}件目: ${curr} / ${total} ページ)…`,
          );
        });
        allExtracted.push(...extracted);
      }
      if (allExtracted.length > 0) {
        const insertIdx =
          mergeInsertPosition === 'start'
            ? 0
            : mergeInsertPosition === 'after_current'
              ? Math.min(currentPageIndex + 1, pages.length)
              : pages.length;
        await handleAddBackgroundPages(allExtracted, insertIdx);
        closeMergeModal();
        showNotice(
          `${mergeQueue.length}件のPDF（計${allExtracted.length}ページ）をノートに挿入しました`,
        );
      }
    } catch (err) {
      console.error('[PDF Merge Insert Error]', err);
      setMergeError(
        err instanceof Error ? err.message : 'PDFの結合・挿入に失敗しました',
      );
    } finally {
      setIsMergingPdf(false);
      setMergeProgressText(null);
    }
  };

  const handleCreateMergedPdf = async () => {
    if (isMergingPdf || mergeQueue.length === 0) return;
    setIsMergingPdf(true);
    clearMergedPdf();
    setMergeProgressText('結合PDFを作成しています…');
    try {
      const result = await mergePdfFilesToPdf({
        files: mergeQueue.map((q) => q.file),
        outputTitle: notebook.title,
        onProgress: (fileIndex, totalFiles, pageNum, totalPages) => {
          setMergeProgressText(
            `PDF結合中 (${fileIndex}/${totalFiles}件目: ${pageNum} / ${totalPages} ページ)…`,
          );
        },
      });
      const blobUrl = URL.createObjectURL(result.blob);
      mergedPdfUrlRef.current = blobUrl;
      setMergedPdf({
        blobUrl,
        file: result.file,
        fileName: result.fileName,
        pageCount: result.pageCount,
      });

      if (canSharePdfFile(result.file)) {
        await handleShareReadyPdf(result.file, result.fileName);
      } else {
        triggerPdfDownload(blobUrl, result.fileName);
        showNotice(`結合PDF（${result.pageCount}ページ）を保存しました`);
      }
    } catch (err) {
      console.error('[PDF Merge Export Error]', err);
      setMergeError(
        err instanceof Error ? err.message : '結合PDFの作成に失敗しました',
      );
    } finally {
      setIsMergingPdf(false);
      setMergeProgressText(null);
    }
  };

  const hasAnyLandscapePage = useMemo(
    () => pages.some((p) => isLandscapeSheet(p)),
    [pages],
  );
  const portraitWidthPx = Math.round(800 * (zoomPercent / 100));
  const landscapeWidthPx = Math.round(1040 * (zoomPercent / 100));
  const stackWidthPx = hasAnyLandscapePage ? landscapeWidthPx : portraitWidthPx;

  return (
    <div className="notebook-screen-root h-screen supports-[height:100dvh]:h-[100dvh] w-full flex flex-col bg-[#e9edf2] text-slate-800 overflow-hidden">
      {/* Goodnotes風 上部ツールバー（1段目メインバー ＋ 編集ツール選択時にオーバーレイ表示するスリムな2段目書式バー） */}
      <header className="relative shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200/90 z-30 no-print">
        {/* 1段目：左端（戻る・一覧・タイトル） / 中央（6ツール切替） / 右端（Undo/Redo・一括切替・ズーム・＋・…） */}
        <div className="min-h-[52px] px-2.5 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
          {/* 左端 */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToBookshelf}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full hover:bg-slate-100 text-sky-600 text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">本棚へ</span>
            </button>

            <button
              type="button"
              onClick={() => setThumbnailsOpen(true)}
              title="ページ一覧（サムネイル）"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <LayoutGrid className="w-4 h-4 text-slate-600" />
              <span className="tabular-nums">
                {Math.min(currentPageIndex + 1, Math.max(1, pages.length))}/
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
                className="text-xs sm:text-sm font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-sky-400 max-w-[160px] sm:max-w-[220px]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingTitle(true)}
                title="タップしてノートタイトルを変更"
                className="text-xs sm:text-sm font-bold text-slate-800 hover:text-sky-600 truncate max-w-[110px] lg:max-w-[200px] px-1.5 py-1 rounded-lg hover:bg-slate-100/70 cursor-pointer"
              >
                {notebook.title}
              </button>
            )}
          </div>

          {/* 中央：6つのメインツール切替（選択中がはっきり分かるデザイン） */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-full border border-slate-200/90">
            {/* 1. 暗記・閲覧モード */}
            <button
              type="button"
              onClick={() => setActiveTool('view')}
              title="暗記・閲覧モード（編集ロック：スクロールとテープ開閉のみ反応）"
              aria-label="暗記・閲覧モード"
              className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'view'
                  ? 'bg-sky-500 text-white shadow-xs ring-2 ring-sky-500/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Hand className="w-4 h-4" />
              <span className="hidden lg:inline">暗記</span>
            </button>

            {/* 2. マスキングテープ（最重要） */}
            <button
              type="button"
              onClick={() => setActiveTool('tape')}
              title="マスキングテープ（ドラッグで隠したい箇所に貼る）"
              aria-label="マスキングテープ"
              className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'tape'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Sticker className="w-4 h-4" />
              <span
                style={{ backgroundColor: TAPE_PALETTE[tapeColor].swatch }}
                className="w-2.5 h-2.5 rounded-full border border-black/15"
              />
              <span className="hidden lg:inline">テープ</span>
            </button>

            {/* 3. ペン */}
            <button
              type="button"
              onClick={() => setActiveTool('pen')}
              title="ペン"
              aria-label="ペン"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'pen'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <PenTool className="w-4 h-4" />
              <span
                style={{ backgroundColor: penColor }}
                className="w-2 h-2 rounded-full border border-white/40"
              />
            </button>

            {/* 4. 蛍光ペン */}
            <button
              type="button"
              onClick={() => setActiveTool('highlighter')}
              title="蛍光ペン（半透明マーカー）"
              aria-label="蛍光ペン"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'highlighter'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Highlighter className="w-4 h-4" />
              <span
                style={{ backgroundColor: highlighterColor }}
                className="w-2 h-2 rounded-full"
              />
            </button>

            {/* 5. 消しゴム */}
            <button
              type="button"
              onClick={() => setActiveTool('eraser')}
              title="消しゴム（なぞったストロークを消去）"
              aria-label="消しゴム"
              className={`px-2.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'eraser'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Eraser className="w-4 h-4" />
            </button>

            {/* 6. テキスト (T) */}
            <button
              type="button"
              onClick={handleSelectTextTool}
              title="テキスト（Wordのようにページ全体へ直接文字入力）"
              aria-label="テキスト"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'text'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Type className="w-4 h-4" />
              <span className="hidden lg:inline">テキスト</span>
            </button>

            {/* 7. ○・×スタンプ */}
            <button
              type="button"
              onClick={() => setActiveTool('stamp')}
              title="○・×スタンプ（ページをタップして押す・ドラッグで移動）"
              aria-label="スタンプ"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTool === 'stamp'
                  ? 'bg-slate-900 text-white shadow-xs ring-2 ring-slate-900/20'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Stamp className="w-4 h-4" />
              <span
                style={{ color: stampColor }}
                className="text-[11px] font-black leading-none bg-white/90 rounded-full w-4 h-4 inline-flex items-center justify-center border border-black/10"
              >
                {stampKind === 'circle' ? '○' : '×'}
              </span>
              <span className="hidden lg:inline">スタンプ</span>
            </button>
          </div>

          {/* 右端：Undo/Redo、テープ一括切替、ズーム、ページ追加(＋)、その他(…) */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={() => void handleUndo()}
              title="元に戻す (Undo)"
              aria-label="元に戻す"
              className="p-2 rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={() => void handleRedo()}
              title="やり直す (Redo)"
              aria-label="やり直す"
              className="p-2 rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            {/* テープ一括切替ボタン（目アイコン） */}
            <button
              type="button"
              disabled={totalTapesCount === 0}
              onClick={() => void handleToggleAllTapes()}
              title={
                allTapesRevealed
                  ? 'テープをすべて隠す'
                  : 'テープをすべて表示（めくる）'
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer disabled:opacity-35 ${
                allTapesRevealed
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              {allTapesRevealed ? (
                <>
                  <EyeOff className="w-4 h-4 text-amber-600" />
                  <span className="hidden xl:inline">すべて隠す</span>
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4 text-sky-600" />
                  <span className="hidden xl:inline">すべて表示</span>
                </>
              )}
            </button>

            {/* ズームコントロール（iPad・PCともにワンタップで拡大縮小） */}
            <div className="hidden sm:inline-flex items-center rounded-full bg-slate-100 px-1 py-0.5 text-xs">
              <button
                type="button"
                onClick={() => stepZoom(-15)}
                title="縮小"
                aria-label="縮小"
                className="p-1 rounded-full hover:bg-white text-slate-600 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPercent(100)}
                title="100%に戻す"
                className="px-1.5 font-mono text-[11px] font-semibold text-slate-700 cursor-pointer tabular-nums"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => stepZoom(15)}
                title="拡大"
                aria-label="拡大"
                className="p-1 rounded-full hover:bg-white text-slate-600 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* ページ／PDF／画像追加 (＋) 統合メニュー */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setAddPageMenuOpen((v) => !v);
                }}
                title="ページ・PDF・画像を追加"
                aria-label="ページ・PDF・画像を追加"
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  addPageMenuOpen
                    ? 'bg-sky-50 text-sky-600'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Plus className="w-4 h-4" />
              </button>

              {addPageMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 py-1.5 z-50 text-xs">
                  <div className="px-4 py-1 text-[11px] font-bold text-slate-400">
                    ページを追加
                  </div>
                  {(
                    [
                      { id: 'blank', label: '白紙ページを追加', icon: Square },
                      { id: 'ruled', label: '罫線ページを追加', icon: Rows3 },
                      { id: 'grid', label: '方眼ページを追加', icon: Grid3X3 },
                    ] as const
                  ).map((tpl) => {
                    const Icon = tpl.icon;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setAddPageMenuOpen(false);
                          void handleAddTemplatePage(tpl.id);
                        }}
                        className="w-full px-4 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                      >
                        <Icon className="w-3.5 h-3.5 text-slate-500" />
                        <span>{tpl.label}</span>
                      </button>
                    );
                  })}

                  <div className="my-1.5 border-t border-slate-100" />

                  <button
                    type="button"
                    onClick={() => {
                      setAddPageMenuOpen(false);
                      pdfInsertTargetIndexRef.current = Math.min(
                        currentPageIndex + 1,
                        pages.length,
                      );
                      pdfInsertInputRef.current?.click();
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-800 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <FilePlus2 className="w-4 h-4 text-rose-500" />
                    <span>現在ページの後ろにPDFを挿入…</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddPageMenuOpen(false);
                      pdfInsertTargetIndexRef.current = undefined;
                      pdfInsertInputRef.current?.click();
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-800 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-indigo-500" />
                    <span>末尾にPDFを追加…</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddPageMenuOpen(false);
                      clearMergedPdf();
                      setMergeModalOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-800 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-amber-500" />
                    <span>複数PDFを結合・挿入…</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddPageMenuOpen(false);
                      imageInsertInputRef.current?.click();
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-800 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <FileImage className="w-4 h-4 text-emerald-500" />
                    <span>画像を読み込んで追加…</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddPageMenuOpen(false);
                      setDriveModalTab('import');
                      setDriveModalOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-sky-700 hover:bg-sky-50/70 font-semibold cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-sky-600" />
                    <span>Google ドライブから挿入…</span>
                  </button>
                </div>
              )}

              <input
                ref={pdfInsertInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  const targetIdx = pdfInsertTargetIndexRef.current;
                  pdfInsertTargetIndexRef.current = undefined;
                  void handleImportPdfFiles(e.target.files, targetIdx);
                  e.target.value = '';
                }}
              />
              <input
                ref={imageInsertInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleImportImagesAppend(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {/* その他メニュー (…) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAddPageMenuOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
                title="その他メニュー（印刷／操作設定／用紙変更）"
                aria-label="その他メニュー"
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  moreMenuOpen
                    ? 'bg-slate-100 text-slate-900'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 z-50 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setPrintDialogOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-800 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-sky-600" />
                    <span>印刷 ／ PDF保存…</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setDriveModalTab('backup');
                      setDriveModalOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-sky-700 hover:bg-sky-50/70 font-semibold cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-sky-600" />
                    <span>Google ドライブ同期・バックアップ…</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100" />

                  <div className="px-4 py-1 text-[11px] font-bold text-slate-400">
                    操作設定
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={fingerScrollOnly}
                    onClick={() => handleToggleFingerScrollOnly()}
                    className="w-full px-4 py-2 text-left flex items-center justify-between gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="font-medium">
                      紙面編集はApple Pencilのみ（指はスクロール）
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        fingerScrollOnly
                          ? 'bg-sky-500 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {fingerScrollOnly ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100" />

                  <div className="px-4 py-1 text-[11px] font-bold text-slate-400">
                    このページの用紙テンプレート
                  </div>
                  {(
                    [
                      { id: 'blank', label: '白紙', icon: Square },
                      { id: 'ruled', label: '罫線', icon: Rows3 },
                      { id: 'grid', label: '方眼', icon: Grid3X3 },
                    ] as const
                  ).map((tpl) => {
                    const Icon = tpl.icon;
                    const active = currentPage?.template === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          void handleChangeCurrentPageTemplate(tpl.id)
                        }
                        className="w-full px-4 py-2 text-left flex items-center justify-between text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5 font-medium">
                          <Icon className="w-3.5 h-3.5 text-slate-500" />
                          <span>{tpl.label}</span>
                        </span>
                        {active && <Check className="w-4 h-4 text-sky-600" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2段目：編集ツール選択時のみ下部にオーバーレイ表示する書式バー／パレット（モード切替時に用紙が1pxも上下移動しない） */}
        {activeTool !== 'view' && (
          <div className="absolute inset-x-0 top-full z-30 min-h-[40px] px-3 sm:px-4 py-1 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-2xs flex items-center justify-start overflow-x-auto no-scrollbar text-xs">
            <div className="mx-auto flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* スリムな統合テキスト書式バー（ページ直接入力 ＆ テキスト枠挿入を切替なしで併用） */}
              {activeTool === 'text' && (
                <>
                  {/* 文字サイズ（大見出し／中見出し／本文） */}
                  <div className="inline-flex items-center bg-white rounded-full p-0.5 border border-slate-200 shrink-0">
                    {(
                      [
                        { tag: 'H1', label: '大見出し' },
                        { tag: 'H2', label: '中見出し' },
                        { tag: 'P', label: '本文' },
                      ] as const
                    ).map((item) => {
                      const active = activeBlockTag === item.tag;
                      return (
                        <button
                          key={item.tag}
                          type="button"
                          onMouseDown={keepEditorSelection}
                          onPointerDown={keepEditorSelection}
                          onClick={() => handleApplyBlockTag(item.tag)}
                          className={`px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  {/* 太字 (B) */}
                  <button
                    type="button"
                    title="太字 (B)"
                    aria-label="太字"
                    onMouseDown={keepEditorSelection}
                    onPointerDown={keepEditorSelection}
                    onClick={handleToggleBold}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-extrabold border transition-colors cursor-pointer shrink-0 ${
                      isBoldActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                    <span>B</span>
                  </button>

                  {/* 文字色（黒・赤・青） */}
                  <div className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200 shrink-0">
                    {TEXT_COLOR_PRESETS.map((c) => {
                      const selected = activeTextColor === c.value;
                      return (
                        <button
                          key={c.value}
                          type="button"
                          title={`文字色: ${c.label}`}
                          aria-label={`文字色: ${c.label}`}
                          onMouseDown={keepEditorSelection}
                          onPointerDown={keepEditorSelection}
                          onClick={() => handleApplyTextColor(c.value)}
                          style={{ backgroundColor: c.value }}
                          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                            selected
                              ? 'ring-2 ring-offset-1 ring-sky-500 scale-110'
                              : 'opacity-75 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  {/* 箇条書きリスト（・） ＆ 番号付きリスト（1.） */}
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="箇条書きリスト（・）"
                      aria-label="箇条書きリスト"
                      onMouseDown={keepEditorSelection}
                      onPointerDown={keepEditorSelection}
                      onClick={() => handleToggleList(false)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border transition-colors cursor-pointer ${
                        isBulletList
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">・箇条書き</span>
                    </button>

                    <button
                      type="button"
                      title="番号付きリスト（1.）"
                      aria-label="番号付きリスト"
                      onMouseDown={keepEditorSelection}
                      onPointerDown={keepEditorSelection}
                      onClick={() => handleToggleList(true)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border transition-colors cursor-pointer ${
                        isNumberList
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">1. 番号</span>
                    </button>
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  {/* 自由配置テキスト枠を追加 */}
                  <button
                    type="button"
                    title="好きな位置へ移動・サイズ調整できるテキスト枠を追加します"
                    onClick={handleInsertTextBoxOnCurrentPage}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>テキスト枠</span>
                  </button>

                  {/* 選択中の文字をワンタップでマスキングテープ（穴埋め）にするボタン */}
                  <button
                    type="button"
                    title="選択中の文字の上にマスキングテープ（穴埋め）を貼ります"
                    onMouseDown={keepEditorSelection}
                    onPointerDown={keepEditorSelection}
                    onClick={() => handleMaskSelectedText()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <Sticker className="w-3.5 h-3.5 text-amber-700" />
                    <span>テープで隠す</span>
                  </button>
                </>
              )}

              {/* マスキングテープ 3色パレット（黄・赤・青） */}
              {activeTool === 'tape' && (
                <>
                  <span className="text-slate-500 font-semibold shrink-0">
                    テープ色:
                  </span>
                  {(['yellow', 'red', 'blue'] as TapeColor[]).map((tc) => {
                    const p = TAPE_PALETTE[tc];
                    const selected = tapeColor === tc;
                    return (
                      <button
                        key={tc}
                        type="button"
                        onClick={() => setTapeColor(tc)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border transition-all cursor-pointer shrink-0 ${
                          selected
                            ? 'bg-white border-slate-900 text-slate-900 shadow-2xs ring-1 ring-slate-900'
                            : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: p.swatch }}
                          className="w-3.5 h-3.5 rounded-xs border border-black/15"
                        />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {/* ペン 色4色 ＋ 太さ3段階 */}
              {activeTool === 'pen' && (
                <>
                  <div className="flex items-center gap-2 shrink-0">
                    {PEN_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={`ペン色: ${c.label}`}
                        aria-label={`ペン色: ${c.label}`}
                        onClick={() => setPenColor(c.value)}
                        style={{ backgroundColor: c.value }}
                        className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                          penColor === c.value
                            ? 'ring-2 ring-offset-2 ring-sky-500 scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  <div className="flex items-center gap-1 shrink-0">
                    {PEN_WIDTH_PRESETS.map((w) => (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() => setPenWidth(w.value)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold cursor-pointer ${
                          penWidth === w.value
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`rounded-full ${w.dotSize} ${
                            penWidth === w.value ? 'bg-white' : 'bg-slate-700'
                          }`}
                        />
                        <span>{w.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* 蛍光ペン 半透明4色 ＋ 太さ3段階 */}
              {activeTool === 'highlighter' && (
                <>
                  <div className="flex items-center gap-2 shrink-0">
                    {HIGHLIGHTER_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={`蛍光ペン: ${c.label}`}
                        aria-label={`蛍光ペン: ${c.label}`}
                        onClick={() => setHighlighterColor(c.value)}
                        style={{ backgroundColor: c.value }}
                        className={`w-5 h-5 rounded-full border border-black/10 cursor-pointer transition-transform ${
                          highlighterColor === c.value
                            ? 'ring-2 ring-offset-2 ring-slate-800 scale-110'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  <div className="flex items-center gap-1 shrink-0">
                    {HIGHLIGHTER_WIDTH_PRESETS.map((w) => (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() => setHighlighterWidth(w.value)}
                        className={`px-2.5 py-1 rounded-full font-bold cursor-pointer ${
                          highlighterWidth === w.value
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* 消しゴムサブバー */}
              {activeTool === 'eraser' && (
                <>
                  <span className="text-slate-500 shrink-0">
                    なぞったペン・蛍光ペンのストロークを消去します
                  </span>
                  {currentPage && currentPage.strokes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCommitPageChange(currentPage.id, (prev) => ({
                          ...prev,
                          strokes: [],
                        }))
                      }
                      className="px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-semibold cursor-pointer shrink-0"
                    >
                      このページのインクを全消去
                    </button>
                  )}
                </>
              )}

              {/* ○・×スタンプサブバー */}
              {activeTool === 'stamp' && (
                <>
                  <div className="inline-flex items-center bg-white rounded-full p-0.5 border border-slate-200 shrink-0">
                    <button
                      type="button"
                      aria-label="○スタンプ"
                      onClick={() => setStampKind('circle')}
                      className={`px-3 py-1 rounded-full font-black text-sm leading-none transition-colors cursor-pointer ${
                        stampKind === 'circle'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      ○
                    </button>
                    <button
                      type="button"
                      aria-label="×スタンプ"
                      onClick={() => setStampKind('cross')}
                      className={`px-3 py-1 rounded-full font-black text-sm leading-none transition-colors cursor-pointer ${
                        stampKind === 'cross'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      ×
                    </button>
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  <div className="flex items-center gap-2 shrink-0">
                    {STAMP_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={`スタンプ色: ${c.label}`}
                        aria-label={`スタンプ色: ${c.label}`}
                        onClick={() => setStampColor(c.value)}
                        style={{ backgroundColor: c.value }}
                        className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                          stampColor === c.value
                            ? 'ring-2 ring-offset-2 ring-sky-500 scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>

                  <span className="w-px h-4 bg-slate-300 shrink-0" />

                  <div className="flex items-center gap-1 shrink-0">
                    {STAMP_SIZE_PRESETS.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setStampSize(s.value)}
                        className={`px-2.5 py-1 rounded-full font-bold cursor-pointer ${
                          stampSize === s.value
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {currentPage && (currentPage.stamps?.length ?? 0) > 0 && (
                    <>
                      <span className="w-px h-4 bg-slate-300 shrink-0" />
                      <button
                        type="button"
                        onClick={() =>
                          handleCommitPageChange(currentPage.id, (prev) => ({
                            ...prev,
                            stamps: [],
                          }))
                        }
                        className="px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-semibold cursor-pointer shrink-0"
                      >
                        このページのスタンプを全消去
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* PDF / 画像取り込み進捗バー */}
      {busyMessage && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 text-xs text-sky-800 font-semibold flex items-center justify-center gap-2 shrink-0 no-print">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
          <span>{busyMessage}</span>
        </div>
      )}

      {/* 文字選択時のフローティングアクションバー（コピー ｜ 黄・赤・青 テープで隠す） */}
      {selectionPopup && (
        <div
          role="toolbar"
          aria-label="選択文字の操作"
          style={{
            top: `${selectionPopup.top}px`,
            left: `${selectionPopup.left}px`,
          }}
          className="fixed -translate-x-1/2 z-50 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/95 text-white shadow-xl border border-white/10 text-xs whitespace-nowrap no-print"
        >
          <button
            type="button"
            onMouseDown={keepEditorSelection}
            onPointerDown={keepEditorSelection}
            onClick={() => void handleCopySelectedText()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-white/15 font-bold cursor-pointer transition-colors"
          >
            <Copy className="w-3.5 h-3.5 text-sky-400" />
            <span>コピー</span>
          </button>

          <span className="w-px h-4 bg-white/20" />

          <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 font-semibold pl-0.5">
            <Sticker className="w-3.5 h-3.5 text-amber-400" />
            <span>テープ:</span>
          </span>

          {(['yellow', 'red', 'blue'] as TapeColor[]).map((tc) => (
            <button
              key={tc}
              type="button"
              title={`${TAPE_PALETTE[tc].label}色のテープで隠す`}
              aria-label={`${TAPE_PALETTE[tc].label}色のテープで隠す`}
              onMouseDown={keepEditorSelection}
              onPointerDown={keepEditorSelection}
              onClick={() => handleMaskSelectedText(tc)}
              style={{ backgroundColor: TAPE_PALETTE[tc].swatch }}
              className="w-6 h-6 rounded-full border border-white/50 hover:scale-110 transition-transform cursor-pointer"
            />
          ))}
        </div>
      )}

      {/* 操作ガイド・トースト通知 */}
      {noticeMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg no-print">
          {noticeMessage}
        </div>
      )}

      {/* ドロップダウンメニューの外側クリック閉じ用バックドロップ */}
      {(moreMenuOpen || addPageMenuOpen) && (
        <div
          className="fixed inset-0 z-20 no-print"
          onClick={() => {
            setMoreMenuOpen(false);
            setAddPageMenuOpen(false);
          }}
        />
      )}

      {/* メイン紙キャンバス領域（ズーム倍率に応じて実幅をダイレクト更新・transformによる位置ズレゼロ） */}
      <main
        ref={scrollContainerRef}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') {
            isPointerSelectingRef.current = true;
          }
        }}
        onScroll={() => setSelectionPopup(null)}
        onWheel={handleWheel}
        className="notebook-scroll-area flex-1 overflow-auto px-2 sm:px-6 pt-12 pb-7"
      >
        <div
          style={{
            width: zoomPercent > 100 ? `${stackWidthPx}px` : '100%',
            maxWidth: zoomPercent <= 100 ? `${stackWidthPx}px` : 'none',
          }}
          className="notebook-pages-stack mx-auto flex flex-col gap-6 pb-16"
        >
          {pages.map((page, idx) => {
            const isLandscape = isLandscapeSheet(page);
            return (
              <div
                key={page.id}
                data-page-index={idx}
                data-orientation={isLandscape ? 'landscape' : 'portrait'}
                ref={(el) => {
                  if (el) pageRefs.current.set(idx, el);
                  else pageRefs.current.delete(idx);
                }}
                style={
                  !isLandscape && hasAnyLandscapePage
                    ? { width: '100%', maxWidth: `${portraitWidthPx}px` }
                    : undefined
                }
                className={`notebook-page-print-item w-full mx-auto ${
                  activePrintPageIds && !activePrintPageIds.includes(page.id)
                    ? 'print-exclude-page'
                    : ''
                }`}
              >
                <PageSheetCanvas
                  page={page}
                  pageNumber={idx + 1}
                  activeTool={activeTool}
                  penColor={penColor}
                  penWidth={penWidth}
                  highlighterColor={highlighterColor}
                  highlighterWidth={highlighterWidth}
                  tapeColor={tapeColor}
                  stampKind={stampKind}
                  stampColor={stampColor}
                  stampSize={stampSize}
                  textBoxDefaultColor={textBoxDefaultColor}
                  textBoxDefaultSize={textBoxDefaultSize}
                  requestedFocusTextBoxId={requestedFocusTextBoxId}
                  onClearRequestedFocusTextBox={() =>
                    setRequestedFocusTextBoxId(null)
                  }
                  fingerScrollOnly={fingerScrollOnly}
                  printMode={activePrintMode}
                  onFocusPage={setFocusedPageId}
                  onSelectionChangeInEditor={refreshTextFormatState}
                  onCommitPageChange={handleCommitPageChange}
                />
              </div>
            );
          })}

          {/* 最下部の直感的なページ追加ボタン */}
          <div className="flex justify-center pt-1 no-print">
            <button
              type="button"
              onClick={() =>
                void handleAddTemplatePage(notebook.defaultTemplate)
              }
              className="px-5 py-2.5 rounded-full bg-white/85 hover:bg-white text-slate-600 hover:text-sky-600 border border-slate-300/80 text-xs font-bold shadow-2xs transition-all cursor-pointer"
            >
              ＋ ページを追加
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
        onOpenMergePdfModal={() => {
          clearMergedPdf();
          setMergeModalOpen(true);
        }}
        onOpenDriveImport={() => {
          setDriveModalTab('import');
          setDriveModalOpen(true);
        }}
        onExportSelectedPages={handleExportSelectedPages}
      />

      {/* 印刷／PDF保存オプションモーダル */}
      {printDialogOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[85dvh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                印刷 ／ PDF保存オプション
              </h2>
              <button
                type="button"
                onClick={closePrintDialog}
                aria-label="閉じる"
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIosStandalonePwa && (
              <div className="rounded-2xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-[11px] leading-relaxed text-sky-900">
                ホーム画面アプリではSafari標準の直接印刷が制限されるため、PDFを作成して共有メニューから「プリント」または「“ファイル”に保存」を行ってください。
              </div>
            )}

            {/* 出力対象ページ */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                出力対象ページ（{targetExportPages.length} / {pages.length} ページ）
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: `全ページ (${pages.length})` },
                    { id: 'current', label: `現在 (P.${currentPageIndex + 1})` },
                    { id: 'selected', label: 'ページを選択' },
                  ] as const
                ).map((scope) => {
                  const active = exportPageScope === scope.id;
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => {
                        setExportPageScope(scope.id);
                        if (
                          scope.id === 'selected' &&
                          selectedExportPageIds.length === 0 &&
                          currentPage
                        ) {
                          setSelectedExportPageIds([currentPage.id]);
                        }
                        clearExportedPdf();
                      }}
                      className={`px-2.5 py-2 rounded-xl border font-bold text-center transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      {scope.label}
                    </button>
                  );
                })}
              </div>

              {exportPageScope === 'selected' && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-600">
                      出力するページ番号をタップ
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExportPageIds(pages.map((p) => p.id));
                          clearExportedPdf();
                        }}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        全選択
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExportPageIds([]);
                          clearExportedPdf();
                        }}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        解除
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {pages.map((p, idx) => {
                      const picked = selectedExportPageIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedExportPageIds((prev) =>
                              prev.includes(p.id)
                                ? prev.filter((id) => id !== p.id)
                                : [...prev, p.id],
                            );
                            clearExportedPdf();
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            picked
                              ? 'bg-sky-500 border-sky-500 text-white'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300'
                          }`}
                        >
                          P.{idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              {(
                [
                  {
                    id: 'blank_box',
                    title: '問題用紙として印刷（テープを白抜き空欄にする）',
                    desc: 'マスキングテープの位置を白抜きの枠線ボックスにして答えを隠します。',
                  },
                  {
                    id: 'revealed',
                    title: '解答シートとして印刷（テープを外して全文表示）',
                    desc: 'マスキングテープを非表示にし、下の文字や図をすべて印刷します。',
                  },
                  {
                    id: 'as_is',
                    title: '現在の見た目のまま印刷',
                    desc: 'いま画面に表示されているテープ状態のまま出力します。',
                  },
                ] as const
              ).map((opt) => {
                const selected = selectedPrintOption === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedPrintOption(opt.id);
                      clearExportedPdf();
                    }}
                    className={`w-full text-left rounded-2xl border-2 p-3.5 space-y-1 cursor-pointer transition-all ${
                      selected
                        ? 'border-sky-500 bg-sky-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-slate-900">{opt.title}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            {printError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                {printError}
              </div>
            )}

            {exportedPdf && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">
                      PDFが完成しました（{exportedPdf.pageCount}ページ）
                    </div>
                    <div className="text-[11px] text-emerald-700 truncate">
                      {exportedPdf.fileName}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canSharePdfFile(exportedPdf.file) && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleShareReadyPdf(
                          exportedPdf.file,
                          exportedPdf.fileName,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      共有 ／ プリント
                    </button>
                  )}
                  <a
                    href={exportedPdf.blobUrl}
                    download={exportedPdf.fileName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100/70 text-emerald-800 border border-emerald-300 text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDFをダウンロード
                  </a>
                  <a
                    href={exportedPdf.blobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100/70 text-emerald-800 border border-emerald-300 text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    別タブで開く
                  </a>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closePrintDialog}
                className="px-3.5 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                閉じる
              </button>
              {!isIosStandalonePwa && (
                <button
                  type="button"
                  disabled={targetExportPages.length === 0}
                  onClick={handleExecutePrint}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  ブラウザで印刷
                </button>
              )}
              <button
                type="button"
                disabled={isExportingPdf || targetExportPages.length === 0}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
              >
                {isExportingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    PDFを作成中…
                  </>
                ) : isIosDevice ? (
                  <>
                    <Share2 className="w-4 h-4" />
                    PDFを作成・共有／印刷
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    PDFを作成・保存
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 複数PDFの結合・挿入モーダル */}
      {mergeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[88dvh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-500" />
                <h2 className="text-base font-bold text-slate-900">
                  複数PDFを結合・ノートへ挿入
                </h2>
              </div>
              <button
                type="button"
                onClick={closeMergeModal}
                aria-label="閉じる"
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                複数のPDFを追加して順番を並べ替え、1つのPDF保存またはこのノートへの挿入が行えます。
              </p>
              <button
                type="button"
                disabled={isMergingPdf}
                onClick={() => mergeAddInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                PDFを追加
              </button>
              <input
                ref={mergeAddInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleAddFilesToMergeQueue(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {mergeQueue.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-8 px-4 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-xs font-semibold text-slate-500">
                  結合したいPDFファイルを追加してください（複数選択可）
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {mergeQueue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center text-[11px] shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">
                          {item.file.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.pageCount !== null
                            ? `${item.pageCount} ページ`
                            : 'ページ数確認中…'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || isMergingPdf}
                        onClick={() => handleMoveMergeItem(idx, -1)}
                        title="上へ移動"
                        className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === mergeQueue.length - 1 || isMergingPdf}
                        onClick={() => handleMoveMergeItem(idx, 1)}
                        title="下へ移動"
                        className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isMergingPdf}
                        onClick={() => handleRemoveMergeItem(item.id)}
                        title="リストから削除"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {mergeQueue.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-700">
                  ノートへ挿入する場合の位置
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  {(
                    [
                      {
                        id: 'after_current',
                        label: `P.${currentPageIndex + 1}の後ろ`,
                      },
                      { id: 'end', label: '末尾に追加' },
                      { id: 'start', label: '先頭に挿入' },
                    ] as const
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => setMergeInsertPosition(pos.id)}
                      className={`px-2.5 py-2 rounded-xl border font-bold cursor-pointer ${
                        mergeInsertPosition === pos.id
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mergeProgressText && (
              <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-800 font-medium flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                <span>{mergeProgressText}</span>
              </div>
            )}

            {mergeError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                {mergeError}
              </div>
            )}

            {mergedPdf && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">
                      結合PDFが完成しました（{mergedPdf.pageCount}ページ）
                    </div>
                    <div className="text-[11px] text-emerald-700 truncate">
                      {mergedPdf.fileName}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canSharePdfFile(mergedPdf.file) && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleShareReadyPdf(
                          mergedPdf.file,
                          mergedPdf.fileName,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      共有 ／ プリント
                    </button>
                  )}
                  <a
                    href={mergedPdf.blobUrl}
                    download={mergedPdf.fileName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100/70 text-emerald-800 border border-emerald-300 text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDFをダウンロード
                  </a>
                  <a
                    href={mergedPdf.blobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100/70 text-emerald-800 border border-emerald-300 text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    別タブで開く
                  </a>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeMergeModal}
                className="px-3.5 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                閉じる
              </button>
              <button
                type="button"
                disabled={isMergingPdf || mergeQueue.length === 0}
                onClick={() => void handleInsertMergedIntoNotebook()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 text-xs font-bold cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                このノートに結合して挿入
              </button>
              <button
                type="button"
                disabled={isMergingPdf || mergeQueue.length === 0}
                onClick={() => void handleCreateMergedPdf()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isMergingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    処理中…
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    結合して1つのPDFに保存
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Googleドライブ連携モーダル */}
      <GoogleDriveModal
        isOpen={driveModalOpen}
        initialTab={driveModalTab}
        importMode="insert_pages"
        currentPageNumber={currentPageIndex + 1}
        localStats={driveLocalStats}
        onClose={() => setDriveModalOpen(false)}
        onImportFiles={handleImportFilesFromDrive}
        onDataRestored={({ notebooksCount, mode }) => {
          showNotice(
            mode === 'replace'
              ? `Google ドライブから完全復元しました（${notebooksCount}冊）`
              : `Google ドライブから統合復元しました（${notebooksCount}冊）`,
          );
        }}
      />
    </div>
  );
}

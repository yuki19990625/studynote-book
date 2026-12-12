import {
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  Download,
  FileImage,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  Grid3X3,
  Loader2,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  Rows3,
  Search,
  Settings,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createNotebookWithPages,
  db,
  deleteFolderCascade,
  deleteNotebookCascade,
  exportSimpleBackupJson,
  importSimpleBackupJson,
  makeId,
} from '../../db/database';
import type {
  Folder,
  Notebook,
  NotebookPage,
  PaperTemplate,
} from '../../types';
import { htmlToPlainText } from '../../utils/docHtmlHelper';
import {
  convertPdfToPages,
  loadImageFileWithAspect,
} from '../../utils/mediaLoader';
import {
  GoogleDriveModal,
  type DriveModalTab,
} from '../../components/GoogleDriveModal';
import {
  getStoredDriveSession,
  type DriveSession,
} from '../../utils/googleDrive';
import {
  getPaperBackgroundStyle,
  isLandscapeSheet,
} from '../notebook/PageSheetCanvas';

export const COVER_COLORS = [
  '#3b82f6', // ブルー
  '#6366f1', // インディゴ
  '#10b981', // エメラルド
  '#f59e0b', // アンバー
  '#ef4444', // コーラルレッド
  '#8b5cf6', // パープル
  '#ec4899', // ピンク
  '#475569', // スレートグレー
];

const FOLDER_COLORS = [
  '#60a5fa',
  '#818cf8',
  '#34d399',
  '#fbbf24',
  '#f87171',
  '#94a3b8',
];

interface BookshelfScreenProps {
  folders: Folder[];
  notebooks: Notebook[];
  pages: NotebookPage[];
  currentFolderId: string | null;
  onChangeFolder: (folderId: string | null) => void;
  onOpenNotebook: (notebookId: string) => void;
}

export function BookshelfScreen({
  folders,
  notebooks,
  pages,
  currentFolderId,
  onChangeFolder,
  onOpenNotebook,
}: BookshelfScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);

  // 新規ノート作成モーダル
  const [createNoteModalOpen, setCreateNoteModalOpen] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteCover, setNewNoteCover] = useState(COVER_COLORS[0]);
  const [newNoteTemplate, setNewNoteTemplate] =
    useState<PaperTemplate>('ruled');

  // 新規フォルダ作成モーダル
  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);

  // 名前変更モーダル
  const [renameTarget, setRenameTarget] = useState<
    | { kind: 'folder'; item: Folder }
    | { kind: 'notebook'; item: Notebook }
    | null
  >(null);
  const [renameValue, setRenameValue] = useState('');

  // 移動先フォルダ選択モーダル
  const [moveTarget, setMoveTarget] = useState<
    | { kind: 'folder'; item: Folder }
    | { kind: 'notebook'; item: Notebook }
    | null
  >(null);

  // 削除確認モーダル
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'folder'; item: Folder }
    | { kind: 'notebook'; item: Notebook }
    | null
  >(null);

  // 処理中・通知ステータス
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Googleドライブ連携モーダル
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveModalTab, setDriveModalTab] = useState<DriveModalTab>('import');
  const [driveSignedIn, setDriveSignedIn] = useState<boolean>(() =>
    Boolean(getStoredDriveSession()),
  );

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsMenuOpen(false);
        setNewMenuOpen(false);
        setOpenCardMenuId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 各ノートのページ一覧マップ（1ページ目プレビュー＆総ページ数用）
  const pagesByNotebook = useMemo(() => {
    const map = new Map<string, NotebookPage[]>();
    for (const p of pages) {
      const arr = map.get(p.notebookId);
      if (arr) arr.push(p);
      else map.set(p.notebookId, [p]);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order);
    }
    return map;
  }, [pages]);

  // パンくず計算
  const breadcrumbs = useMemo(() => {
    const folderMap = new Map(folders.map((f) => [f.id, f]));
    const trail: Folder[] = [];
    let curr = currentFolderId ? folderMap.get(currentFolderId) : undefined;
    const guard = new Set<string>();
    while (curr && !guard.has(curr.id)) {
      guard.add(curr.id);
      trail.unshift(curr);
      curr = curr.parentId ? folderMap.get(curr.parentId) : undefined;
    }
    return trail;
  }, [folders, currentFolderId]);

  // 表示するフォルダとノート（検索時は全体横断、通常時は現在フォルダ直下）
  const trimmedSearch = searchQuery.trim().toLowerCase();

  const visibleFolders = useMemo(() => {
    if (trimmedSearch) {
      return folders.filter((f) =>
        f.name.toLowerCase().includes(trimmedSearch),
      );
    }
    return folders
      .filter((f) => f.parentId === currentFolderId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [folders, currentFolderId, trimmedSearch]);

  const visibleNotebooks = useMemo(() => {
    if (trimmedSearch) {
      return notebooks.filter((n) => {
        if (n.title.toLowerCase().includes(trimmedSearch)) return true;
        const nbPages = pagesByNotebook.get(n.id) ?? [];
        return nbPages.some((p) => {
          const docText = htmlToPlainText(p.docHtml).toLowerCase();
          if (docText.includes(trimmedSearch)) return true;
          if (
            p.pdfTextItems?.some((item) =>
              item.str.toLowerCase().includes(trimmedSearch),
            )
          ) {
            return true;
          }
          return p.textBoxes.some((tb) =>
            tb.text.toLowerCase().includes(trimmedSearch),
          );
        });
      });
    }
    return notebooks
      .filter((n) => n.folderId === currentFolderId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notebooks, currentFolderId, trimmedSearch, pagesByNotebook]);

  // サブフォルダを自分自身や自分の子孫へ移動させないための候補一覧
  const getMovableFolders = (movingFolderId?: string) => {
    if (!movingFolderId) return folders;
    const descendants = new Set<string>([movingFolderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        if (f.parentId && descendants.has(f.parentId) && !descendants.has(f.id)) {
          descendants.add(f.id);
          changed = true;
        }
      }
    }
    return folders.filter((f) => !descendants.has(f.id));
  };

  // 1. 新規ノート作成
  const handleCreateNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    const nb = await createNotebookWithPages({
      title: newNoteTitle.trim() || '新しいノート',
      folderId: currentFolderId,
      coverColor: newNoteCover,
      defaultTemplate: newNoteTemplate,
    });
    setCreateNoteModalOpen(false);
    setNewNoteTitle('');
    onOpenNotebook(nb.id);
  };

  // 2. PDFから新規ノート作成
  const handleCreateNotebookFromPdf = async (file: File | undefined) => {
    if (!file) return;
    setBusyMessage('PDFを読み込んでノートを作成しています…');
    try {
      const pdfPages = await convertPdfToPages(file, (curr, total) => {
        setBusyMessage(`PDF変換中 (${curr} / ${total} ページ)…`);
      });
      const baseTitle = file.name.replace(/\.pdf$/i, '') || 'PDFノート';
      const nb = await createNotebookWithPages({
        title: baseTitle,
        folderId: currentFolderId,
        coverColor: '#ef4444',
        defaultTemplate: 'blank',
        initialPages: pdfPages.map((p) => ({
          template: 'blank',
          backgroundDataUrl: p.dataUrl,
          backgroundAspectRatio: p.aspectRatio,
          pdfTextItems: p.textItems,
        })),
      });
      onOpenNotebook(nb.id);
    } catch (err) {
      console.error(err);
      showToast('PDFの読み込みに失敗しました。');
    } finally {
      setBusyMessage(null);
    }
  };

  // 3. 画像から新規ノート作成
  const handleCreateNotebookFromImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (files.length === 0) return;

    setBusyMessage('画像を読み込んでノートを作成しています…');
    try {
      const loadedImages: Array<{ dataUrl: string; aspectRatio: number }> = [];
      for (const f of files) {
        loadedImages.push(await loadImageFileWithAspect(f));
      }
      const firstTitle =
        files[0].name.replace(/\.[^.]+$/, '') || '画像ノート';
      const nb = await createNotebookWithPages({
        title: firstTitle,
        folderId: currentFolderId,
        coverColor: '#10b981',
        defaultTemplate: 'blank',
        initialPages: loadedImages.map((img) => ({
          template: 'blank',
          backgroundDataUrl: img.dataUrl,
          backgroundAspectRatio: img.aspectRatio,
        })),
      });
      onOpenNotebook(nb.id);
    } catch (err) {
      console.error(err);
      showToast('画像の読み込みに失敗しました。');
    } finally {
      setBusyMessage(null);
    }
  };

  // Googleドライブから取得したPDF・画像を新規ノートとして作成
  const handleImportFilesFromDrive = async (files: File[]) => {
    if (files.length === 0) return;
    setBusyMessage('Google ドライブの資料をノートへ変換しています…');
    try {
      const initialPages: Array<{
        template: PaperTemplate;
        backgroundDataUrl?: string;
        backgroundAspectRatio?: number;
        pdfTextItems?: Awaited<ReturnType<typeof convertPdfToPages>>[number]['textItems'];
      }> = [];

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const isPdf =
          f.type === 'application/pdf' ||
          f.name.toLowerCase().endsWith('.pdf');
        if (isPdf) {
          const pdfPages = await convertPdfToPages(f, (curr, total) => {
            setBusyMessage(
              `変換中 (${i + 1}/${files.length}件目: ${curr} / ${total} ページ)…`,
            );
          });
          for (const p of pdfPages) {
            initialPages.push({
              template: 'blank',
              backgroundDataUrl: p.dataUrl,
              backgroundAspectRatio: p.aspectRatio,
              pdfTextItems: p.textItems,
            });
          }
        } else if (f.type.startsWith('image/')) {
          setBusyMessage(`画像を取り込み中 (${i + 1}/${files.length}件目)…`);
          const img = await loadImageFileWithAspect(f);
          initialPages.push({
            template: 'blank',
            backgroundDataUrl: img.dataUrl,
            backgroundAspectRatio: img.aspectRatio,
          });
        }
      }

      if (initialPages.length === 0) {
        showToast('取り込み可能なページが見つかりませんでした。');
        return;
      }

      const firstTitle =
        files[0].name.replace(/\.[^.]+$/, '') || 'Googleドライブ資料';
      const nb = await createNotebookWithPages({
        title: firstTitle,
        folderId: currentFolderId,
        coverColor: '#3b82f6',
        defaultTemplate: 'blank',
        initialPages,
      });
      onOpenNotebook(nb.id);
    } catch (err) {
      console.error(err);
      showToast('Google ドライブ資料の変換に失敗しました。');
    } finally {
      setBusyMessage(null);
    }
  };

  // 4. 新規フォルダ作成
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const now = Date.now();
    await db.folders.add({
      id: makeId('fld'),
      name: trimmed,
      parentId: currentFolderId,
      color: newFolderColor,
      createdAt: now,
      updatedAt: now,
    });
    setCreateFolderModalOpen(false);
    setNewFolderName('');
  };

  // 名前変更の保存
  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    const now = Date.now();
    if (renameTarget.kind === 'folder') {
      await db.folders.update(renameTarget.item.id, {
        name: renameValue.trim(),
        updatedAt: now,
      });
    } else {
      await db.notebooks.update(renameTarget.item.id, {
        title: renameValue.trim(),
        updatedAt: now,
      });
    }
    setRenameTarget(null);
  };

  // フォルダ移動の実行
  const handleExecuteMove = async (destinationFolderId: string | null) => {
    if (!moveTarget) return;
    const now = Date.now();
    if (moveTarget.kind === 'folder') {
      await db.folders.update(moveTarget.item.id, {
        parentId: destinationFolderId,
        updatedAt: now,
      });
    } else {
      await db.notebooks.update(moveTarget.item.id, {
        folderId: destinationFolderId,
        updatedAt: now,
      });
    }
    setMoveTarget(null);
    showToast('移動しました');
  };

  // 削除の実行
  const handleExecuteDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'folder') {
      await deleteFolderCascade(deleteTarget.item.id);
    } else {
      await deleteNotebookCascade(deleteTarget.item.id);
    }
    setDeleteTarget(null);
    showToast('削除しました');
  };

  // JSON書き出し
  const handleExportJson = async () => {
    setSettingsMenuOpen(false);
    try {
      const jsonStr = await exportSimpleBackupJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `studynote-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('JSONファイルを書き出しました');
    } catch {
      showToast('書き出しに失敗しました');
    }
  };

  // JSON読み込み
  const handleImportJsonFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importSimpleBackupJson(text);
      showToast(
        `読み込み完了（ノート ${res.notebooksCount}冊・フォルダ ${res.foldersCount}件）`,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'JSON読み込みに失敗しました',
      );
    }
  };

  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-[100dvh] bg-[#f6f7f9] text-slate-800 flex flex-col">
      {/* シンプルな上部ヘッダー */}
      <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-5 sm:px-8 flex items-center justify-between gap-4">
        {/* アプリ名 */}
        <button
          type="button"
          onClick={() => {
            onChangeFolder(null);
            setSearchQuery('');
          }}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-xs">
            <BookOpen className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            StudyNote
          </span>
        </button>

        {/* 中央検索バー */}
        <div className="flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="検索"
            className="w-full rounded-full bg-slate-100 hover:bg-slate-200/60 focus:bg-white border border-transparent focus:border-sky-400 pl-10 pr-8 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="検索クリア"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 右：Googleドライブ連携＆設定メニュー */}
        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSettingsMenuOpen(false);
              setDriveModalTab('backup');
              setDriveModalOpen(true);
            }}
            title="Google ドライブ連携（同期・資料取り込み）"
            aria-label="Googleドライブ連携"
            className="relative w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-sky-600 transition-colors cursor-pointer"
          >
            <Cloud className="w-5 h-5" />
            {driveSignedIn && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsMenuOpen((v) => !v)}
            aria-label="設定メニュー"
            className="w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>

          {settingsMenuOpen && (
            <div className="absolute right-0 top-11 w-60 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50 text-sm">
              <button
                type="button"
                onClick={() => {
                  setSettingsMenuOpen(false);
                  setDriveModalTab('backup');
                  setDriveModalOpen(true);
                }}
                className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-sky-700 hover:bg-sky-50/70 font-semibold cursor-pointer"
              >
                <Cloud className="w-4 h-4 text-sky-600" />
                <span>Google ドライブ同期・バックアップ…</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => void handleExportJson()}
                className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-500" />
                <span>JSON書き出し</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsMenuOpen(false);
                  backupInputRef.current?.click();
                }}
                className="w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-slate-500" />
                <span>JSON読み込み</span>
              </button>
            </div>
          )}

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              void handleImportJsonFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {settingsMenuOpen && (
        <div
          className="fixed inset-0 z-20"
          onClick={() => setSettingsMenuOpen(false)}
        />
      )}

      {/* 読み込み中バー・トースト通知 */}
      {busyMessage && (
        <div className="bg-sky-50 border-b border-sky-200 px-6 py-3 text-sm text-sky-800 font-medium flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
          <span>{busyMessage}</span>
        </div>
      )}

      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* メイン本棚エリア */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-10 py-8 space-y-6">
        {/* フォルダ階層パンくず */}
        <div className="flex items-center justify-between gap-4">
          <nav className="flex items-center flex-wrap gap-1 text-sm font-semibold text-slate-500">
            <button
              type="button"
              onClick={() => onChangeFolder(null)}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                currentFolderId === null
                  ? 'text-slate-900 font-bold text-base'
                  : 'hover:bg-slate-200/60 hover:text-slate-800'
              }`}
            >
              書類
            </button>
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={crumb.id} className="flex items-center gap-1">
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => onChangeFolder(crumb.id)}
                    className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                      isLast
                        ? 'text-slate-900 font-bold text-base'
                        : 'hover:bg-slate-200/60 hover:text-slate-800'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* 本棚カードグリッド */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6 sm:gap-8">
          {/* 「＋ 新規…」カード */}
          {!trimmedSearch && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setNewMenuOpen((v) => !v)}
                className="w-full aspect-[210/280] rounded-2xl border-2 border-dashed border-slate-300 hover:border-sky-400 bg-white/60 hover:bg-white flex flex-col items-center justify-center gap-2.5 text-slate-500 hover:text-sky-600 transition-all cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-full bg-slate-100 group-hover:bg-sky-50 flex items-center justify-center transition-colors">
                  <Plus className="w-6 h-6" />
                </div>
                <span className="text-sm font-semibold">新規…</span>
              </button>

              {/* 新規作成ポップオーバーメニュー */}
              {newMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNewMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-4 w-60 bg-white rounded-2xl shadow-2xl border border-slate-200/90 py-2 z-40 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewNoteTitle('');
                        setCreateNoteModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <NotebookPen className="w-4 h-4 text-sky-500" />
                      <span className="font-medium">ノートを作成</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        pdfInputRef.current?.click();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-rose-500" />
                      <span className="font-medium">PDFを読み込む</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        imageInputRef.current?.click();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <FileImage className="w-4 h-4 text-emerald-500" />
                      <span className="font-medium">画像を読み込む</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setDriveModalTab('import');
                        setDriveModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-sky-700 hover:bg-sky-50/70 cursor-pointer"
                    >
                      <Cloud className="w-4 h-4 text-sky-600" />
                      <span className="font-semibold">Google ドライブから読み込む</span>
                    </button>

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewFolderName('');
                        setCreateFolderModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4 text-amber-500" />
                      <span className="font-medium">フォルダを作成</span>
                    </button>
                  </div>
                </>
              )}

              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  void handleCreateNotebookFromPdf(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleCreateNotebookFromImages(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          {/* フォルダカード一覧 */}
          {visibleFolders.map((folder) => {
            const childCount =
              notebooks.filter((n) => n.folderId === folder.id).length +
              folders.filter((f) => f.parentId === folder.id).length;
            const menuOpen = openCardMenuId === folder.id;

            return (
              <div key={folder.id} className="group relative flex flex-col">
                <div
                  onClick={() => onChangeFolder(folder.id)}
                  className="w-full aspect-[210/280] rounded-2xl bg-white hover:shadow-md border border-slate-200/80 flex flex-col items-center justify-center p-5 transition-all cursor-pointer"
                >
                  <FolderIcon
                    className="w-20 h-20 drop-shadow-2xs transition-transform group-hover:scale-105"
                    style={{ color: folder.color, fill: folder.color }}
                  />
                </div>

                {/* タイトル＆メニュー */}
                <div className="mt-2.5 px-1 flex items-start justify-between gap-1">
                  <div
                    onClick={() => onChangeFolder(folder.id)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {folder.name}
                    </div>
                    <div className="text-xs text-slate-400">
                      {childCount} 項目
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCardMenuId(menuOpen ? null : folder.id);
                    }}
                    aria-label="フォルダメニュー"
                    className="p-2 -mr-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {menuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setOpenCardMenuId(null)}
                    />
                    <div className="absolute right-0 bottom-10 w-44 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setRenameValue(folder.name);
                          setRenameTarget({ kind: 'folder', item: folder });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        名前を変更
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setMoveTarget({ kind: 'folder', item: folder });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                        移動…
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setDeleteTarget({ kind: 'folder', item: folder });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        削除
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* ノートカード一覧 */}
          {visibleNotebooks.map((nb) => {
            const nbPages = pagesByNotebook.get(nb.id) ?? [];
            const firstPage = nbPages[0];
            const menuOpen = openCardMenuId === nb.id;

            return (
              <div key={nb.id} className="group relative flex flex-col">
                <div
                  onClick={() => onOpenNotebook(nb.id)}
                  className="w-full aspect-[210/280] rounded-r-2xl rounded-l-md bg-white shadow-xs hover:shadow-md border border-slate-200/90 overflow-hidden relative transition-all group-hover:-translate-y-0.5 cursor-pointer flex"
                >
                  {/* ノート背表紙バンド */}
                  <div
                    style={{ backgroundColor: nb.coverColor }}
                    className="w-3.5 h-full shrink-0 brightness-90"
                  />

                  {/* 1ページ目プレビュー または 表紙デザイン */}
                  {firstPage?.backgroundDataUrl ? (
                    isLandscapeSheet(firstPage) ? (
                      <div className="flex-1 bg-slate-100/90 p-2 relative overflow-hidden flex items-center justify-center">
                        <img
                          src={firstPage.backgroundDataUrl}
                          alt={nb.title}
                          className="max-w-full max-h-full object-contain bg-white rounded-sm shadow-2xs border border-slate-200/80"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/70 text-white text-[9px] font-bold">
                          横
                        </span>
                      </div>
                    ) : (
                      <div className="flex-1 bg-white relative overflow-hidden">
                        <img
                          src={firstPage.backgroundDataUrl}
                          alt={nb.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )
                  ) : (
                    <div
                      style={
                        firstPage
                          ? getPaperBackgroundStyle(firstPage.template)
                          : { backgroundColor: '#ffffff' }
                      }
                      className="flex-1 relative p-3 flex flex-col justify-between overflow-hidden"
                    >
                      {/* 上部の表紙ラベル帯 */}
                      <div
                        style={{ backgroundColor: nb.coverColor }}
                        className="rounded-lg px-2.5 py-2 text-white shadow-2xs"
                      >
                        <div className="text-[11px] font-bold line-clamp-2 leading-snug">
                          {nb.title}
                        </div>
                      </div>

                      {firstPage &&
                        (firstPage.docHtml ||
                          firstPage.textBoxes.length > 0) && (
                          <div className="text-[8px] text-slate-400 line-clamp-4 leading-relaxed px-0.5 whitespace-pre-line">
                            {htmlToPlainText(firstPage.docHtml) ||
                              firstPage.textBoxes
                                .map((t) => t.text)
                                .join('\n')}
                          </div>
                        )}

                      <div className="flex items-center justify-end">
                        {firstPage && firstPage.tapes.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/90 text-white text-[9px] font-bold">
                            テープ {firstPage.tapes.length}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ノート名・ページ数・メニュー */}
                <div className="mt-2.5 px-1 flex items-start justify-between gap-1">
                  <div
                    onClick={() => onOpenNotebook(nb.id)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {nb.title}
                    </div>
                    <div className="text-xs text-slate-400">
                      {nbPages.length} ページ
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCardMenuId(menuOpen ? null : nb.id);
                    }}
                    aria-label="ノートメニュー"
                    className="p-2 -mr-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {menuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setOpenCardMenuId(null)}
                    />
                    <div className="absolute right-0 bottom-10 w-44 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setRenameValue(nb.title);
                          setRenameTarget({ kind: 'notebook', item: nb });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        名前を変更
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setMoveTarget({ kind: 'notebook', item: nb });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                        フォルダへ移動…
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          setDeleteTarget({ kind: 'notebook', item: nb });
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        削除
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {trimmedSearch &&
          visibleFolders.length === 0 &&
          visibleNotebooks.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-400">
              一致するノートやフォルダが見つかりませんでした。
            </div>
          )}
      </main>

      {/* モーダル1: 新規ノート作成 */}
      {createNoteModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateNotebook(e)}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[85dvh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                新規ノートを作成
              </h2>
              <button
                type="button"
                onClick={() => setCreateNoteModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-500">
                タイトル
              </label>
              <input
                type="text"
                autoFocus
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                placeholder="無題のノート"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-500">
                用紙テンプレート
              </label>
              <div className="grid grid-cols-3 gap-2.5 text-xs">
                {(
                  [
                    { id: 'blank', label: '白紙', icon: Square },
                    { id: 'ruled', label: '罫線', icon: Rows3 },
                    { id: 'grid', label: '方眼', icon: Grid3X3 },
                  ] as const
                ).map((tpl) => {
                  const Icon = tpl.icon;
                  const active = newNoteTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setNewNoteTemplate(tpl.id)}
                      className={`py-3 px-2 rounded-xl border-2 flex flex-col items-center gap-1.5 font-semibold cursor-pointer transition-all ${
                        active
                          ? 'border-sky-500 bg-sky-50/60 text-sky-700'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span>{tpl.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-500">
                表紙カラー
              </label>
              <div className="flex items-center justify-between gap-2">
                {COVER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewNoteCover(c)}
                    style={{ backgroundColor: c }}
                    className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                      newNoteCover === c
                        ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateNoteModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-bold cursor-pointer"
              >
                作成
              </button>
            </div>
          </form>
        </div>
      )}

      {/* モーダル2: 新規フォルダ作成 */}
      {createFolderModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full max-h-[85dvh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                新規フォルダを作成
              </h2>
              <button
                type="button"
                onClick={() => setCreateFolderModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              required
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="フォルダ名（例：英語・数学・解剖学）"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-sky-400"
            />

            <div className="flex items-center gap-2.5">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewFolderColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-full cursor-pointer ${
                    newFolderColor === c
                      ? 'ring-2 ring-offset-2 ring-slate-900'
                      : 'opacity-80'
                  }`}
                />
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateFolderModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-bold cursor-pointer"
              >
                作成
              </button>
            </div>
          </form>
        </div>
      )}

      {/* モーダル3: 名前変更 */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitRename(e)}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full max-h-[85dvh] overflow-y-auto p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">名前を変更</h2>
            <input
              type="text"
              required
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-sky-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-bold cursor-pointer"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* モーダル4: フォルダ移動 */}
      {moveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full max-h-[85dvh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">移動先を選択</h2>
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1 text-sm">
              <button
                type="button"
                onClick={() => void handleExecuteMove(null)}
                className="w-full px-3.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 hover:bg-slate-100 text-slate-800 font-medium cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-slate-400" />
                <span>書類（ホーム直下）</span>
              </button>

              {getMovableFolders(
                moveTarget.kind === 'folder' ? moveTarget.item.id : undefined,
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => void handleExecuteMove(f.id)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 hover:bg-slate-100 text-slate-800 font-medium cursor-pointer"
                >
                  <FolderIcon
                    className="w-4 h-4 shrink-0"
                    style={{ color: f.color, fill: f.color }}
                  />
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* モーダル5: 削除確認 */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full max-h-[85dvh] overflow-y-auto p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">削除の確認</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {deleteTarget.kind === 'folder'
                ? `フォルダ「${deleteTarget.item.name}」と中のノートをすべて削除しますか？`
                : `ノート「${deleteTarget.item.title}」を削除しますか？`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteDelete()}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
              >
                削除
              </button>
            </div>
          </div>
        </div>
      )}
      {/* モーダル6: Googleドライブ連携（ファイル取り込み ＆ 同期バックアップ） */}
      <GoogleDriveModal
        isOpen={driveModalOpen}
        initialTab={driveModalTab}
        importMode="create_notebook"
        localStats={{
          notebooksCount: notebooks.length,
          pagesCount: pages.length,
          foldersCount: folders.length,
        }}
        onClose={() => setDriveModalOpen(false)}
        onImportFiles={async (files) => {
          await handleImportFilesFromDrive(files);
        }}
        onDataRestored={({ notebooksCount, mode }) => {
          showToast(
            mode === 'replace'
              ? `Google ドライブから完全復元しました（${notebooksCount}冊）`
              : `Google ドライブから統合復元しました（${notebooksCount}冊）`,
          );
        }}
        onSessionChange={(nextSession: DriveSession | null) =>
          setDriveSignedIn(Boolean(nextSession))
        }
      />
    </div>
  );
}

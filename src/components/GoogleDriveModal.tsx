import {
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudUpload,
  Copy,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder as FolderIcon,
  History,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  exportSimpleBackupJson,
  importSimpleBackupJson,
  replaceAllWithSimpleBackupJson,
} from '../db/database';
import {
  downloadBackupTextFromDrive,
  downloadDriveItemAsFile,
  DRIVE_BACKUP_FOLDER_NAME,
  DriveAuthExpiredError,
  getLastDriveSyncAt,
  getStoredDriveSession,
  getStoredGoogleClientId,
  isSupportedDriveFile,
  listDriveBackups,
  listDriveItems,
  MIME_FOLDER,
  MIME_GOOGLE_DOC,
  MIME_GOOGLE_SLIDES,
  MIME_PDF,
  saveGoogleClientId,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadBackupToDrive,
  type DriveFileCategory,
  type DriveFileItem,
  type DriveSession,
} from '../utils/googleDrive';

export type DriveModalTab = 'import' | 'backup';
export type DriveInsertPosition = 'after_current' | 'end' | 'start';

interface GoogleDriveModalProps {
  isOpen: boolean;
  initialTab: DriveModalTab;
  importMode: 'create_notebook' | 'insert_pages';
  currentPageNumber?: number;
  localStats: {
    notebooksCount: number;
    pagesCount: number;
    foldersCount: number;
  };
  onClose: () => void;
  onImportFiles: (
    files: File[],
    insertPosition: DriveInsertPosition,
  ) => Promise<void>;
  onDataRestored?: (summary: {
    notebooksCount: number;
    foldersCount: number;
    mode: 'merge' | 'replace';
  }) => void;
  onSessionChange?: (session: DriveSession | null) => void;
}

function formatBytes(sizeStr?: string): string {
  if (!sizeStr) return '';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(isoOrTs?: string | number | null): string {
  if (!isoOrTs) return '未記録';
  const d = new Date(isoOrTs);
  if (Number.isNaN(d.getTime())) return '不明';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getFileTypeBadge(mimeType: string): {
  label: string;
  className: string;
} {
  if (mimeType === MIME_PDF) {
    return { label: 'PDF', className: 'bg-rose-100 text-rose-700' };
  }
  if (mimeType === MIME_GOOGLE_DOC) {
    return {
      label: 'Googleドキュメント→PDF',
      className: 'bg-sky-100 text-sky-700',
    };
  }
  if (mimeType === MIME_GOOGLE_SLIDES) {
    return {
      label: 'Googleスライド→PDF',
      className: 'bg-amber-100 text-amber-700',
    };
  }
  return { label: '画像', className: 'bg-emerald-100 text-emerald-700' };
}

export function GoogleDriveModal({
  isOpen,
  initialTab,
  importMode,
  currentPageNumber = 1,
  localStats,
  onClose,
  onImportFiles,
  onDataRestored,
  onSessionChange,
}: GoogleDriveModalProps) {
  const [activeTab, setActiveTab] = useState<DriveModalTab>(initialTab);
  const [clientId, setClientId] = useState<string>(() =>
    getStoredGoogleClientId(),
  );
  const [clientIdDraft, setClientIdDraft] = useState<string>(() =>
    getStoredGoogleClientId(),
  );
  const [setupOpen, setSetupOpen] = useState<boolean>(
    () => !getStoredGoogleClientId(),
  );
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const [session, setSession] = useState<DriveSession | null>(() =>
    getStoredDriveSession(),
  );
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // タブ1：ファイル取り込み用状態
  const [folderPath, setFolderPath] = useState<
    Array<{ id: string; name: string }>
  >([{ id: 'root', name: 'マイドライブ' }]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [category, setCategory] = useState<DriveFileCategory>('all');
  const [driveItems, setDriveItems] = useState<DriveFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [selectedMap, setSelectedMap] = useState<Record<string, DriveFileItem>>(
    {},
  );
  const [insertPosition, setInsertPosition] =
    useState<DriveInsertPosition>('after_current');
  const [isImportingFiles, setIsImportingFiles] = useState(false);
  const [importProgressText, setImportProgressText] = useState<string | null>(
    null,
  );

  // タブ2：バックアップ・同期用状態
  const [backupFiles, setBackupFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [isSyncBusy, setIsSyncBusy] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() =>
    getLastDriveSyncAt(),
  );
  const [pendingReplaceBackup, setPendingReplaceBackup] =
    useState<DriveFileItem | null>(null);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';

  const updateSession = useCallback(
    (next: DriveSession | null) => {
      setSession(next);
      onSessionChange?.(next);
    },
    [onSessionChange],
  );

  // モーダルを開いたときに初期化
  useEffect(() => {
    if (!isOpen) return;
    const storedId = getStoredGoogleClientId();
    setClientId(storedId);
    setClientIdDraft(storedId);
    setSetupOpen(!storedId);
    setActiveTab(initialTab);
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingReplaceBackup(null);
    setLastSyncAt(getLastDriveSyncAt());
    const storedSession = getStoredDriveSession();
    updateSession(storedSession);
  }, [isOpen, initialTab, updateSession]);

  const currentFolderId = folderPath[folderPath.length - 1]?.id ?? 'root';

  const fetchDriveFiles = useCallback(
    async (
      activeSession: DriveSession,
      targetFolderId: string,
      query: string,
      cat: DriveFileCategory,
    ) => {
      setIsLoadingFiles(true);
      setErrorMsg(null);
      try {
        const items = await listDriveItems({
          accessToken: activeSession.accessToken,
          folderId: targetFolderId,
          query,
          category: cat,
        });
        setDriveItems(items);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          updateSession(null);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'ファイル一覧の取得に失敗しました。',
        );
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [updateSession],
  );

  const fetchDriveBackups = useCallback(
    async (activeSession: DriveSession) => {
      setIsLoadingBackups(true);
      setErrorMsg(null);
      try {
        const list = await listDriveBackups(activeSession.accessToken);
        setBackupFiles(list);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          updateSession(null);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'バックアップ一覧の取得に失敗しました。',
        );
      } finally {
        setIsLoadingBackups(false);
      }
    },
    [updateSession],
  );

  useEffect(() => {
    if (!isOpen || !session) return;
    if (activeTab === 'import') {
      void fetchDriveFiles(session, currentFolderId, appliedSearch, category);
    } else {
      void fetchDriveBackups(session);
    }
  }, [
    isOpen,
    session,
    activeTab,
    currentFolderId,
    appliedSearch,
    category,
    fetchDriveFiles,
    fetchDriveBackups,
  ]);

  if (!isOpen) return null;

  const selectedList = Object.values(selectedMap);

  const handleSaveClientId = () => {
    const trimmed = clientIdDraft.trim();
    saveGoogleClientId(trimmed);
    setClientId(trimmed);
    setSetupOpen(!trimmed);
    setErrorMsg(null);
    if (trimmed) {
      setStatusMsg('OAuth クライアントIDを保存しました。ログインできます。');
    } else {
      updateSession(null);
      setStatusMsg('クライアントID設定をクリアしました。');
    }
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setCopiedOrigin(true);
      window.setTimeout(() => setCopiedOrigin(false), 2000);
    } catch {
      // clipboard API非対応時はそのまま表示から選択可能
    }
  };

  const handleSignIn = async () => {
    if (!clientId || isAuthenticating) return;
    setIsAuthenticating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const nextSession = await signInWithGoogleDrive(clientId);
      updateSession(nextSession);
      setSetupOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Googleログインに失敗しました。',
      );
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleSignOut = () => {
    signOutGoogleDrive(session);
    updateSession(null);
    setDriveItems([]);
    setBackupFiles([]);
    setSelectedMap({});
    setStatusMsg('ログアウトしました。');
  };

  const handleToggleItemSelection = (item: DriveFileItem) => {
    if (item.mimeType === MIME_FOLDER) {
      setAppliedSearch('');
      setSearchInput('');
      setFolderPath((prev) => [...prev, { id: item.id, name: item.name }]);
      return;
    }
    if (!isSupportedDriveFile(item)) return;
    setSelectedMap((prev) => {
      const copy = { ...prev };
      if (copy[item.id]) delete copy[item.id];
      else copy[item.id] = item;
      return copy;
    });
  };

  const handleDownloadAndImport = async () => {
    if (!session || selectedList.length === 0 || isImportingFiles) return;
    setIsImportingFiles(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const downloaded: File[] = [];
      for (let i = 0; i < selectedList.length; i++) {
        const item = selectedList[i];
        setImportProgressText(
          `Google ドライブから取得中 (${i + 1}/${selectedList.length}): ${item.name}`,
        );
        const file = await downloadDriveItemAsFile(session.accessToken, item);
        downloaded.push(file);
      }
      setImportProgressText('ノートページへ変換しています…');
      await onImportFiles(downloaded, insertPosition);
      setSelectedMap({});
      onClose();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        updateSession(null);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ファイルの取り込みに失敗しました。',
      );
    } finally {
      setIsImportingFiles(false);
      setImportProgressText(null);
    }
  };

  const handleUploadBackup = async (createSnapshot: boolean) => {
    if (!session || isSyncBusy) return;
    setIsSyncBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const jsonText = await exportSimpleBackupJson();
      const saved = await uploadBackupToDrive(session.accessToken, jsonText, {
        createSnapshot,
      });
      setLastSyncAt(getLastDriveSyncAt());
      setStatusMsg(
        `Google ドライブ（「${DRIVE_BACKUP_FOLDER_NAME}」/${saved.name}）へ保存しました。`,
      );
      await fetchDriveBackups(session);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        updateSession(null);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google ドライブへのバックアップに失敗しました。',
      );
    } finally {
      setIsSyncBusy(false);
    }
  };

  const handleRestoreBackup = async (
    backupItem: DriveFileItem,
    mode: 'merge' | 'replace',
  ) => {
    if (!session || isSyncBusy) return;
    setIsSyncBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingReplaceBackup(null);
    try {
      const rawText = await downloadBackupTextFromDrive(
        session.accessToken,
        backupItem.id,
      );
      const res =
        mode === 'replace'
          ? await replaceAllWithSimpleBackupJson(rawText)
          : await importSimpleBackupJson(rawText);
      setStatusMsg(
        mode === 'replace'
          ? `完全復元しました（ノート ${res.notebooksCount}冊・フォルダ ${res.foldersCount}件）。`
          : `統合して復元しました（ノート ${res.notebooksCount}冊・フォルダ ${res.foldersCount}件）。`,
      );
      onDataRestored?.({
        notebooksCount: res.notebooksCount,
        foldersCount: res.foldersCount,
        mode,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        updateSession(null);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'バックアップの復元に失敗しました。',
      );
    } finally {
      setIsSyncBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden">
        {/* ヘッダー */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-200 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Google ドライブ連携
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                資料の直接取り込み ＆ iPad⇔PC ノート同期
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* タブバー */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50/70 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-4 py-2 text-xs font-bold rounded-t-xl border border-b-0 transition-colors cursor-pointer ${
              activeTab === 'import'
                ? 'bg-white text-sky-700 border-slate-200'
                : 'bg-transparent text-slate-500 border-transparent hover:text-slate-800'
            }`}
          >
            ファイルを取り込む
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`px-4 py-2 text-xs font-bold rounded-t-xl border border-b-0 transition-colors cursor-pointer ${
              activeTab === 'backup'
                ? 'bg-white text-sky-700 border-slate-200'
                : 'bg-transparent text-slate-500 border-transparent hover:text-slate-800'
            }`}
          >
            バックアップ・同期
          </button>
        </div>

        {/* スクロール可能な本体 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* クライアントID・アカウントヘッダー */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {session ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-slate-800 truncate">
                      {session.userName}
                    </div>
                    {session.userEmail && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {session.userEmail}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="font-medium">
                    {clientId
                      ? 'Googleアカウント未ログイン'
                      : 'Google Cloud OAuthクライアントIDの初期設定が必要です'}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSetupOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  クライアントID設定
                </button>
                {clientId && !session && (
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    {isAuthenticating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LogIn className="w-3.5 h-3.5" />
                    )}
                    Googleアカウントでログイン
                  </button>
                )}
                {session && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-600 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    ログアウト
                  </button>
                )}
              </div>
            </div>

            {setupOpen && (
              <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-3 text-xs">
                <div className="font-bold text-slate-800">
                  Google Cloud Console 初期設定（初回のみ・無料）
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600 leading-relaxed">
                  <li>
                    Google Cloud Console でプロジェクトを作成し{' '}
                    <span className="font-semibold text-slate-800">
                      Google Drive API
                    </span>{' '}
                    を有効化します。
                  </li>
                  <li>
                    「OAuth 同意画面」で User Type を「外部（テスト中）」にし、使うGoogleアカウントをテストユーザーに追加します。
                  </li>
                  <li>
                    「認証情報 → 認証情報を作成 → OAuth クライアント ID（ウェブアプリケーション）」を選びます。
                  </li>
                  <li>
                    <strong>承認済みの JavaScript 生成元</strong>{' '}
                    に以下のこのアプリのURLを追加し、発行されたクライアントIDを下に入力して保存します。
                  </li>
                </ol>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <code className="text-[11px] text-slate-700 truncate">
                    {currentOrigin}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyOrigin()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 shrink-0 cursor-pointer"
                  >
                    {copiedOrigin ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        コピー済み
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        このアプリのURLをコピー
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={clientIdDraft}
                    onChange={(e) => setClientIdDraft(e.target.value)}
                    placeholder="例: 1234567890-xxxx.apps.googleusercontent.com"
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveClientId}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    設定を保存
                  </button>
                  {clientId && (
                    <button
                      type="button"
                      onClick={() => {
                        setClientIdDraft('');
                        saveGoogleClientId('');
                        setClientId('');
                        updateSession(null);
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      クリア
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* タブ1：GoogleドライブからPDF・画像・Googleドキュメント取り込み */}
          {activeTab === 'import' && (
            <>
              {!session ? (
                <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-10 px-4 text-center space-y-2">
                  <Cloud className="w-9 h-9 text-slate-300 mx-auto" />
                  <div className="text-xs font-bold text-slate-600">
                    Google アカウントにログインすると、ドライブ内の PDF・画像・Googleドキュメントを取り込めます
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* 検索・フィルタバー */}
                  <div className="flex flex-wrap items-center gap-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setAppliedSearch(searchInput.trim());
                      }}
                      className="flex-1 min-w-[180px] relative"
                    >
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="ドライブ内を検索…"
                        className="w-full rounded-xl border border-slate-200 pl-8 pr-8 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('');
                            setAppliedSearch('');
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          aria-label="検索クリア"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </form>
                    <button
                      type="button"
                      disabled={isLoadingFiles}
                      onClick={() =>
                        void fetchDriveFiles(
                          session,
                          currentFolderId,
                          appliedSearch,
                          category,
                        )
                      }
                      title="再読み込み"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
                      />
                      更新
                    </button>
                  </div>

                  {/* カテゴリフィルタ & パンくず */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center flex-wrap gap-1 text-xs">
                      {appliedSearch ? (
                        <span className="font-bold text-sky-700">
                          「{appliedSearch}」の検索結果
                        </span>
                      ) : (
                        folderPath.map((crumb, idx) => (
                          <div
                            key={crumb.id}
                            className="flex items-center gap-0.5"
                          >
                            {idx > 0 && (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setFolderPath((prev) => prev.slice(0, idx + 1))
                              }
                              className={`px-2 py-1 rounded-lg cursor-pointer ${
                                idx === folderPath.length - 1
                                  ? 'font-bold text-slate-900 bg-slate-100'
                                  : 'text-slate-500 hover:bg-slate-100'
                              }`}
                            >
                              {crumb.name}
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex items-center gap-1 text-[11px]">
                      {(
                        [
                          { id: 'all', label: 'すべて' },
                          { id: 'pdf', label: 'PDF' },
                          { id: 'image', label: '画像' },
                          { id: 'gdoc', label: 'Google文書' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          className={`px-2.5 py-1 rounded-full font-bold cursor-pointer ${
                            category === cat.id
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* ファイル一覧 */}
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {isLoadingFiles ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
                        <span>Google ドライブを読み込んでいます…</span>
                      </div>
                    ) : driveItems.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        対応するファイル（PDF・画像・Googleドキュメント/スライド）またはフォルダがありません
                      </div>
                    ) : (
                      driveItems.map((item) => {
                        const isFolder = item.mimeType === MIME_FOLDER;
                        const isPicked = Boolean(selectedMap[item.id]);
                        const badge = !isFolder
                          ? getFileTypeBadge(item.mimeType)
                          : null;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleToggleItemSelection(item)}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              isPicked
                                ? 'bg-sky-50/80'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isFolder ? (
                                <FolderIcon className="w-4 h-4 text-amber-500 shrink-0" />
                              ) : item.mimeType.startsWith('image/') ? (
                                <FileImage className="w-4 h-4 text-emerald-500 shrink-0" />
                              ) : item.mimeType === MIME_GOOGLE_SLIDES ||
                                item.mimeType === MIME_GOOGLE_DOC ? (
                                <FileSpreadsheet className="w-4 h-4 text-sky-500 shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-800 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                                  <span>{formatDateTime(item.modifiedTime)}</span>
                                  {item.size && (
                                    <span>{formatBytes(item.size)}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {badge && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              )}
                              {isFolder ? (
                                <ChevronRight className="w-4 h-4 text-slate-400" />
                              ) : (
                                <span
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                                    isPicked
                                      ? 'bg-sky-500 border-sky-500 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {isPicked && <Check className="w-3 h-3" />}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* 挿入位置（ノート内からの呼び出し時） */}
                  {importMode === 'insert_pages' && selectedList.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-700">
                        挿入位置
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-xs">
                        {(
                          [
                            {
                              id: 'after_current',
                              label: `P.${currentPageNumber}の後ろ`,
                            },
                            { id: 'end', label: '末尾に追加' },
                            { id: 'start', label: '先頭に挿入' },
                          ] as const
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => setInsertPosition(pos.id)}
                            className={`px-2.5 py-2 rounded-xl border font-bold cursor-pointer ${
                              insertPosition === pos.id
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

                  {importProgressText && (
                    <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-800 font-medium flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                      <span>{importProgressText}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-bold text-slate-600">
                      選択中: {selectedList.length} 件
                    </span>
                    <button
                      type="button"
                      disabled={selectedList.length === 0 || isImportingFiles}
                      onClick={() => void handleDownloadAndImport()}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {isImportingFiles ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cloud className="w-4 h-4" />
                      )}
                      {importMode === 'create_notebook'
                        ? '新しいノートとして取り込む'
                        : '選択ファイルをノートに挿入'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* タブ2：ノートのバックアップ・同期 */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              {/* ローカルデータ概要 */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-800">
                    この端末のデータ：ノート {localStats.notebooksCount}冊 ／{' '}
                    {localStats.pagesCount}ページ ／ フォルダ{' '}
                    {localStats.foldersCount}件
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    最終クラウド保存：{formatDateTime(lastSyncAt)}
                  </div>
                </div>
              </div>

              {!session ? (
                <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-8 px-4 text-center space-y-2">
                  <CloudUpload className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-xs font-bold text-slate-600">
                    ログインすると「{DRIVE_BACKUP_FOLDER_NAME}」フォルダへノートを保存・他端末へ復元できます
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSyncBusy}
                      onClick={() => void handleUploadBackup(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {isSyncBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CloudUpload className="w-4 h-4" />
                      )}
                      Google ドライブへバックアップ保存
                    </button>
                    <button
                      type="button"
                      disabled={isSyncBusy}
                      onClick={() => void handleUploadBackup(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <History className="w-4 h-4 text-slate-500" />
                      日時付きスナップショットを保存
                    </button>
                  </div>

                  {pendingReplaceBackup && (
                    <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 space-y-2.5 text-xs">
                      <div className="font-bold text-amber-900">
                        「{pendingReplaceBackup.name}」で端末内データを完全に置き換えますか？
                      </div>
                      <p className="text-[11px] text-amber-800">
                        現在の端末内にあるノート・ページはすべてクラウド上の内容に上書きされます。統合だけしたい場合は「キャンセル」して「統合して復元」を使ってください。
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingReplaceBackup(null)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold cursor-pointer"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRestoreBackup(
                              pendingReplaceBackup,
                              'replace',
                            )
                          }
                          className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                        >
                          完全上書きを実行
                        </button>
                      </div>
                    </div>
                  )}

                  {/* バックアップ一覧 */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Google ドライブ上のバックアップ（{DRIVE_BACKUP_FOLDER_NAME}）
                      </span>
                      <button
                        type="button"
                        disabled={isLoadingBackups}
                        onClick={() => void fetchDriveBackups(session)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isLoadingBackups ? 'animate-spin' : ''}`}
                        />
                        更新
                      </button>
                    </div>

                    <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                      {isLoadingBackups ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
                          <span>バックアップを確認中…</span>
                        </div>
                      ) : backupFiles.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-400">
                          まだクラウド上にバックアップがありません
                        </div>
                      ) : (
                        backupFiles.map((bf) => (
                          <div
                            key={bf.id}
                            className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">
                                {bf.name}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                <span>{formatDateTime(bf.modifiedTime)}</span>
                                {bf.size && (
                                  <span>{formatBytes(bf.size)}</span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isSyncBusy}
                                onClick={() =>
                                  void handleRestoreBackup(bf, 'merge')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                統合して復元
                              </button>
                              <button
                                type="button"
                                disabled={isSyncBusy}
                                onClick={() => setPendingReplaceBackup(bf)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-700 border border-slate-200 font-semibold cursor-pointer"
                              >
                                完全上書き復元
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

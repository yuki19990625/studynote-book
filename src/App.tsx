import {
  ArrowLeft,
  Check,
  Headphones,
  Loader2,
  Lock,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  PencilLine,
  Zap,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  db,
  deleteNoteCascade,
  deleteSubjectCascade,
  ensureDemoDueReviewsOnce,
  recordSpacedRepetitionReview,
  saveNoteToDb,
  upsertReviewMastery,
  useDexieLiveQuery,
} from './db/database';
import { ensureDemoSeedData } from './db/seed';
import {
  createNewBlock,
  NoteWorkspace,
} from './features/editor/NoteWorkspace';
import { BulkControlBar } from './features/memorize/BulkControlBar';
import { ScratchpadDrawer } from './features/scratchpad/ScratchpadDrawer';
import { LeftSidebar } from './features/sidebar/LeftSidebar';
import { RightPanel } from './features/sidebar/RightPanel';
import {
  AudioStudyView,
  type AudioScopePreset,
} from './features/views/AudioStudyView';
import {
  QuizFlashcardView,
  type QuizScopePreset,
} from './features/views/QuizFlashcardView';
import { TodayReviewView } from './features/views/TodayReviewView';
import { WeakSummaryView } from './features/views/WeakSummaryView';
import type {
  ActiveAppView,
  ColorFilterMode,
  MaskColor,
  MasteryLevel,
  Note,
  QuestionMemo,
  ReviewGrade,
  ReviewItemState,
  StudyQuestionItem,
  Subject,
} from './types';
import {
  extractNoteMemorizeItems,
  extractNoteOutline,
} from './utils/markdownParser';
import { extractAllStudyQuestions } from './utils/studyExtractor';

const LAST_NOTE_STORAGE_KEY = 'studynote_selected_note_id';
const MODE_STORAGE_KEY = 'studynote_memorize_mode';

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [activeView, setActiveView] = useState<ActiveAppView>('note');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(() =>
    localStorage.getItem(LAST_NOTE_STORAGE_KEY),
  );

  // 小テスト・聞き流しへの初期スコープ連携
  const [quizScope, setQuizScope] = useState<QuizScopePreset>({ kind: 'all' });
  const [audioScope, setAudioScope] = useState<AudioScopePreset>({
    kind: 'all',
  });

  // 初回アクセス時もすぐタップ暗記が体験できるようデフォルトは暗記モード（localStorage保持）
  const [isMemorizeMode, setIsMemorizeMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    return saved ? saved === 'memorize' : true;
  });

  // PCの右パネル開閉、iPad/モバイルの左右ドロワー開閉
  const [rightPanelOpenDesktop, setRightPanelOpenDesktop] = useState(true);
  const [leftDrawerOpenMobile, setLeftDrawerOpenMobile] = useState(false);
  const [rightDrawerOpenMobile, setRightDrawerOpenMobile] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);

  // エディタ・暗記コントロール状態
  const [activeMaskColor, setActiveMaskColor] = useState<MaskColor>('red');
  const [colorFilter, setColorFilter] = useState<ColorFilterMode>('all');
  const [weakOnlyFilter, setWeakOnlyFilter] = useState(false);
  const [forceShowAll, setForceShowAll] = useState(false);
  const [revealedOverrides, setRevealedOverrides] = useState<
    Record<string, boolean>
  >({});
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [autoFocusQaBlockId, setAutoFocusQaBlockId] = useState<string | null>(
    null,
  );

  // 編集中のローカルドラフト ＆ デバウンス自動保存状態
  const [draftNote, setDraftNote] = useState<Note | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const pendingNoteRef = useRef<Note | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  // 初回デモデータ投入
  useEffect(() => {
    ensureDemoSeedData()
      .then(() => ensureDemoDueReviewsOnce())
      .catch((err) => console.error('[Seed Error]', err))
      .finally(() => setIsReady(true));
  }, []);

  // IndexedDB リアクティブ購読
  const subjects = useDexieLiveQuery<Subject[]>(
    () => db.subjects.orderBy('createdAt').toArray(),
    [isReady],
    [],
  );

  const notes = useDexieLiveQuery<Note[]>(
    () => db.notes.orderBy('updatedAt').reverse().toArray(),
    [isReady],
    [],
  );

  const reviewItems = useDexieLiveQuery<ReviewItemState[]>(
    () => db.reviewItems.toArray(),
    [isReady],
    [],
  );

  const questionMemos = useDexieLiveQuery<QuestionMemo[]>(
    () => db.questionMemos.toArray(),
    [isReady],
    [],
  );

  // 未保存の変更があれば即座にIndexedDBへフラッシュする
  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingNoteRef.current) {
      const toSave = pendingNoteRef.current;
      pendingNoteRef.current = null;
      await saveNoteToDb(toSave);
      setSaveStatus('saved');
    }
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingNoteRef.current) {
        void saveNoteToDb(pendingNoteRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // 選択中ノートIDの自動補正
  useEffect(() => {
    if (!isReady || notes.length === 0) return;
    const exists = selectedNoteId && notes.some((n) => n.id === selectedNoteId);
    if (!exists) {
      const initial =
        notes.find((n) => n.id === 'note_meiji_demo') ?? notes[0];
      setSelectedNoteId(initial.id);
      localStorage.setItem(LAST_NOTE_STORAGE_KEY, initial.id);
    }
  }, [isReady, notes, selectedNoteId]);

  const dbSelectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId],
  );

  useEffect(() => {
    if (!dbSelectedNote) {
      setDraftNote(null);
      return;
    }
    setDraftNote((prev) => {
      if (!prev || prev.id !== dbSelectedNote.id) {
        return dbSelectedNote;
      }
      if (!pendingNoteRef.current) {
        return dbSelectedNote;
      }
      return prev;
    });
  }, [dbSelectedNote]);

  // ノート一覧（編集中の draftNote の最新状態も反映して全ビューで即同期）
  const effectiveNotes = useMemo(() => {
    if (!draftNote) return notes;
    return notes.map((n) => (n.id === draftNote.id ? draftNote : n));
  }, [notes, draftNote]);

  const allStudyQuestions = useMemo(
    () => extractAllStudyQuestions(effectiveNotes, subjects),
    [effectiveNotes, subjects],
  );

  const reviewById = useMemo(() => {
    const map = new Map<string, ReviewItemState>();
    for (const r of reviewItems) {
      map.set(r.itemId, r);
    }
    return map;
  }, [reviewItems]);

  // サイドバーバッジ用の件数集計
  const dueReviewCount = useMemo(() => {
    const now = Date.now();
    return allStudyQuestions.filter((q) => {
      const st = reviewById.get(q.itemId);
      return st && st.mastery !== 'unrated' && st.nextReviewAt <= now;
    }).length;
  }, [allStudyQuestions, reviewById]);

  const weakTotalCount = useMemo(() => {
    return allStudyQuestions.filter((q) => {
      const m = reviewById.get(q.itemId)?.mastery;
      return m === 'weak' || m === 'fuzzy';
    }).length;
  }, [allStudyQuestions, reviewById]);

  const handleSelectNote = useCallback(
    async (nextNoteId: string) => {
      await flushPendingSave();
      setActiveView('note');
      if (nextNoteId === selectedNoteId) return;
      setSelectedNoteId(nextNoteId);
      localStorage.setItem(LAST_NOTE_STORAGE_KEY, nextNoteId);
      setRevealedOverrides({});
      setForceShowAll(false);
      setFocusedItemId(null);
    },
    [flushPendingSave, selectedNoteId],
  );

  const handleChangeView = useCallback(
    async (nextView: ActiveAppView) => {
      await flushPendingSave();
      if (nextView === 'quiz' && draftNote) {
        setQuizScope({ kind: 'note', noteId: draftNote.id });
      }
      if (nextView === 'audio_player' && draftNote) {
        setAudioScope({ kind: 'note', noteId: draftNote.id });
      }
      setActiveView(nextView);
    },
    [flushPendingSave, draftNote],
  );

  const handleToggleMode = useCallback((nextMemorize: boolean) => {
    setIsMemorizeMode(nextMemorize);
    localStorage.setItem(
      MODE_STORAGE_KEY,
      nextMemorize ? 'memorize' : 'edit',
    );
  }, []);

  // ノート更新＋400msデバウンス自動保存
  const handleUpdateNote = useCallback((updater: (prev: Note) => Note) => {
    setDraftNote((prev) => {
      if (!prev) return prev;
      const updated: Note = {
        ...updater(prev),
        updatedAt: Date.now(),
      };
      pendingNoteRef.current = updated;
      setSaveStatus('saving');

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const target = pendingNoteRef.current;
        if (target) {
          pendingNoteRef.current = null;
          saveNoteToDb(target)
            .then(() => setSaveStatus('saved'))
            .catch((err) => console.error('[AutoSave Error]', err));
        }
      }, 400);

      return updated;
    });
  }, []);

  const getMastery = useCallback(
    (itemId: string): MasteryLevel =>
      reviewById.get(itemId)?.mastery ?? 'unrated',
    [reviewById],
  );

  // 現在ノート内の暗記アイテム・目次・付箋
  const memorizeItems = useMemo(
    () => (draftNote ? extractNoteMemorizeItems(draftNote) : []),
    [draftNote],
  );

  const outline = useMemo(
    () => (draftNote ? extractNoteOutline(draftNote) : []),
    [draftNote],
  );

  const currentNoteMemos = useMemo(
    () =>
      draftNote
        ? questionMemos.filter((m) => m.noteId === draftNote.id)
        : [],
    [draftNote, questionMemos],
  );

  const weakOrFuzzyCount = useMemo(
    () =>
      memorizeItems.filter((item) => {
        const m = getMastery(item.itemId);
        return m === 'weak' || m === 'fuzzy';
      }).length,
    [memorizeItems, getMastery],
  );

  const shouldHideByFilter = useCallback(
    (itemId: string, color: MaskColor): boolean => {
      if (forceShowAll) return false;

      const colorMatch =
        colorFilter === 'all'
          ? true
          : colorFilter === 'red_only'
            ? color === 'red'
            : color === 'red' || color === 'blue';

      if (!colorMatch) return false;

      if (weakOnlyFilter) {
        const m = getMastery(itemId);
        return m === 'weak' || m === 'fuzzy';
      }

      return true;
    },
    [forceShowAll, colorFilter, weakOnlyFilter, getMastery],
  );

  const isItemHidden = useCallback(
    (itemId: string, color: MaskColor): boolean => {
      if (Object.prototype.hasOwnProperty.call(revealedOverrides, itemId)) {
        return !revealedOverrides[itemId];
      }
      return shouldHideByFilter(itemId, color);
    },
    [revealedOverrides, shouldHideByFilter],
  );

  const handleToggleItem = useCallback(
    (itemId: string, color: MaskColor) => {
      setRevealedOverrides((prev) => {
        const currentlyHidden = Object.prototype.hasOwnProperty.call(
          prev,
          itemId,
        )
          ? !prev[itemId]
          : shouldHideByFilter(itemId, color);
        return {
          ...prev,
          [itemId]: currentlyHidden,
        };
      });
    },
    [shouldHideByFilter],
  );

  const handleResetBlockReveals = useCallback(
    (blockId: string) => {
      if (!draftNote) return;
      const prefix = `${draftNote.id}::${blockId}::`;
      setForceShowAll(false);
      setRevealedOverrides((prev) => {
        const next: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(prefix)) {
            next[k] = v;
          }
        }
        return next;
      });
    },
    [draftNote],
  );

  const handleHideAll = useCallback(() => {
    setForceShowAll(false);
    setRevealedOverrides({});
  }, []);

  const handleShowAll = useCallback(() => {
    setForceShowAll(true);
    setRevealedOverrides({});
  }, []);

  const handleChangeColorFilter = useCallback((mode: ColorFilterMode) => {
    setColorFilter(mode);
    setForceShowAll(false);
    setRevealedOverrides({});
  }, []);

  const handleToggleWeakOnly = useCallback(() => {
    setWeakOnlyFilter((prev) => !prev);
    setForceShowAll(false);
    setRevealedOverrides({});
  }, []);

  // ノート画面での理解度記録
  const handleRateMastery = useCallback(
    async (itemId: string, nextMastery: MasteryLevel) => {
      if (!draftNote) return;
      await upsertReviewMastery({
        itemId,
        noteId: draftNote.id,
        subjectId: draftNote.subjectId,
        mastery: nextMastery,
      });
    },
    [draftNote],
  );

  // 演習・復習ビューでの間隔反復グレード記録
  const handleRecordQuestionGrade = useCallback(
    async (item: StudyQuestionItem, grade: ReviewGrade) => {
      await recordSpacedRepetitionReview({
        itemId: item.itemId,
        noteId: item.noteId,
        subjectId: item.subjectId,
        grade,
      });
    },
    [],
  );

  const focusedIndex = useMemo(() => {
    if (memorizeItems.length === 0) return -1;
    if (!focusedItemId) return 0;
    const idx = memorizeItems.findIndex((i) => i.itemId === focusedItemId);
    return idx >= 0 ? idx : 0;
  }, [memorizeItems, focusedItemId]);

  const effectiveFocusedItem =
    focusedIndex >= 0 ? memorizeItems[focusedIndex] : null;

  const scrollItemIntoView = (itemId: string) => {
    const el = document.querySelector<HTMLElement>(
      `[data-item-id="${CSS.escape(itemId)}"]`,
    );
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleStepFocus = useCallback(
    (delta: -1 | 1) => {
      if (memorizeItems.length === 0) return;
      const base = focusedIndex >= 0 ? focusedIndex : 0;
      const nextIdx =
        (base + delta + memorizeItems.length) % memorizeItems.length;
      const target = memorizeItems[nextIdx];
      setFocusedItemId(target.itemId);
      scrollItemIntoView(target.itemId);
    },
    [memorizeItems, focusedIndex],
  );

  // ノート表示時のキーボードショートカット
  useEffect(() => {
    if (activeView !== 'note') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'q'
      ) {
        e.preventDefault();
        if (!draftNote) return;
        if (isMemorizeMode) {
          handleToggleMode(false);
        }
        const qaBlock = createNewBlock('toggle_qa');
        handleUpdateNote((prev) => ({
          ...prev,
          blocks: [...prev.blocks, qaBlock],
        }));
        setAutoFocusQaBlockId(qaBlock.id);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!isMemorizeMode || !effectiveFocusedItem) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setFocusedItemId(effectiveFocusedItem.itemId);
        handleToggleItem(
          effectiveFocusedItem.itemId,
          effectiveFocusedItem.color,
        );
        scrollItemIntoView(effectiveFocusedItem.itemId);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '1') {
          e.preventDefault();
          setFocusedItemId(effectiveFocusedItem.itemId);
          void handleRateMastery(effectiveFocusedItem.itemId, 'mastered');
        } else if (e.key === '2') {
          e.preventDefault();
          setFocusedItemId(effectiveFocusedItem.itemId);
          void handleRateMastery(effectiveFocusedItem.itemId, 'fuzzy');
        } else if (e.key === '3') {
          e.preventDefault();
          setFocusedItemId(effectiveFocusedItem.itemId);
          void handleRateMastery(effectiveFocusedItem.itemId, 'weak');
        } else if (e.key === 'ArrowRight' || e.key === 'j') {
          e.preventDefault();
          handleStepFocus(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'k') {
          e.preventDefault();
          handleStepFocus(-1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    draftNote,
    isMemorizeMode,
    effectiveFocusedItem,
    handleToggleMode,
    handleUpdateNote,
    handleToggleItem,
    handleRateMastery,
    handleStepFocus,
  ]);

  // 科目・ノート CRUD
  const handleCreateSubject = async (data: {
    name: string;
    color: string;
    examDate?: string;
  }) => {
    const now = Date.now();
    const subjectId = `subj_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const newSubject: Subject = {
      id: subjectId,
      name: data.name,
      color: data.color,
      examDate: data.examDate,
      createdAt: now,
    };
    await db.subjects.put(newSubject);
  };

  const handleUpdateSubject = async (
    subjectId: string,
    data: { name: string; color: string; examDate?: string },
  ) => {
    await db.subjects.update(subjectId, {
      name: data.name,
      color: data.color,
      examDate: data.examDate,
    });
  };

  const handleDeleteSubject = async (subjectId: string) => {
    await flushPendingSave();
    await deleteSubjectCascade(subjectId);
    if (draftNote?.subjectId === subjectId) {
      setSelectedNoteId(null);
      setDraftNote(null);
    }
  };

  const handleCreateNote = async (subjectId: string) => {
    await flushPendingSave();
    const now = Date.now();
    const newNote: Note = {
      id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      subjectId,
      title: '新しい学習ノート',
      tags: [],
      blocks: [
        {
          id: `blk_${now.toString(36)}_1`,
          type: 'markdown',
          content:
            '## まとめポイント\nここに本文を入力します。覚えたい語句を ==[red]重要語句== のように囲むと赤シート暗記ができます。',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await saveNoteToDb(newNote);
    setSelectedNoteId(newNote.id);
    setDraftNote(newNote);
    setActiveView('note');
    localStorage.setItem(LAST_NOTE_STORAGE_KEY, newNote.id);
    handleToggleMode(false);
    setLeftDrawerOpenMobile(false);
  };

  const handleDuplicateNote = async (sourceNote: Note) => {
    await flushPendingSave();
    const now = Date.now();
    const cloned: Note = {
      ...structuredClone(sourceNote),
      id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${sourceNote.title}（コピー）`,
      createdAt: now,
      updatedAt: now,
    };
    await saveNoteToDb(cloned);
    setSelectedNoteId(cloned.id);
    setDraftNote(cloned);
    setActiveView('note');
    localStorage.setItem(LAST_NOTE_STORAGE_KEY, cloned.id);
  };

  const handleDeleteNote = async (noteId: string) => {
    if (pendingNoteRef.current?.id === noteId) {
      pendingNoteRef.current = null;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    } else {
      await flushPendingSave();
    }
    await deleteNoteCascade(noteId);
    if (selectedNoteId === noteId) {
      setSelectedNoteId(null);
      setDraftNote(null);
    }
  };

  const handleToggleMemoResolved = async (memoId: string, resolved: boolean) => {
    await db.questionMemos.update(memoId, { resolved });
  };

  const currentSubject = subjects.find((s) => s.id === draftNote?.subjectId);

  const activeViewTitle: Record<Exclude<ActiveAppView, 'note'>, string> = {
    today_review: '今日の復習キュー',
    weak_sheet: '「✕・△だけ」直前まとめシート',
    quiz: 'ランダム小テスト（フラッシュカード）',
    audio_player: '音声「聞き流し暗記モード」',
  };

  if (!isReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        <span>学習ノートを読み込んでいます…</span>
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden flex bg-slate-50 text-slate-900">
      {/* PC用 左サイドバー (幅 >= 1024px) */}
      <div className="hidden lg:block w-72 shrink-0 h-full no-print">
        <LeftSidebar
          subjects={subjects}
          notes={effectiveNotes}
          selectedNoteId={selectedNoteId}
          activeView={activeView}
          dueReviewCount={dueReviewCount}
          weakTotalCount={weakTotalCount}
          onChangeView={handleChangeView}
          onSelectNote={handleSelectNote}
          onCreateSubject={handleCreateSubject}
          onUpdateSubject={handleUpdateSubject}
          onDeleteSubject={handleDeleteSubject}
          onCreateNote={handleCreateNote}
          onDuplicateNote={handleDuplicateNote}
          onDeleteNote={handleDeleteNote}
        />
      </div>

      {/* iPad・モバイル用 左スライドドロワー (幅 < 1024px) */}
      {leftDrawerOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setLeftDrawerOpenMobile(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full shadow-2xl">
            <LeftSidebar
              subjects={subjects}
              notes={effectiveNotes}
              selectedNoteId={selectedNoteId}
              activeView={activeView}
              dueReviewCount={dueReviewCount}
              weakTotalCount={weakTotalCount}
              onChangeView={handleChangeView}
              onSelectNote={handleSelectNote}
              onCreateSubject={handleCreateSubject}
              onUpdateSubject={handleUpdateSubject}
              onDeleteSubject={handleDeleteSubject}
              onCreateNote={handleCreateNote}
              onDuplicateNote={handleDuplicateNote}
              onDeleteNote={handleDeleteNote}
              onCloseMobileDrawer={() => setLeftDrawerOpenMobile(false)}
            />
          </div>
        </div>
      )}

      {/* 中央メインカラム */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* トップヘッダーバー */}
        <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setLeftDrawerOpenMobile(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="科目・ノート一覧を開く"
            >
              <Menu className="w-5 h-5" />
            </button>

            {activeView === 'note' ? (
              draftNote ? (
                <div className="flex items-center gap-2 text-sm min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: currentSubject?.color ?? '#4f46e5',
                    }}
                  />
                  <span className="text-slate-500 hidden sm:inline truncate max-w-[140px]">
                    {currentSubject?.name ?? '未分類'}
                  </span>
                  <span className="text-slate-300 hidden sm:inline">/</span>
                  <span className="font-bold text-slate-900 truncate">
                    {draftNote.title || '無題のノート'}
                  </span>
                </div>
              ) : (
                <span className="text-sm font-semibold text-slate-500">
                  StudyNote Book
                </span>
              )
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveView('note')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  ノートへ戻る
                </button>
                <span className="font-bold text-sm text-slate-900 truncate">
                  {activeViewTitle[activeView]}
                </span>
              </div>
            )}
          </div>

          {/* 右側コントロール */}
          {activeView === 'note' ? (
            <div className="flex items-center gap-2 shrink-0">
              {draftNote && (
                <>
                  <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-400 mr-1">
                    {saveStatus === 'saving' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                        <span>保存中…</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>自動保存済み</span>
                      </>
                    )}
                  </span>

                  {/* 開いているノートからワンクリックで小テスト／聞き流しを起動 */}
                  <button
                    type="button"
                    onClick={() => {
                      setQuizScope({ kind: 'note', noteId: draftNote.id });
                      void handleChangeView('quiz');
                    }}
                    title="このノートからランダム小テストを出題"
                    className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-600" />
                    小テスト
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAudioScope({ kind: 'note', noteId: draftNote.id });
                      void handleChangeView('audio_player');
                    }}
                    title="このノートを音声聞き流し再生"
                    className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold cursor-pointer"
                  >
                    <Headphones className="w-3.5 h-3.5 text-violet-600" />
                    聞き流し
                  </button>
                </>
              )}

              {/* 編集モード ⇔ 暗記モード（編集ロック）常設切替ボタン */}
              <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => handleToggleMode(false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    !isMemorizeMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <PencilLine className="w-3.5 h-3.5" />
                  <span>編集モード</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleMode(true)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isMemorizeMode
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>暗記モード（ロック）</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRightPanelOpenDesktop((v) => !v)}
                className="hidden lg:inline-flex p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                title={
                  rightPanelOpenDesktop
                    ? '右パネルを閉じる'
                    : '右パネル（達成率・目次）を開く'
                }
              >
                {rightPanelOpenDesktop ? (
                  <PanelRightClose className="w-5 h-5" />
                ) : (
                  <PanelRightOpen className="w-5 h-5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setRightDrawerOpenMobile(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="達成率・目次パネルを開く"
              >
                <PanelRightOpen className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setActiveView('today_review')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  activeView === 'today_review'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                今日の復習
              </button>
              <button
                type="button"
                onClick={() => setActiveView('weak_sheet')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  activeView === 'weak_sheet'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                弱点シート
              </button>
              <button
                type="button"
                onClick={() => setActiveView('quiz')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  activeView === 'quiz'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                小テスト
              </button>
              <button
                type="button"
                onClick={() => setActiveView('audio_player')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  activeView === 'audio_player'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                聞き流し
              </button>
            </div>
          )}
        </header>

        {/* 一括コントロールバー（ノートビュー時のみ表示） */}
        {activeView === 'note' && draftNote && (
          <BulkControlBar
            isMemorizeMode={isMemorizeMode}
            totalItemsCount={memorizeItems.length}
            weakOrFuzzyCount={weakOrFuzzyCount}
            colorFilter={colorFilter}
            weakOnlyFilter={weakOnlyFilter}
            onHideAll={handleHideAll}
            onShowAll={handleShowAll}
            onChangeColorFilter={handleChangeColorFilter}
            onToggleWeakOnly={handleToggleWeakOnly}
            focusedItem={effectiveFocusedItem}
            focusedIndex={focusedIndex}
            focusedMastery={
              effectiveFocusedItem
                ? getMastery(effectiveFocusedItem.itemId)
                : 'unrated'
            }
            focusedReviewState={
              effectiveFocusedItem
                ? reviewById.get(effectiveFocusedItem.itemId)
                : undefined
            }
            onStepFocus={handleStepFocus}
            onToggleFocusedReveal={() => {
              if (effectiveFocusedItem) {
                setFocusedItemId(effectiveFocusedItem.itemId);
                handleToggleItem(
                  effectiveFocusedItem.itemId,
                  effectiveFocusedItem.color,
                );
              }
            }}
            onRateFocused={(next) => {
              if (effectiveFocusedItem) {
                setFocusedItemId(effectiveFocusedItem.itemId);
                void handleRateMastery(effectiveFocusedItem.itemId, next);
              }
            }}
          />
        )}

        {/* メインスクロール領域 */}
        <main className="flex-1 overflow-y-auto">
          {activeView === 'today_review' && (
            <TodayReviewView
              allQuestions={allStudyQuestions}
              reviewItems={reviewItems}
              onRecordGrade={handleRecordQuestionGrade}
              onOpenNote={(noteId) => void handleSelectNote(noteId)}
            />
          )}

          {activeView === 'weak_sheet' && (
            <WeakSummaryView
              allQuestions={allStudyQuestions}
              subjects={subjects}
              reviewItems={reviewItems}
              onRecordGrade={handleRecordQuestionGrade}
              onOpenNote={(noteId) => void handleSelectNote(noteId)}
              onStartWeakQuiz={(subjId) => {
                setQuizScope({ kind: 'weak', subjectId: subjId });
                setActiveView('quiz');
              }}
              onStartWeakAudio={(subjId) => {
                setAudioScope({ kind: 'weak', subjectId: subjId });
                setActiveView('audio_player');
              }}
            />
          )}

          {activeView === 'quiz' && (
            <QuizFlashcardView
              allQuestions={allStudyQuestions}
              notes={effectiveNotes}
              subjects={subjects}
              reviewItems={reviewItems}
              initialScope={quizScope}
              onRecordGrade={handleRecordQuestionGrade}
            />
          )}

          {activeView === 'audio_player' && (
            <AudioStudyView
              allQuestions={allStudyQuestions}
              notes={effectiveNotes}
              subjects={subjects}
              reviewItems={reviewItems}
              initialScope={audioScope}
            />
          )}

          {activeView === 'note' &&
            (draftNote ? (
              <NoteWorkspace
                note={draftNote}
                subjects={subjects}
                isMemorizeMode={isMemorizeMode}
                activeMaskColor={activeMaskColor}
                autoFocusQaBlockId={autoFocusQaBlockId}
                onClearAutoFocusQa={() => setAutoFocusQaBlockId(null)}
                onChangeActiveMaskColor={setActiveMaskColor}
                onUpdateNote={handleUpdateNote}
                onResetBlockReveals={handleResetBlockReveals}
                focusedItemId={effectiveFocusedItem?.itemId ?? focusedItemId}
                getMastery={getMastery}
                isItemHidden={isItemHidden}
                onToggleItem={handleToggleItem}
                onFocusItem={setFocusedItemId}
                onRateMastery={handleRateMastery}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                <p className="text-slate-500 text-sm">
                  左サイドバーからノートを選択するか、新しい科目・ノートを作成してください。
                </p>
                {subjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleCreateNote(subjects[0].id)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    ＋ 新しいノートを作成
                  </button>
                )}
              </div>
            ))}
        </main>
      </div>

      {/* PC用 右パネル (ノート表示時のみ 幅 >= 1024px) */}
      {activeView === 'note' && rightPanelOpenDesktop && (
        <div className="hidden lg:block w-80 shrink-0 h-full no-print">
          <RightPanel
            memorizeItems={memorizeItems}
            getMastery={getMastery}
            outline={outline}
            questionMemos={currentNoteMemos}
            onToggleMemoResolved={handleToggleMemoResolved}
            isMemorizeMode={isMemorizeMode}
            colorFilter={colorFilter}
            weakOnlyFilter={weakOnlyFilter}
            onHideAll={handleHideAll}
            onShowAll={handleShowAll}
            onChangeColorFilter={handleChangeColorFilter}
            onToggleWeakOnly={handleToggleWeakOnly}
            onClosePanel={() => setRightPanelOpenDesktop(false)}
          />
        </div>
      )}

      {/* iPad・モバイル用 右スライドドロワー (幅 < 1024px) */}
      {activeView === 'note' && rightDrawerOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex justify-end no-print">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setRightDrawerOpenMobile(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full shadow-2xl">
            <RightPanel
              memorizeItems={memorizeItems}
              getMastery={getMastery}
              outline={outline}
              questionMemos={currentNoteMemos}
              onToggleMemoResolved={handleToggleMemoResolved}
              isMemorizeMode={isMemorizeMode}
              colorFilter={colorFilter}
              weakOnlyFilter={weakOnlyFilter}
              onHideAll={handleHideAll}
              onShowAll={handleShowAll}
              onChangeColorFilter={handleChangeColorFilter}
              onToggleWeakOnly={handleToggleWeakOnly}
              onClosePanel={() => setRightDrawerOpenMobile(false)}
            />
          </div>
        </div>
      )}

      {/* iPad用一時スクラッチパッド（小テスト中や復習中も含めどの画面からでも利用可能！） */}
      <ScratchpadDrawer
        isOpen={scratchpadOpen}
        onOpen={() => setScratchpadOpen(true)}
        onClose={() => setScratchpadOpen(false)}
      />
    </div>
  );
}

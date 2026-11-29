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
  Printer,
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
import { PrintSheetModal } from './features/print/PrintSheetModal';
import { ScratchpadDrawer } from './features/scratchpad/ScratchpadDrawer';
import { LeftSidebar } from './features/sidebar/LeftSidebar';
import { RightPanel } from './features/sidebar/RightPanel';
import {
  HeaderTimerPill,
  TimerAlertBanner,
} from './features/timer/TimerWidgets';
import { useStudyTimer } from './features/timer/useStudyTimer';
import {
  AudioStudyView,
  type AudioScopePreset,
} from './features/views/AudioStudyView';
import { BackupSettingsView } from './features/views/BackupSettingsView';
import { HeatmapDashboardView } from './features/views/HeatmapDashboardView';
import { QuestionMemoListView } from './features/views/QuestionMemoListView';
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
  TimerLapRecord,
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

  // 印刷プレビューモーダル状態
  const [printModalOpen, setPrintModalOpen] = useState(false);

  // 初回アクセス時もすぐタップ暗記が体験できるようデフォルトは暗記モード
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

  // 常駐内蔵タイマー
  const studyTimer = useStudyTimer(draftNote?.title);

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

  const timerLapRecords = useDexieLiveQuery<TimerLapRecord[]>(
    () => db.timerLapRecords.orderBy('recordedAt').reverse().toArray(),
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

  const unresolvedMemoCount = useMemo(
    () => questionMemos.filter((m) => !m.resolved).length,
    [questionMemos],
  );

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
    if (activeView !== 'note' || printModalOpen) return;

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
    printModalOpen,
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

  const handleUpdateSubjectExamDate = async (
    subjectId: string,
    examDate?: string,
  ) => {
    await db.subjects.update(subjectId, { examDate });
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

  // ？疑問リストから指定ノートへ新しい `[? 調べる内容]` 付箋を追加
  const handleAddMemoToNote = async (noteId: string, memoText: string) => {
    await flushPendingSave();
    const target = await db.notes.get(noteId);
    if (!target) return;

    const clean = memoText.replace(/[\[\]\r\n]/g, ' ').trim();
    if (!clean) return;

    const tagStr = `[? ${clean}]`;
    const lastMdIdx = [...target.blocks]
      .reverse()
      .findIndex((b) => b.type === 'markdown');

    let nextBlocks = [...target.blocks];
    if (lastMdIdx !== -1) {
      const realIdx = target.blocks.length - 1 - lastMdIdx;
      const blk = nextBlocks[realIdx];
      if (blk.type === 'markdown') {
        nextBlocks[realIdx] = {
          ...blk,
          content: blk.content.trim()
            ? `${blk.content}\n${tagStr}`
            : tagStr,
        };
      }
    } else {
      nextBlocks = [
        ...nextBlocks,
        {
          id: `blk_${Date.now().toString(36)}_memo`,
          type: 'markdown',
          content: tagStr,
        },
      ];
    }

    const updatedNote: Note = {
      ...target,
      blocks: nextBlocks,
      updatedAt: Date.now(),
    };
    await saveNoteToDb(updatedNote);
    if (draftNote?.id === noteId) {
      setDraftNote(updatedNote);
    }
  };

  // ？付箋リストから元ノートの該当箇所へジャンプ＆ハイライト
  const handleJumpToNoteMemo = async (
    noteId: string,
    memoText: string,
    blockId?: string,
  ) => {
    await handleSelectNote(noteId);
    window.setTimeout(() => {
      const memoEl = document.querySelector<HTMLElement>(
        `[data-question-memo="${CSS.escape(memoText)}"]`,
      );
      const fallbackEl = blockId
        ? document.getElementById(`block-${blockId}`)
        : null;
      const targetEl = memoEl ?? fallbackEl;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.classList.add('ring-4', 'ring-amber-400');
        window.setTimeout(() => {
          targetEl.classList.remove('ring-4', 'ring-amber-400');
        }, 2200);
      }
    }, 120);
  };

  const currentSubject = subjects.find((s) => s.id === draftNote?.subjectId);

  const activeViewTitle: Record<Exclude<ActiveAppView, 'note'>, string> = {
    today_review: '今日の復習キュー',
    weak_sheet: '「✕・△だけ」直前まとめシート',
    quiz: 'ランダム小テスト（フラッシュカード）',
    audio_player: '音声「聞き流し暗記モード」',
    heatmap: '試験日カウントダウン ＆ 仕上がりヒートマップ',
    question_list: '「あとで調べる（？）」付箋リスト',
    backup: 'JSONバックアップ／復元',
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
    <>
      <div className="app-screen-shell h-screen w-full overflow-hidden flex bg-slate-50 text-slate-900">
        {/* PC用 左サイドバー (幅 >= 1024px) */}
        <div className="hidden lg:block w-72 shrink-0 h-full no-print">
          <LeftSidebar
            subjects={subjects}
            notes={effectiveNotes}
            selectedNoteId={selectedNoteId}
            activeView={activeView}
            dueReviewCount={dueReviewCount}
            weakTotalCount={weakTotalCount}
            unresolvedMemoCount={unresolvedMemoCount}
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
                unresolvedMemoCount={unresolvedMemoCount}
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
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setLeftDrawerOpenMobile(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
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
                    <span className="text-slate-500 hidden md:inline truncate max-w-[120px]">
                      {currentSubject?.name ?? '未分類'}
                    </span>
                    <span className="text-slate-300 hidden md:inline">/</span>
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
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

            {/* 右側コントロール（常駐タイマーピル ＋ 画面別アクション） */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <HeaderTimerPill
                timer={studyTimer}
                currentNoteId={draftNote?.id}
                currentNoteTitle={draftNote?.title}
                lapRecords={timerLapRecords}
              />

              {activeView === 'note' ? (
                <>
                  {draftNote && (
                    <>
                      <span className="hidden xl:inline-flex items-center gap-1 text-xs text-slate-400">
                        {saveStatus === 'saving' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                            <span>保存中</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                            <span>保存済</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          setQuizScope({ kind: 'note', noteId: draftNote.id });
                          void handleChangeView('quiz');
                        }}
                        title="このノートからランダム小テストを出題"
                        className="hidden 2xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer whitespace-nowrap"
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
                        className="hidden 2xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Headphones className="w-3.5 h-3.5 text-violet-600" />
                        聞き流し
                      </button>

                      <button
                        type="button"
                        onClick={() => setPrintModalOpen(true)}
                        title="穴埋めテスト用紙・解答プリントとして印刷／PDF出力"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5 text-indigo-600" />
                        <span className="hidden sm:inline">印刷/PDF</span>
                      </button>
                    </>
                  )}

                  {/* 編集モード ⇔ 暗記モード（編集ロック）常設切替ボタン */}
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleToggleMode(false)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        !isMemorizeMode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <PencilLine className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">編集モード</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMode(true)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        isMemorizeMode
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">暗記モード</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRightPanelOpenDesktop((v) => !v)}
                    className="hidden lg:inline-flex p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                    title={
                      rightPanelOpenDesktop
                        ? '右パネルを閉じる'
                        : '右パネル（タイマー・達成率・目次）を開く'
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
                    aria-label="タイマー・達成率・目次パネルを開く"
                  >
                    <PanelRightOpen className="w-5 h-5" />
                  </button>
                </>
              ) : null}
            </div>
          </header>

          {/* タイマー完了アラートバナー */}
          <TimerAlertBanner
            message={studyTimer.alertMessage}
            onDismiss={studyTimer.dismissAlert}
          />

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

            {activeView === 'heatmap' && (
              <HeatmapDashboardView
                subjects={subjects}
                notes={effectiveNotes}
                reviewItems={reviewItems}
                onUpdateSubjectExamDate={handleUpdateSubjectExamDate}
                onOpenNote={(noteId) => void handleSelectNote(noteId)}
                onStartNoteQuiz={(noteId) => {
                  setQuizScope({ kind: 'note', noteId });
                  setActiveView('quiz');
                }}
              />
            )}

            {activeView === 'question_list' && (
              <QuestionMemoListView
                questionMemos={questionMemos}
                notes={effectiveNotes}
                subjects={subjects}
                onToggleResolved={handleToggleMemoResolved}
                onAddMemoToNote={handleAddMemoToNote}
                onJumpToNoteMemo={(noteId, text, blockId) =>
                  void handleJumpToNoteMemo(noteId, text, blockId)
                }
              />
            )}

            {activeView === 'backup' && (
              <BackupSettingsView
                counts={{
                  subjects: subjects.length,
                  notes: effectiveNotes.length,
                  reviewItems: reviewItems.length,
                  questionMemos: questionMemos.length,
                  timerLaps: timerLapRecords.length,
                }}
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
              timer={studyTimer}
              currentNoteId={draftNote?.id}
              currentNoteTitle={draftNote?.title}
              lapRecords={timerLapRecords}
              onOpenPrintModal={() => setPrintModalOpen(true)}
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
                timer={studyTimer}
                currentNoteId={draftNote?.id}
                currentNoteTitle={draftNote?.title}
                lapRecords={timerLapRecords}
                onOpenPrintModal={() => {
                  setRightDrawerOpenMobile(false);
                  setPrintModalOpen(true);
                }}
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

        {/* iPad用一時スクラッチパッド */}
        <ScratchpadDrawer
          isOpen={scratchpadOpen}
          onOpen={() => setScratchpadOpen(true)}
          onClose={() => setScratchpadOpen(false)}
        />
      </div>

      {/* 穴埋めテスト用紙・解答用紙 印刷／PDF出力プレビューモーダル */}
      {draftNote && (
        <PrintSheetModal
          isOpen={printModalOpen}
          note={draftNote}
          subject={currentSubject}
          onClose={() => setPrintModalOpen(false)}
        />
      )}
    </>
  );
}

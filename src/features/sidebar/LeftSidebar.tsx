import {
  BarChart3,
  BellRing,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  FilePlus2,
  FileText,
  Flame,
  FolderPlus,
  Headphones,
  HelpCircle,
  Pencil,
  Search,
  Tag,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ActiveAppView, Note, Subject } from '../../types';
import { searchNoteMatch } from '../../utils/markdownParser';
import { SUBJECT_PRESET_COLORS } from '../../utils/maskStyles';

interface LeftSidebarProps {
  subjects: Subject[];
  notes: Note[];
  selectedNoteId: string | null;
  activeView: ActiveAppView;
  dueReviewCount: number;
  weakTotalCount: number;
  unresolvedMemoCount: number;
  onChangeView: (view: ActiveAppView) => void;
  onSelectNote: (noteId: string) => void;
  onCreateSubject: (data: {
    name: string;
    color: string;
    examDate?: string;
  }) => Promise<void>;
  onUpdateSubject: (
    subjectId: string,
    data: { name: string; color: string; examDate?: string },
  ) => Promise<void>;
  onDeleteSubject: (subjectId: string) => Promise<void>;
  onCreateNote: (subjectId: string) => Promise<void>;
  onDuplicateNote: (note: Note) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onCloseMobileDrawer?: () => void;
}

function calcDaysUntilExam(examDate?: string): {
  text: string;
  urgent: boolean;
} | null {
  if (!examDate) return null;
  const target = new Date(`${examDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (diffDays > 0) {
    return { text: `あと${diffDays}日`, urgent: diffDays <= 7 };
  }
  if (diffDays === 0) {
    return { text: '試験当日', urgent: true };
  }
  return { text: '試験終了', urgent: false };
}

export function LeftSidebar({
  subjects,
  notes,
  selectedNoteId,
  activeView,
  dueReviewCount,
  weakTotalCount,
  unresolvedMemoCount,
  onChangeView,
  onSelectNote,
  onCreateSubject,
  onUpdateSubject,
  onDeleteSubject,
  onCreateNote,
  onDuplicateNote,
  onDeleteNote,
  onCloseMobileDrawer,
}: LeftSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [collapsedSubjects, setCollapsedSubjects] = useState<
    Record<string, boolean>
  >({});

  // 科目作成・編集フォーム状態
  const [subjectFormMode, setSubjectFormMode] = useState<
    | { type: 'closed' }
    | { type: 'create' }
    | { type: 'edit'; subject: Subject }
  >({ type: 'closed' });
  const [subjName, setSubjName] = useState('');
  const [subjColor, setSubjColor] = useState(SUBJECT_PRESET_COLORS[0]);
  const [subjExamDate, setSubjExamDate] = useState('');

  // 削除確認用ID
  const [confirmDeleteSubjectId, setConfirmDeleteSubjectId] = useState<
    string | null
  >(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(
    null,
  );

  // 全ノートからタグ一覧を集計
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const n of notes) {
      for (const t of n.tags) {
        if (t.trim()) tagSet.add(t.trim());
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [notes]);

  // 検索またはタグ絞り込み結果
  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q && !activeTag) return null;

    return notes
      .filter((n) => (activeTag ? n.tags.includes(activeTag) : true))
      .map((n) => {
        const res = searchNoteMatch(n, q);
        return { note: n, ...res };
      })
      .filter((item) => item.matched);
  }, [notes, searchQuery, activeTag]);

  const openCreateSubjectForm = () => {
    setSubjName('');
    setSubjColor(
      SUBJECT_PRESET_COLORS[subjects.length % SUBJECT_PRESET_COLORS.length],
    );
    setSubjExamDate('');
    setSubjectFormMode({ type: 'create' });
  };

  const openEditSubjectForm = (subj: Subject) => {
    setSubjName(subj.name);
    setSubjColor(subj.color);
    setSubjExamDate(subj.examDate ?? '');
    setSubjectFormMode({ type: 'edit', subject: subj });
  };

  const handleSubmitSubjectForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = subjName.trim();
    if (!trimmed) return;

    if (subjectFormMode.type === 'create') {
      await onCreateSubject({
        name: trimmed,
        color: subjColor,
        examDate: subjExamDate || undefined,
      });
    } else if (subjectFormMode.type === 'edit') {
      await onUpdateSubject(subjectFormMode.subject.id, {
        name: trimmed,
        color: subjColor,
        examDate: subjExamDate || undefined,
      });
    }
    setSubjectFormMode({ type: 'closed' });
  };

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  return (
    <aside className="h-full flex flex-col bg-slate-900 text-slate-100 select-none">
      {/* ロゴヘッダー */}
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-500 text-white flex items-center justify-center shrink-0 shadow-xs">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm tracking-tight text-white truncate">
              StudyNote Book
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              ローカル学習ノート＆暗記帳
            </div>
          </div>
        </div>
        {onCloseMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="サイドバーを閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 演習・復習ビュー切替メニュー */}
      <div className="px-3 py-2.5 border-b border-slate-800 space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1">
          演習・弱点攻略メニュー
        </div>
        <button
          type="button"
          onClick={() => {
            onChangeView('today_review');
            onCloseMobileDrawer?.();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeView === 'today_review'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <BellRing className="w-3.5 h-3.5 text-indigo-400" />
            <span>今日の復習</span>
          </span>
          {dueReviewCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-rose-500 text-white">
              {dueReviewCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('weak_sheet');
            onCloseMobileDrawer?.();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeView === 'weak_sheet'
              ? 'bg-rose-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Flame className="w-3.5 h-3.5 text-rose-400" />
            <span>弱点まとめ（✕・△）</span>
          </span>
          {weakTotalCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-800 text-rose-300 border border-rose-500/30">
              {weakTotalCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('heatmap');
            onCloseMobileDrawer?.();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeView === 'heatmap'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
            <span>仕上がりヒートマップ</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('question_list');
            onCloseMobileDrawer?.();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeView === 'question_list'
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <HelpCircle
              className={`w-3.5 h-3.5 ${
                activeView === 'question_list'
                  ? 'text-slate-900'
                  : 'text-amber-400'
              }`}
            />
            <span>？疑問リスト（付箋）</span>
          </span>
          {unresolvedMemoCount > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                activeView === 'question_list'
                  ? 'bg-slate-900 text-amber-300'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}
            >
              {unresolvedMemoCount}
            </span>
          )}
        </button>

        <div className="grid grid-cols-2 gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onChangeView('quiz');
              onCloseMobileDrawer?.();
            }}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeView === 'quiz'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>小テスト</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeView('audio_player');
              onCloseMobileDrawer?.();
            }}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeView === 'audio_player'
                ? 'bg-violet-600 text-white font-bold'
                : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Headphones className="w-3.5 h-3.5 text-violet-400" />
            <span>聞き流し</span>
          </button>
        </div>
      </div>

      {/* 全文検索 ＆ タグ絞り込み */}
      <div className="p-3 space-y-2 border-b border-slate-800">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ノート・語句・タグを全文検索…"
            className="w-full rounded-lg bg-slate-800 border border-slate-700/80 pl-9 pr-8 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white cursor-pointer"
              aria-label="検索をクリア"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <Tag className="w-3 h-3 text-slate-400 shrink-0 mr-0.5" />
            {allTags.map((tag) => {
              const selected = activeTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(selected ? null : tag)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-indigo-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* メインリスト領域 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* 検索／タグフィルタ結果表示モード */}
        {searchResults !== null ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 px-1">
              <span>検索結果: {searchResults.length} 件</span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveTag(null);
                }}
                className="text-indigo-400 hover:text-indigo-300 cursor-pointer"
              >
                絞り込み解除
              </button>
            </div>

            {searchResults.length === 0 ? (
              <div className="rounded-xl bg-slate-800/60 border border-slate-800 p-4 text-center text-xs text-slate-400">
                一致するノートが見つかりませんでした。
              </div>
            ) : (
              <div className="space-y-1.5">
                {searchResults.map(({ note, snippet }) => {
                  const subj = subjectById.get(note.subjectId);
                  const active = note.id === selectedNoteId;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        onCloseMobileDrawer?.();
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-600/25 border-indigo-500/60 text-white'
                          : 'bg-slate-800/50 border-slate-800 hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: subj?.color ?? '#6366f1' }}
                        />
                        <span className="truncate">{subj?.name ?? '未分類'}</span>
                      </div>
                      <div className="font-semibold text-xs truncate">
                        {note.title || '無題のノート'}
                      </div>
                      {snippet && (
                        <div className="text-[11px] text-slate-400 line-clamp-2 mt-1">
                          {snippet}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* 通常の科目フォルダ ＞ ノート階層ツリー */
          <>
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                科目・単元ノート
              </span>
              <button
                type="button"
                onClick={openCreateSubjectForm}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                新規科目
              </button>
            </div>

            {/* 科目作成・編集インラインフォーム */}
            {subjectFormMode.type !== 'closed' && (
              <form
                onSubmit={handleSubmitSubjectForm}
                className="rounded-xl bg-slate-800 border border-slate-700 p-3 space-y-2.5"
              >
                <div className="text-xs font-bold text-white">
                  {subjectFormMode.type === 'create'
                    ? '新しい科目フォルダを作成'
                    : '科目フォルダを編集'}
                </div>

                <input
                  type="text"
                  required
                  autoFocus
                  value={subjName}
                  onChange={(e) => setSubjName(e.target.value)}
                  placeholder="科目名（例: 世界史探究、有機化学）"
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-400"
                />

                <div className="space-y-1">
                  <div className="text-[11px] text-slate-400">テーマカラー</div>
                  <div className="flex items-center gap-1.5">
                    {SUBJECT_PRESET_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSubjColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                          subjColor === c
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-slate-400">
                    試験日（任意・カウントダウン表示）
                  </label>
                  <input
                    type="date"
                    value={subjExamDate}
                    onChange={(e) => setSubjExamDate(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSubjectFormMode({ type: 'closed' })}
                    className="px-2.5 py-1 rounded-md text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold cursor-pointer"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {/* 科目ツリー */}
            <div className="space-y-2">
              {subjects.map((subj) => {
                const subjNotes = notes.filter((n) => n.subjectId === subj.id);
                const isCollapsed = !!collapsedSubjects[subj.id];
                const examBadge = calcDaysUntilExam(subj.examDate);

                return (
                  <div
                    key={subj.id}
                    className="rounded-xl bg-slate-800/45 border border-slate-800/90 overflow-hidden"
                  >
                    <div className="px-2.5 py-2 hover:bg-slate-800/80 transition-colors space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSubjects((prev) => ({
                              ...prev,
                              [subj.id]: !prev[subj.id],
                            }))
                          }
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: subj.color }}
                          />
                          <span className="font-bold text-xs text-slate-100 truncate">
                            {subj.name}
                          </span>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            ({subjNotes.length})
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onCreateNote(subj.id)}
                            title="この科目に新規ノートを追加"
                            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700 cursor-pointer"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSubjectForm(subj)}
                            title="科目を編集"
                            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteSubjectId(
                                confirmDeleteSubjectId === subj.id
                                  ? null
                                  : subj.id,
                              )
                            }
                            title="科目を削除"
                            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {examBadge && (
                        <div className="pl-5">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              examBadge.urgent
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-slate-700/70 text-slate-300'
                            }`}
                            title={`試験日: ${subj.examDate}`}
                          >
                            <CalendarClock className="w-2.5 h-2.5" />
                            試験日 {subj.examDate}（{examBadge.text}）
                          </span>
                        </div>
                      )}
                    </div>

                    {/* 科目削除の確認バー */}
                    {confirmDeleteSubjectId === subj.id && (
                      <div className="px-3 py-2 bg-rose-950/70 border-y border-rose-800/60 text-xs space-y-1.5">
                        <p className="text-rose-200 leading-snug">
                          「{subj.name}」と配下のノート（{subjNotes.length}
                          件）を削除しますか？
                        </p>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSubjectId(null)}
                            className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteSubject(subj.id);
                              setConfirmDeleteSubjectId(null);
                            }}
                            className="px-2.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                          >
                            削除する
                          </button>
                        </div>
                      </div>
                    )}

                    {/* ノート一覧 */}
                    {!isCollapsed && (
                      <div className="px-2 pb-2 pt-0.5 space-y-1">
                        {subjNotes.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => onCreateNote(subj.id)}
                            className="w-full py-2 px-2.5 rounded-lg border border-dashed border-slate-700 text-xs text-slate-400 hover:text-slate-200 hover:border-slate-600 text-center cursor-pointer"
                          >
                            ＋ 最初のノートを作成
                          </button>
                        ) : (
                          subjNotes.map((note) => {
                            const isSelected = note.id === selectedNoteId;
                            const isConfirmingNoteDelete =
                              confirmDeleteNoteId === note.id;

                            return (
                              <div key={note.id} className="space-y-1">
                                <div
                                  className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                                    activeView === 'note' && isSelected
                                      ? 'bg-indigo-600 text-white shadow-xs'
                                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectNote(note.id);
                                      onCloseMobileDrawer?.();
                                    }}
                                    className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <FileText
                                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                        isSelected
                                          ? 'text-indigo-200'
                                          : 'text-slate-400'
                                      }`}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-medium truncate">
                                        {note.title || '無題のノート'}
                                      </div>
                                      {note.tags.length > 0 && (
                                        <div className="flex flex-wrap gap-1 mt-1">
                                          {note.tags.slice(0, 4).map((t) => (
                                            <span
                                              key={t}
                                              className={`text-[10px] px-1.5 py-0.1 rounded ${
                                                isSelected
                                                  ? 'bg-indigo-500/80 text-indigo-50'
                                                  : 'bg-slate-800 text-slate-400'
                                              }`}
                                            >
                                              #{t}
                                            </span>
                                          ))}
                                          {note.tags.length > 4 && (
                                            <span
                                              className={`text-[10px] px-1 py-0.1 rounded ${
                                                isSelected
                                                  ? 'bg-indigo-500/80 text-indigo-50'
                                                  : 'bg-slate-800 text-slate-400'
                                              }`}
                                            >
                                              +{note.tags.length - 4}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </button>

                                  <div
                                    className={`flex items-center gap-0.5 shrink-0 ${
                                      isSelected
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                                    } transition-opacity`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => onDuplicateNote(note)}
                                      title="ノートを複製"
                                      className={`p-1 rounded cursor-pointer ${
                                        isSelected
                                          ? 'hover:bg-indigo-500 text-indigo-100'
                                          : 'hover:bg-slate-700 text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteNoteId(
                                          isConfirmingNoteDelete
                                            ? null
                                            : note.id,
                                        )
                                      }
                                      title="ノートを削除"
                                      className={`p-1 rounded cursor-pointer ${
                                        isSelected
                                          ? 'hover:bg-indigo-500 text-indigo-100'
                                          : 'hover:bg-slate-700 text-slate-400 hover:text-rose-400'
                                      }`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>

                                {isConfirmingNoteDelete && (
                                  <div className="px-2.5 py-2 rounded-lg bg-rose-950/80 border border-rose-800/70 text-[11px] space-y-1.5">
                                    <p className="text-rose-200">
                                      このノートを削除しますか？
                                    </p>
                                    <div className="flex justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteNoteId(null)
                                        }
                                        className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 cursor-pointer"
                                      >
                                        戻る
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await onDeleteNote(note.id);
                                          setConfirmDeleteNoteId(null);
                                        }}
                                        className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                      >
                                        削除
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* フッター：JSONバックアップ／復元 */}
      <div className="p-2.5 border-t border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            onChangeView('backup');
            onCloseMobileDrawer?.();
          }}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeView === 'backup'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/80'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-indigo-400" />
          <span>JSONバックアップ／復元</span>
        </button>
      </div>
    </aside>
  );
}

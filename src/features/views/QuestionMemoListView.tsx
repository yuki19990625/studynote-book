import {
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  HelpCircle,
  Plus,
  Square,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Note, QuestionMemo, Subject } from '../../types';
import { extractQuestionMemosWithBlock } from '../../utils/markdownParser';

interface QuestionMemoListViewProps {
  questionMemos: QuestionMemo[];
  notes: Note[];
  subjects: Subject[];
  onToggleResolved: (memoId: string, resolved: boolean) => Promise<void>;
  onAddMemoToNote: (noteId: string, memoText: string) => Promise<void>;
  onJumpToNoteMemo: (
    noteId: string,
    memoText: string,
    blockId?: string,
  ) => void;
}

export function QuestionMemoListView({
  questionMemos,
  notes,
  subjects,
  onToggleResolved,
  onAddMemoToNote,
  onJumpToNoteMemo,
}: QuestionMemoListViewProps) {
  const [statusFilter, setStatusFilter] = useState<
    'unresolved' | 'resolved' | 'all'
  >('unresolved');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | 'all'>(
    'all',
  );

  // クイック追加フォーム状態
  const [targetNoteId, setTargetNoteId] = useState<string>(
    notes[0]?.id ?? '',
  );
  const [newMemoText, setNewMemoText] = useState('');

  const noteMap = useMemo(() => {
    const map = new Map<string, Note>();
    for (const n of notes) map.set(n.id, n);
    return map;
  }, [notes]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  // 各ノート内の付箋テキスト→blockId の対応マップ
  const blockLocationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) {
      const locs = extractQuestionMemosWithBlock(n);
      for (const loc of locs) {
        map.set(`${n.id}::${loc.text}`, loc.blockId);
      }
    }
    return map;
  }, [notes]);

  const unresolvedTotal = questionMemos.filter((m) => !m.resolved).length;
  const resolvedTotal = questionMemos.filter((m) => m.resolved).length;

  const filteredMemos = useMemo(() => {
    return questionMemos
      .filter((m) => {
        if (statusFilter === 'unresolved' && m.resolved) return false;
        if (statusFilter === 'resolved' && !m.resolved) return false;
        if (selectedSubjectId !== 'all' && m.subjectId !== selectedSubjectId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
        return b.createdAt - a.createdAt;
      });
  }, [questionMemos, statusFilter, selectedSubjectId]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newMemoText.trim();
    const effectiveNoteId = targetNoteId || notes[0]?.id;
    if (!cleaned || !effectiveNoteId) return;
    await onAddMemoToNote(effectiveNoteId, cleaned);
    setNewMemoText('');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-5">
      {/* ヘッダー＆クイック付箋追加 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <HelpCircle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              「あとで調べる（？）」付箋リスト
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              ノート内の <code className="bg-slate-100 px-1 rounded">[? 調べる内容]</code>{' '}
              や付箋ボタンで登録した疑問点を自動集約します。元ノートの該当箇所へ直接ジャンプできます。
            </p>
          </div>
        </div>

        {/* クイック付箋追加フォーム */}
        {notes.length > 0 && (
          <form
            onSubmit={(e) => void handleQuickAdd(e)}
            className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50/60 border border-amber-200/80 p-3 text-xs"
          >
            <select
              aria-label="追加先ノート"
              value={targetNoteId || notes[0]?.id}
              onChange={(e) => setTargetNoteId(e.target.value)}
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 font-semibold text-slate-800 max-w-[220px]"
            >
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || '無題のノート'}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={newMemoText}
              onChange={(e) => setNewMemoText(e.target.value)}
              placeholder="先生に質問すること・教科書で調べる内容を入力…"
              className="flex-1 min-w-[200px] rounded-lg border border-amber-200 bg-white px-3 py-2 text-slate-900 focus:outline-none focus:border-amber-400"
            />

            <button
              type="submit"
              disabled={!newMemoText.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              ？付箋を追加
            </button>
          </form>
        )}

        {/* フィルタバー */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                {
                  id: 'unresolved',
                  label: `未解決 (${unresolvedTotal})`,
                },
                {
                  id: 'resolved',
                  label: `解決済み (${resolvedTotal})`,
                },
                {
                  id: 'all',
                  label: `すべて (${questionMemos.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md font-bold cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSubjectId('all')}
              className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                selectedSubjectId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              全科目
            </button>
            {subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSubjectId(s.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                  selectedSubjectId === s.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor:
                      selectedSubjectId === s.id ? '#ffffff' : s.color,
                  }}
                />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 付箋リスト */}
      {filteredMemos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <p className="font-bold text-slate-800">
            {statusFilter === 'unresolved'
              ? '未解決の疑問付箋はありません！'
              : '該当する付箋項目はありません'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredMemos.map((memo) => {
            const note = noteMap.get(memo.noteId);
            const subject = subjectMap.get(memo.subjectId);
            const blockId = blockLocationMap.get(
              `${memo.noteId}::${memo.text}`,
            );

            return (
              <div
                key={memo.id}
                className={`rounded-2xl border p-4 flex flex-wrap items-start justify-between gap-3 transition-all ${
                  memo.resolved
                    ? 'bg-slate-50 border-slate-200 opacity-75'
                    : 'bg-white border-amber-200 shadow-2xs'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-[220px]">
                  <button
                    type="button"
                    onClick={() =>
                      void onToggleResolved(memo.id, !memo.resolved)
                    }
                    aria-label={
                      memo.resolved ? '未解決に戻す' : '解決済みにする'
                    }
                    className="mt-0.5 text-amber-600 hover:text-emerald-600 cursor-pointer shrink-0"
                  >
                    {memo.resolved ? (
                      <CheckSquare className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>

                  <div className="space-y-1.5 min-w-0">
                    <p
                      className={`text-sm font-bold leading-relaxed ${
                        memo.resolved
                          ? 'line-through text-slate-500'
                          : 'text-slate-900'
                      }`}
                    >
                      {memo.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor: subject?.color ?? '#6366f1',
                          }}
                        />
                        {subject?.name ?? '未分類'}
                      </span>
                      <span>/</span>
                      <span className="truncate">
                        {note?.title ?? '削除されたノート'}
                      </span>
                    </div>
                  </div>
                </div>

                {note && (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToNoteMemo(memo.noteId, memo.text, blockId)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer shrink-0"
                  >
                    <span>元ノートの該当箇所へジャンプ</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

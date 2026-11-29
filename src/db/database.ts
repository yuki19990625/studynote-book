import Dexie, { liveQuery, type Table } from 'dexie';
import { useEffect, useState } from 'react';
import type {
  MasteryLevel,
  Note,
  QuestionMemo,
  ReviewGrade,
  ReviewItemState,
  Subject,
  TimerLapRecord,
} from '../types';
import { extractQuestionMemoTexts } from '../utils/markdownParser';

export class StudyNoteDatabase extends Dexie {
  subjects!: Table<Subject, string>;
  notes!: Table<Note, string>;
  reviewItems!: Table<ReviewItemState, string>;
  questionMemos!: Table<QuestionMemo, string>;
  timerLapRecords!: Table<TimerLapRecord, string>;

  constructor() {
    super('StudyNoteBookDB');
    this.version(1).stores({
      subjects: 'id, name, examDate, createdAt',
      notes: 'id, subjectId, title, *tags, updatedAt, createdAt',
      reviewItems:
        'itemId, noteId, subjectId, mastery, nextReviewAt, lastReviewedAt',
      questionMemos: 'id, noteId, subjectId, resolved, createdAt',
      timerLapRecords: 'id, noteId, recordedAt',
    });
  }
}

export const db = new StudyNoteDatabase();

/**
 * Dexie の liveQuery を購読する軽量リアクティブフック
 */
export function useDexieLiveQuery<T>(
  querier: () => Promise<T> | T,
  deps: readonly unknown[],
  defaultValue: T,
): T {
  const [value, setValue] = useState<T>(defaultValue);

  useEffect(() => {
    let mounted = true;
    const observable = liveQuery(querier);
    const subscription = observable.subscribe({
      next: (result) => {
        if (mounted) {
          setValue(result);
        }
      },
      error: (err) => {
        console.error('[StudyNoteDB] liveQuery error:', err);
      },
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}

/**
 * ノート保存時に `[? 調べる内容]` 付箋メモを questionMemos テーブルへ同期する
 */
export async function syncNoteQuestionMemos(note: Note): Promise<void> {
  const extractedTexts = extractQuestionMemoTexts(note);
  const existingMemos = await db.questionMemos
    .where('noteId')
    .equals(note.id)
    .toArray();

  const existingByText = new Map<string, QuestionMemo>();
  for (const memo of existingMemos) {
    existingByText.set(memo.text, memo);
  }

  const now = Date.now();
  const nextMemos: QuestionMemo[] = extractedTexts.map((text, idx) => {
    const prev = existingByText.get(text);
    if (prev) {
      return {
        ...prev,
        subjectId: note.subjectId,
      };
    }
    return {
      id: `qmemo_${note.id}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
      noteId: note.id,
      subjectId: note.subjectId,
      text,
      resolved: false,
      createdAt: now + idx,
    };
  });

  await db.transaction('rw', db.questionMemos, async () => {
    await db.questionMemos.where('noteId').equals(note.id).delete();
    if (nextMemos.length > 0) {
      await db.questionMemos.bulkPut(nextMemos);
    }
  });
}

/**
 * ノートと連動する questionMemos を保存する
 */
export async function saveNoteToDb(note: Note): Promise<void> {
  await db.notes.put(note);
  await syncNoteQuestionMemos(note);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 次回の復習間隔（日数）をプレビュー計算する（連続正解で 1.5〜2倍に伸長）
 */
export function computeNextIntervalDays(
  existing: ReviewItemState | undefined,
  grade: ReviewGrade,
): number {
  const prevDays = existing?.intervalDays ?? 0;
  const wasCorrectStreak =
    existing &&
    (existing.mastery === 'mastered' || existing.mastery === 'fuzzy') &&
    prevDays > 0;

  if (grade === 'easy') {
    // 余裕（初回 +7日、連続正解時は約1.8倍〜2倍へ伸長）
    if (existing?.mastery === 'mastered' && prevDays >= 7) {
      return Math.min(180, Math.round(prevDays * 1.8));
    }
    if (wasCorrectStreak && prevDays >= 4) {
      return Math.min(180, Math.max(7, Math.round(prevDays * 1.8)));
    }
    return 7;
  }

  if (grade === 'normal') {
    // 普通（初回 +3日、連続正解時は1.5倍へ伸長）
    if (wasCorrectStreak && prevDays >= 3) {
      return Math.min(90, Math.max(4, Math.round(prevDays * 1.5)));
    }
    return 3;
  }

  // 苦手（+1日）
  return 1;
}

/**
 * 間隔反復グレード（余裕/普通/苦手）で復習状態を記録し、nextReviewAt を更新する
 */
export async function recordSpacedRepetitionReview(params: {
  itemId: string;
  noteId: string;
  subjectId: string;
  grade: ReviewGrade;
}): Promise<ReviewItemState> {
  const { itemId, noteId, subjectId, grade } = params;
  const existing = await db.reviewItems.get(itemId);
  const now = Date.now();

  const intervalDays = computeNextIntervalDays(existing, grade);
  const mastery: MasteryLevel =
    grade === 'easy' ? 'mastered' : grade === 'normal' ? 'fuzzy' : 'weak';

  const nextState: ReviewItemState = {
    itemId,
    noteId,
    subjectId,
    mastery,
    intervalDays,
    nextReviewAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
  };

  await db.reviewItems.put(nextState);
  return nextState;
}

/**
 * 暗記アイテムの理解度（○・△・✕ / unrated）を更新・記録する
 */
export async function upsertReviewMastery(params: {
  itemId: string;
  noteId: string;
  subjectId: string;
  mastery: MasteryLevel;
}): Promise<void> {
  const { itemId, noteId, subjectId, mastery } = params;

  if (mastery === 'unrated') {
    await db.reviewItems.delete(itemId);
    return;
  }

  const grade: ReviewGrade =
    mastery === 'mastered'
      ? 'easy'
      : mastery === 'fuzzy'
        ? 'normal'
        : 'hard';

  await recordSpacedRepetitionReview({
    itemId,
    noteId,
    subjectId,
    grade,
  });
}

/**
 * 初回体験用：既存のデモデータに「今日が復習期限（nextReviewAt <= now）」のサンプルを最低2件用意する
 */
export async function ensureDemoDueReviewsOnce(): Promise<void> {
  const flagKey = 'studynote_phase3_due_seeded_v1';
  if (localStorage.getItem(flagKey) === 'true') return;

  const all = await db.reviewItems.toArray();
  const now = Date.now();
  const hasDue = all.some(
    (r) => r.mastery !== 'unrated' && r.nextReviewAt <= now,
  );

  if (!hasDue && all.length > 0) {
    const targets = all
      .filter((r) => r.mastery === 'weak' || r.mastery === 'fuzzy')
      .slice(0, 3);
    for (let i = 0; i < targets.length; i++) {
      await db.reviewItems.update(targets[i].itemId, {
        nextReviewAt: now - (i + 1) * 60_000,
      });
    }
  }

  localStorage.setItem(flagKey, 'true');
}

/**
 * 科目とその配下のノート・復習履歴・付箋を一括削除する
 */
export async function deleteSubjectCascade(subjectId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.subjects, db.notes, db.reviewItems, db.questionMemos],
    async () => {
      await db.reviewItems.where('subjectId').equals(subjectId).delete();
      await db.questionMemos.where('subjectId').equals(subjectId).delete();
      await db.notes.where('subjectId').equals(subjectId).delete();
      await db.subjects.delete(subjectId);
    },
  );
}

/**
 * ノート単体と関連する復習履歴・付箋を一括削除する
 */
export async function deleteNoteCascade(noteId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.notes, db.reviewItems, db.questionMemos],
    async () => {
      await db.reviewItems.where('noteId').equals(noteId).delete();
      await db.questionMemos.where('noteId').equals(noteId).delete();
      await db.notes.delete(noteId);
    },
  );
}

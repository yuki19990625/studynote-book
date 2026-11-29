import Dexie, { liveQuery, type Table } from 'dexie';
import { useEffect, useState } from 'react';
import type {
  MasteryLevel,
  Note,
  QuestionMemo,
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

/**
 * 暗記アイテムの理解度（○・△・✕）を更新・記録する
 */
export async function upsertReviewMastery(params: {
  itemId: string;
  noteId: string;
  subjectId: string;
  mastery: MasteryLevel;
}): Promise<void> {
  const { itemId, noteId, subjectId, mastery } = params;
  const existing = await db.reviewItems.get(itemId);
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  let intervalDays = existing?.intervalDays ?? 0;
  if (mastery === 'mastered') {
    intervalDays = intervalDays > 0 ? Math.min(30, Math.round(intervalDays * 1.8)) : 7;
  } else if (mastery === 'fuzzy') {
    intervalDays = 3;
  } else if (mastery === 'weak') {
    intervalDays = 1;
  } else {
    intervalDays = 0;
  }

  const nextState: ReviewItemState = {
    itemId,
    noteId,
    subjectId,
    mastery,
    intervalDays,
    nextReviewAt: now + intervalDays * dayMs,
    lastReviewedAt: now,
  };

  await db.reviewItems.put(nextState);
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

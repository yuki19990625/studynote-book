import type {
  Note,
  QuestionMemo,
  ReviewItemState,
  StudyNoteBackupFile,
  Subject,
  TimerLapRecord,
} from '../types';
import { db } from './database';

export type ImportBackupMode = 'overwrite' | 'merge';

export interface ImportSummary {
  subjectsCount: number;
  notesCount: number;
  reviewItemsCount: number;
  questionMemosCount: number;
  timerLapRecordsCount: number;
}

/**
 * IndexedDB 内の全5テーブルを1つの JSON バックアップオブジェクトとして生成する
 */
export async function buildFullBackupObject(): Promise<StudyNoteBackupFile> {
  const [subjects, notes, reviewItems, questionMemos, timerLapRecords] =
    await Promise.all([
      db.subjects.toArray(),
      db.notes.toArray(),
      db.reviewItems.toArray(),
      db.questionMemos.toArray(),
      db.timerLapRecords.toArray(),
    ]);

  return {
    app: 'StudyNoteBook',
    version: 1,
    exportedAt: Date.now(),
    data: {
      subjects,
      notes,
      reviewItems,
      questionMemos,
      timerLapRecords,
    },
  };
}

function isObjectRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * JSON文字列を検証・パースし、不正な場合は分かりやすい日本語エラーを投げる
 */
export function parseAndValidateBackupJson(
  rawText: string,
): StudyNoteBackupFile {
  if (!rawText || !rawText.trim()) {
    throw new Error('ファイルが空です。有効なJSONバックアップファイルを選択してください。');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      'JSONの解析に失敗しました。ファイルが破損しているか、JSON形式ではありません。',
    );
  }

  if (!isObjectRecord(parsed)) {
    throw new Error(
      'バックアップデータの構造が正しくありません（ルート要素がオブジェクトではありません）。',
    );
  }

  if (parsed.app !== 'StudyNoteBook' || !isObjectRecord(parsed.data)) {
    throw new Error(
      'StudyNote Book 用のバックアップファイルではありません（app識別子またはdata領域が見つかりません）。',
    );
  }

  const data = parsed.data;
  if (!Array.isArray(data.subjects) || !Array.isArray(data.notes)) {
    throw new Error(
      'バックアップデータ内の科目（subjects）またはノート（notes）配列が不正です。',
    );
  }

  // 各要素の必須キー検証
  for (const s of data.subjects) {
    if (!isObjectRecord(s) || typeof s.id !== 'string' || typeof s.name !== 'string') {
      throw new Error('科目データ（subjects）に不正な形式の項目が含まれています。');
    }
  }

  for (const n of data.notes) {
    if (
      !isObjectRecord(n) ||
      typeof n.id !== 'string' ||
      typeof n.subjectId !== 'string' ||
      !Array.isArray(n.blocks)
    ) {
      throw new Error('ノートデータ（notes）に不正な形式の項目が含まれています。');
    }
  }

  const reviewItems = Array.isArray(data.reviewItems) ? data.reviewItems : [];
  for (const r of reviewItems) {
    if (!isObjectRecord(r) || typeof r.itemId !== 'string') {
      throw new Error('復習履歴データ（reviewItems）に不正な項目が含まれています。');
    }
  }

  const questionMemos = Array.isArray(data.questionMemos)
    ? data.questionMemos
    : [];
  const timerLapRecords = Array.isArray(data.timerLapRecords)
    ? data.timerLapRecords
    : [];

  return {
    app: 'StudyNoteBook',
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    exportedAt:
      typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
    data: {
      subjects: data.subjects as Subject[],
      notes: data.notes as Note[],
      reviewItems: reviewItems as ReviewItemState[],
      questionMemos: questionMemos as QuestionMemo[],
      timerLapRecords: timerLapRecords as TimerLapRecord[],
    },
  };
}

/**
 * 検証済みバックアップデータを「すべて上書き」または「既存データへマージ」でIndexedDBへ復元する
 */
export async function restoreBackupToDb(
  backup: StudyNoteBackupFile,
  mode: ImportBackupMode,
): Promise<ImportSummary> {
  const { subjects, notes, reviewItems, questionMemos, timerLapRecords } =
    backup.data;

  await db.transaction(
    'rw',
    [
      db.subjects,
      db.notes,
      db.reviewItems,
      db.questionMemos,
      db.timerLapRecords,
    ],
    async () => {
      if (mode === 'overwrite') {
        await Promise.all([
          db.subjects.clear(),
          db.notes.clear(),
          db.reviewItems.clear(),
          db.questionMemos.clear(),
          db.timerLapRecords.clear(),
        ]);

        if (subjects.length > 0) await db.subjects.bulkPut(subjects);
        if (notes.length > 0) await db.notes.bulkPut(notes);
        if (reviewItems.length > 0) await db.reviewItems.bulkPut(reviewItems);
        if (questionMemos.length > 0) {
          await db.questionMemos.bulkPut(questionMemos);
        }
        if (timerLapRecords.length > 0) {
          await db.timerLapRecords.bulkPut(timerLapRecords);
        }
        return;
      }

      // merge モード：既存データを保持しつつ、同一IDがある場合は更新日時が新しい方を優先して統合
      if (subjects.length > 0) {
        await db.subjects.bulkPut(subjects);
      }

      for (const incomingNote of notes) {
        const existing = await db.notes.get(incomingNote.id);
        if (!existing || (incomingNote.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) {
          await db.notes.put(incomingNote);
        }
      }

      for (const incomingRev of reviewItems) {
        const existing = await db.reviewItems.get(incomingRev.itemId);
        if (
          !existing ||
          (incomingRev.lastReviewedAt ?? 0) >= (existing.lastReviewedAt ?? 0)
        ) {
          await db.reviewItems.put(incomingRev);
        }
      }

      if (questionMemos.length > 0) {
        await db.questionMemos.bulkPut(questionMemos);
      }

      if (timerLapRecords.length > 0) {
        await db.timerLapRecords.bulkPut(timerLapRecords);
      }
    },
  );

  localStorage.setItem('studynote_seeded_v1', 'true');

  return {
    subjectsCount: subjects.length,
    notesCount: notes.length,
    reviewItemsCount: reviewItems.length,
    questionMemosCount: questionMemos.length,
    timerLapRecordsCount: timerLapRecords.length,
  };
}

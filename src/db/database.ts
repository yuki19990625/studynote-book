import Dexie, { liveQuery, type Table } from 'dexie';
import { useEffect, useState } from 'react';
import type {
  Folder,
  Notebook,
  NotebookPage,
  PaperTemplate,
  PdfTextItem,
  SimpleBackupFile,
} from '../types';
import { legacyTextBoxesToHtml } from '../utils/docHtmlHelper';

export class StudyNoteGoodDatabase extends Dexie {
  folders!: Table<Folder, string>;
  notebooks!: Table<Notebook, string>;
  pages!: Table<NotebookPage, string>;

  constructor() {
    // 旧スキーマとの競合を防ぐ新しいシンプルなDB名
    super('StudyNoteGoodDB');
    this.version(1).stores({
      folders: 'id, parentId, name, updatedAt, createdAt',
      notebooks: 'id, folderId, title, updatedAt, createdAt',
      pages: 'id, notebookId, [notebookId+order], order, updatedAt',
    });
  }
}

export const db = new StudyNoteGoodDatabase();

/**
 * Dexie の liveQuery を購読するリアクティブフック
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
        console.error('[StudyNoteGoodDB] liveQuery error:', err);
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

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 新規ノートと初期ページを作成する
 */
export async function createNotebookWithPages(params: {
  title: string;
  folderId: string | null;
  coverColor: string;
  defaultTemplate: PaperTemplate;
  initialPages?: Array<{
    template: PaperTemplate;
    backgroundDataUrl?: string;
    backgroundAspectRatio?: number;
    pdfTextItems?: PdfTextItem[];
  }>;
}): Promise<Notebook> {
  const now = Date.now();
  const notebookId = makeId('nb');

  const notebook: Notebook = {
    id: notebookId,
    folderId: params.folderId,
    title: params.title.trim() || '無題のノート',
    coverColor: params.coverColor,
    defaultTemplate: params.defaultTemplate,
    createdAt: now,
    updatedAt: now,
  };

  const pageInputs =
    params.initialPages && params.initialPages.length > 0
      ? params.initialPages
      : [{ template: params.defaultTemplate }];

  const pages: NotebookPage[] = pageInputs.map((p, idx) => ({
    id: makeId('pg'),
    notebookId,
    order: idx,
    template: p.template,
    backgroundDataUrl: p.backgroundDataUrl,
    backgroundAspectRatio: p.backgroundAspectRatio,
    pdfTextItems: p.pdfTextItems,
    docHtml: '',
    strokes: [],
    tapes: [],
    textBoxes: [],
    stamps: [],
    createdAt: now + idx,
    updatedAt: now + idx,
  }));

  await db.transaction('rw', [db.notebooks, db.pages], async () => {
    await db.notebooks.add(notebook);
    await db.pages.bulkAdd(pages);
  });

  return notebook;
}

/**
 * ノートと配下の全ページを削除する
 */
export async function deleteNotebookCascade(notebookId: string): Promise<void> {
  await db.transaction('rw', [db.notebooks, db.pages], async () => {
    await db.pages.where('notebookId').equals(notebookId).delete();
    await db.notebooks.delete(notebookId);
  });
}

/**
 * フォルダと配下のサブフォルダ・ノート・ページを再帰的に削除する
 */
export async function deleteFolderCascade(folderId: string): Promise<void> {
  const allFolders = await db.folders.toArray();
  const targetFolderIds = new Set<string>([folderId]);

  let added = true;
  while (added) {
    added = false;
    for (const f of allFolders) {
      if (f.parentId && targetFolderIds.has(f.parentId) && !targetFolderIds.has(f.id)) {
        targetFolderIds.add(f.id);
        added = true;
      }
    }
  }

  const folderIdList = Array.from(targetFolderIds);
  const childNotebooks = await db.notebooks
    .where('folderId')
    .anyOf(folderIdList)
    .toArray();
  const notebookIds = childNotebooks.map((n) => n.id);

  await db.transaction(
    'rw',
    [db.folders, db.notebooks, db.pages],
    async () => {
      if (notebookIds.length > 0) {
        await db.pages.where('notebookId').anyOf(notebookIds).delete();
        await db.notebooks.bulkDelete(notebookIds);
      }
      await db.folders.bulkDelete(folderIdList);
    },
  );
}

/**
 * 全データの JSON エクスポートデータを生成する
 */
export async function exportSimpleBackupJson(): Promise<string> {
  const [folders, notebooks, pages] = await Promise.all([
    db.folders.toArray(),
    db.notebooks.toArray(),
    db.pages.toArray(),
  ]);

  const payload: SimpleBackupFile = {
    app: 'StudyNoteGood',
    version: 1,
    exportedAt: Date.now(),
    data: { folders, notebooks, pages },
  };

  return JSON.stringify(payload, null, 2);
}

function parseAndNormalizeSimpleBackupJson(rawText: string): {
  folders: Folder[];
  notebooks: Notebook[];
  pages: NotebookPage[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSONファイルの形式が正しくありません。');
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as Record<string, unknown>).app !== 'StudyNoteGood' ||
    typeof (parsed as Record<string, unknown>).data !== 'object'
  ) {
    throw new Error('このアプリのバックアップJSONファイルではありません。');
  }

  const data = (parsed as SimpleBackupFile).data;
  if (!Array.isArray(data.notebooks) || !Array.isArray(data.pages)) {
    throw new Error('ノートまたはページデータが見つかりません。');
  }

  const folders = Array.isArray(data.folders) ? data.folders : [];

  const normalizedPages: NotebookPage[] = data.pages.map((p) => {
    const base = {
      ...p,
      stamps: Array.isArray(p.stamps) ? p.stamps : [],
    };
    if (!base.docHtml && base.textBoxes && base.textBoxes.length > 0) {
      return {
        ...base,
        docHtml: legacyTextBoxesToHtml(base.textBoxes),
      };
    }
    return base;
  });

  return {
    folders,
    notebooks: data.notebooks,
    pages: normalizedPages,
  };
}

/**
 * JSON バックアップファイルを検証して読み込む（既存データと安全に統合・復元）
 */
export async function importSimpleBackupJson(rawText: string): Promise<{
  notebooksCount: number;
  foldersCount: number;
}> {
  const { folders, notebooks, pages } =
    parseAndNormalizeSimpleBackupJson(rawText);

  await db.transaction(
    'rw',
    [db.folders, db.notebooks, db.pages],
    async () => {
      if (folders.length > 0) await db.folders.bulkPut(folders);
      if (notebooks.length > 0) await db.notebooks.bulkPut(notebooks);
      if (pages.length > 0) await db.pages.bulkPut(pages);
    },
  );

  localStorage.setItem('studynote_good_seeded_v5', 'true');
  return {
    notebooksCount: notebooks.length,
    foldersCount: folders.length,
  };
}

/**
 * JSON バックアップファイルでローカルデータを完全に置き換える（端末間の削除同期を含む復元）
 */
export async function replaceAllWithSimpleBackupJson(rawText: string): Promise<{
  notebooksCount: number;
  foldersCount: number;
  pagesCount: number;
}> {
  const { folders, notebooks, pages } =
    parseAndNormalizeSimpleBackupJson(rawText);

  await db.transaction(
    'rw',
    [db.folders, db.notebooks, db.pages],
    async () => {
      await Promise.all([
        db.folders.clear(),
        db.notebooks.clear(),
        db.pages.clear(),
      ]);
      if (folders.length > 0) await db.folders.bulkPut(folders);
      if (notebooks.length > 0) await db.notebooks.bulkPut(notebooks);
      if (pages.length > 0) await db.pages.bulkPut(pages);
    },
  );

  localStorage.setItem('studynote_good_seeded_v5', 'true');
  return {
    notebooksCount: notebooks.length,
    foldersCount: folders.length,
    pagesCount: pages.length,
  };
}

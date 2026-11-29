import type { Notebook, NotebookPage } from '../types';
import { db } from './database';

const SEED_KEY = 'studynote_good_seeded_v1';
let seedPromise: Promise<void> | null = null;

/**
 * 初回起動時に Goodnotes 風マスキングテープの使い方がすぐ試せるサンプルノートを1冊だけ自動作成する
 */
export function ensureSampleNotebook(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const count = await db.notebooks.count();
    if (count > 0 || localStorage.getItem(SEED_KEY) === 'true') {
      if (count > 0) localStorage.setItem(SEED_KEY, 'true');
      return;
    }

    const now = Date.now();
    const sampleNotebook: Notebook = {
      id: 'nb_welcome_sample',
      folderId: null,
      title: 'はじめての暗記ノート（サンプル）',
      coverColor: '#3b82f6',
      defaultTemplate: 'grid',
      createdAt: now - 1000,
      updatedAt: now,
    };

    const page1: NotebookPage = {
      id: 'pg_welcome_1',
      notebookId: sampleNotebook.id,
      order: 0,
      template: 'grid',
      strokes: [],
      textBoxes: [
        {
          id: 'tb_sample_title',
          x: 8,
          y: 7,
          width: 84,
          text: '細胞のエネルギーと光合成まとめ',
          fontSize: 22,
          color: '#0f172a',
        },
        {
          id: 'tb_sample_guide',
          x: 8,
          y: 13.5,
          width: 84,
          text: '色付きのマスキングテープをタップすると、めくれて下の答えが見えます。上部のツールバーからペンや新しいテープも自由に書き込めます。',
          fontSize: 13,
          color: '#64748b',
        },
        {
          id: 'tb_sample_q1',
          x: 8,
          y: 25,
          width: 84,
          text: '1. すべての生物が共通して使う「エネルギーの通貨」と呼ばれる物質',
          fontSize: 15,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a1',
          x: 12,
          y: 30.5,
          width: 60,
          text: '→  アデノシン三リン酸（ATP）',
          fontSize: 18,
          color: '#dc2626',
        },
        {
          id: 'tb_sample_q2',
          x: 8,
          y: 41,
          width: 84,
          text: '2. 植物細胞で光エネルギーを使って有機物を合成する細胞小器官',
          fontSize: 15,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a2',
          x: 12,
          y: 46.5,
          width: 55,
          text: '→  葉緑体（二重膜構造・独自DNAをもつ）',
          fontSize: 18,
          color: '#059669',
        },
        {
          id: 'tb_sample_q3',
          x: 8,
          y: 57,
          width: 84,
          text: '3. 明治維新：全国の藩を廃止し中央から府知事・県令を派遣した改革（1871年）',
          fontSize: 15,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a3',
          x: 12,
          y: 62.5,
          width: 55,
          text: '→  廃藩置県（1871年）',
          fontSize: 18,
          color: '#2563eb',
        },
      ],
      tapes: [
        {
          id: 'tape_sample_1',
          x: 15,
          y: 29.8,
          width: 44,
          height: 4.8,
          color: 'red',
          isRevealed: false,
        },
        {
          id: 'tape_sample_2',
          x: 15,
          y: 45.8,
          width: 52,
          height: 4.8,
          color: 'green',
          isRevealed: false,
        },
        {
          id: 'tape_sample_3',
          x: 15,
          y: 61.8,
          width: 36,
          height: 4.8,
          color: 'blue',
          isRevealed: false,
        },
      ],
      createdAt: now - 900,
      updatedAt: now - 900,
    };

    const page2: NotebookPage = {
      id: 'pg_welcome_2',
      notebookId: sampleNotebook.id,
      order: 1,
      template: 'ruled',
      strokes: [],
      tapes: [],
      textBoxes: [
        {
          id: 'tb_sample_p2',
          x: 8,
          y: 9,
          width: 84,
          text: '2ページ目（自由ノートページ）\n上部のペン・マーカー・テキスト・マスキングテープを使って自由にまとめを作れます。',
          fontSize: 14,
          color: '#64748b',
        },
      ],
      createdAt: now - 800,
      updatedAt: now - 800,
    };

    await db.transaction('rw', [db.notebooks, db.pages], async () => {
      await db.notebooks.put(sampleNotebook);
      await db.pages.bulkPut([page1, page2]);
    });

    localStorage.setItem(SEED_KEY, 'true');
  })();

  return seedPromise;
}

import type { Notebook, NotebookPage } from '../types';
import { db } from './database';

const SEED_KEY = 'studynote_good_seeded_v2';
let seedPromise: Promise<void> | null = null;

/**
 * 初回起動時に Goodnotes 風マスキングテープ（黄・赤・青）の使い方がすぐ試せるサンプルノートを1冊作成する
 */
export function ensureSampleNotebook(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const count = await db.notebooks.count();
    if (count > 0) {
      // 既存の v1 サンプルに 'green' テープが含まれている場合は3色仕様('yellow')へ安全にマイグレーション
      if (localStorage.getItem(SEED_KEY) !== 'true') {
        const allPages = await db.pages.toArray();
        for (const p of allPages) {
          const hasLegacyColor = p.tapes.some(
            (t) =>
              t.color !== 'yellow' && t.color !== 'red' && t.color !== 'blue',
          );
          if (hasLegacyColor) {
            await db.pages.update(p.id, {
              tapes: p.tapes.map((t) =>
                t.color !== 'yellow' && t.color !== 'red' && t.color !== 'blue'
                  ? { ...t, color: 'yellow' }
                  : t,
              ),
            });
          }
        }
        localStorage.setItem(SEED_KEY, 'true');
      }
      return;
    }

    if (localStorage.getItem(SEED_KEY) === 'true') {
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
          x: 7,
          y: 6,
          width: 86,
          text: '細胞のエネルギーと歴史重要まとめ',
          fontSize: 28,
          color: '#0f172a',
        },
        {
          id: 'tb_sample_guide',
          x: 7,
          y: 11.5,
          width: 86,
          text: '暗記モード（手のひらアイコン）で色付きテープをタップすると、半透明にめくれて答えを確認できます。',
          fontSize: 16,
          color: '#64748b',
        },
        {
          id: 'tb_sample_q1',
          x: 7,
          y: 21,
          width: 86,
          text: '1. すべての生物が共通して利用する「エネルギーの通貨」と呼ばれる物質',
          fontSize: 19,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a1',
          x: 11,
          y: 26,
          width: 65,
          text: '答え： アデノシン三リン酸（ATP）',
          fontSize: 23,
          color: '#dc2626',
        },
        {
          id: 'tb_sample_q2',
          x: 7,
          y: 36,
          width: 86,
          text: '2. 植物細胞で光エネルギーを使って有機物を合成する細胞小器官',
          fontSize: 19,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a2',
          x: 11,
          y: 41,
          width: 68,
          text: '答え： 葉緑体（二重膜・独自DNAをもつ）',
          fontSize: 23,
          color: '#0f172a',
        },
        {
          id: 'tb_sample_q3',
          x: 7,
          y: 51,
          width: 86,
          text: '3. 全国の藩を廃止し中央から府知事・県令を派遣した改革と実施年',
          fontSize: 19,
          color: '#1e293b',
        },
        {
          id: 'tb_sample_a3',
          x: 11,
          y: 56,
          width: 65,
          text: '答え： 廃藩置県（1871年）',
          fontSize: 23,
          color: '#2563eb',
        },
      ],
      tapes: [
        {
          id: 'tape_sample_1',
          x: 18,
          y: 25.4,
          width: 39,
          height: 4.2,
          color: 'red',
          isRevealed: false,
        },
        {
          id: 'tape_sample_2',
          x: 18,
          y: 40.4,
          width: 49,
          height: 4.2,
          color: 'yellow',
          isRevealed: false,
        },
        {
          id: 'tape_sample_3',
          x: 18,
          y: 55.4,
          width: 34,
          height: 4.2,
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
          x: 7,
          y: 7,
          width: 86,
          text: '2ページ目（自由演習ノート）\n上部のツールバーから「ペン」「蛍光ペン」「テキスト(T)」「マスキングテープ」を選んで自由に書き込めます。',
          fontSize: 18,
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

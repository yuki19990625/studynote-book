import type { MaskingTape, Notebook, NotebookPage } from '../types';
import { legacyTextBoxesToHtml } from '../utils/docHtmlHelper';
import { db } from './database';

const SEED_KEY = 'studynote_good_seeded_v5';
let seedPromise: Promise<void> | null = null;

const SAMPLE_PAGE1_HTML = [
  '<h1>細胞のエネルギーと歴史まとめ</h1>',
  '<p><span style="color: #64748b;">テキスト（T）でWordのように直接文章を入力し、覚えたい語句にマスキングテープを貼って暗記できます。</span></p>',
  '<h2>1. 生物基礎：エネルギーと光合成</h2>',
  '<ul>',
  '<li>すべての生物が共通して使うエネルギーの通貨： <span style="color: #dc2626; font-weight: 700;">アデノシン三リン酸（ATP）</span></li>',
  '<li>植物細胞で光エネルギーから有機物を合成する場： <span style="color: #0f172a; font-weight: 700;">葉緑体（二重膜構造）</span></li>',
  '</ul>',
  '<h2>2. 日本史：明治維新の改革</h2>',
  '<ol>',
  '<li>全国の藩を廃止し中央から府知事・県令を派遣： <span style="color: #2563eb; font-weight: 700;">廃藩置県（1871年）</span></li>',
  '<li>地価の3%を現金で納めさせた税制改革： <span style="color: #dc2626; font-weight: 700;">地租改正（1873年）</span></li>',
  '</ol>',
].join('');

const SAMPLE_PAGE1_TAPES: MaskingTape[] = [
  {
    id: 'tape_sample_1',
    x: 47.5,
    y: 13.39,
    width: 22.92,
    height: 2.26,
    color: 'red',
    isRevealed: false,
  },
  {
    id: 'tape_sample_2',
    x: 50.91,
    y: 16.07,
    width: 20.85,
    height: 2.26,
    color: 'yellow',
    isRevealed: false,
  },
  {
    id: 'tape_sample_3',
    x: 50.17,
    y: 21.44,
    width: 18.65,
    height: 2.26,
    color: 'blue',
    isRevealed: false,
  },
];

const SAMPLE_PAGE2_HTML = [
  '<h2>自由まとめページ</h2>',
  '<p>上部の「テキスト（T）」を選ぶと、このページ全体にそのまま文字を打ち込めます。</p>',
  '<ul>',
  '<li>見出し・太字・文字色・箇条書きリストに対応</li>',
  '<li>文字を選択してワンタップで<b>マスキングテープ（穴埋め）</b>を貼ることもできます</li>',
  '</ul>',
].join('');

/**
 * 初回起動時のサンプルノート作成、および既存ノートの旧 textBoxes → docHtml 自動移行を行う
 */
export function ensureSampleNotebook(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const count = await db.notebooks.count();
    if (count > 0) {
      if (localStorage.getItem(SEED_KEY) !== 'true') {
        const allPages = await db.pages.toArray();
        for (const p of allPages) {
          if (p.id === 'pg_welcome_1') {
            const hasDefaultSampleTapes = p.tapes.some((t) =>
              t.id.startsWith('tape_sample_'),
            );
            if (!p.docHtml || hasDefaultSampleTapes) {
              await db.pages.update(p.id, {
                docHtml: p.docHtml || SAMPLE_PAGE1_HTML,
                textBoxes: [],
                tapes: SAMPLE_PAGE1_TAPES,
              });
            }
          } else if (p.id === 'pg_welcome_2' && !p.docHtml) {
            await db.pages.update(p.id, {
              docHtml: SAMPLE_PAGE2_HTML,
              textBoxes: [],
            });
          } else if (!p.docHtml && p.textBoxes && p.textBoxes.length > 0) {
            await db.pages.update(p.id, {
              docHtml: legacyTextBoxesToHtml(p.textBoxes),
              textBoxes: [],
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
      defaultTemplate: 'ruled',
      createdAt: now - 1000,
      updatedAt: now,
    };

    const page1: NotebookPage = {
      id: 'pg_welcome_1',
      notebookId: sampleNotebook.id,
      order: 0,
      template: 'ruled',
      docHtml: SAMPLE_PAGE1_HTML,
      strokes: [],
      textBoxes: [],
      tapes: SAMPLE_PAGE1_TAPES,
      createdAt: now - 900,
      updatedAt: now - 900,
    };

    const page2: NotebookPage = {
      id: 'pg_welcome_2',
      notebookId: sampleNotebook.id,
      order: 1,
      template: 'grid',
      docHtml: SAMPLE_PAGE2_HTML,
      strokes: [],
      tapes: [],
      textBoxes: [],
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

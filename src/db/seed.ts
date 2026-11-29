import type { Note, ReviewItemState, Subject } from '../types';
import { buildReviewItemId } from '../utils/markdownParser';
import { db, syncNoteQuestionMemos } from './database';

const SEED_STORAGE_KEY = 'studynote_seeded_v1';

let seedPromise: Promise<void> | null = null;

function formatFutureDate(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 24 * 60 * 60 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${dd === '00' ? '01' : `${mm}-${dd}`}`;
}

function getFutureYmd(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 24 * 60 * 60 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * 初回起動時に日本語のデモ科目とサンプルノートを自動投入する
 */
export function ensureDemoSeedData(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    // formatFutureDate unused helper check回避のため getFutureYmd を使用
    void formatFutureDate;

    const existingCount = await db.subjects.count();
    if (existingCount > 0 || localStorage.getItem(SEED_STORAGE_KEY) === 'true') {
      if (existingCount > 0) {
        localStorage.setItem(SEED_STORAGE_KEY, 'true');
      }
      return;
    }

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const demoSubjects: Subject[] = [
      {
        id: 'subj_history_demo',
        name: '日本史探究（デモ）',
        color: '#4f46e5',
        examDate: getFutureYmd(14),
        createdAt: now - 3000,
      },
      {
        id: 'subj_biology_demo',
        name: '生物基礎（デモ）',
        color: '#059669',
        examDate: getFutureYmd(24),
        createdAt: now - 2000,
      },
    ];

    const noteMeiji: Note = {
      id: 'note_meiji_demo',
      subjectId: 'subj_history_demo',
      title: '明治維新と近代国家の成立（はじめてガイド）',
      tags: ['幕末・明治', '重要単元', '使い方サンプル'],
      createdAt: now - 2500,
      updatedAt: now - 1000,
      blocks: [
        {
          id: 'blk_meiji_md1',
          type: 'markdown',
          content: [
            '# 明治維新の重要ポイントまとめ',
            '上部の **「暗記モード（編集ロック）」** に切り替えると、色付きマスクやQ&Aをタップして赤シート感覚で暗記できます！',
            '',
            '## 1. インライン色別マスク（3色の使い分け）',
            '- **赤マスク（最重要語句）：** 15代将軍が政権を朝廷へ返上した ==[red]大政奉還== ののち、新政府は基本方針として ==五箇条の御誓文== を発布した。',
            '- **青マスク（数値・年号）：** 王政復古の大号令は ==[blue]1867年== 12月、全国の藩を廃止して府県を置いた廃藩置県は ==[blue]1871年== に断行された。',
            '- **緑マスク（人物・補足）：** 欧米へ派遣された ==[green]岩倉使節団== には、木戸孝允や ==[green]大久保利通== らが副使として参加した。',
            '',
            '[? 版籍奉還（知藩事の任命）と廃藩置県（県令の派遣）の違いを史料集p.148で確認する]',
          ].join('\n'),
        },
        {
          id: 'blk_meiji_qa1',
          type: 'toggle_qa',
          question: '版籍奉還と廃藩置県によって、旧藩主と中央政府の関係はどう変化したか？',
          answer:
            '1869年の **版籍奉還** では旧藩主をそのまま ==[green]知藩事== に任命したため地方支配が残ったが、1871年の **廃藩置県** では旧藩主を東京へ住まわせ、中央から ==[red]府知事・県令== を派遣して中央集権体制を確立した。',
          maskColor: 'red',
        },
        {
          id: 'blk_meiji_qa2',
          type: 'toggle_qa',
          question: '1873年の「地租改正」における課税基準・税率・納付方法の3点セットは？',
          answer:
            '1. 課税基準：収穫高ではなく **地価** を基準に設定\n2. 税率：地価の ==[blue]3%==（後に2.5%へ引き下げ）\n3. 納付方法：地主による ==[red]金納==（現金納付）',
          maskColor: 'blue',
        },
        {
          id: 'blk_meiji_table1',
          type: 'table',
          headers: ['改革・出来事', '年号', '中心人物・担当', '主な内容・意義'],
          rows: [
            [
              {
                id: 'c_r1_1',
                text: '版籍奉還',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'c_r1_2',
                text: '1869年',
                isMasked: true,
                maskColor: 'blue',
              },
              {
                id: 'c_r1_3',
                text: '薩長土肥の4藩主',
                isMasked: false,
                maskColor: 'green',
              },
              {
                id: 'c_r1_4',
                text: '土地（版）と人民（籍）を朝廷に返還',
                isMasked: false,
                maskColor: 'red',
              },
            ],
            [
              {
                id: 'c_r2_1',
                text: '廃藩置県',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'c_r2_2',
                text: '1871年',
                isMasked: true,
                maskColor: 'blue',
              },
              {
                id: 'c_r2_3',
                text: '御親兵を背景に断行',
                isMasked: true,
                maskColor: 'green',
              },
              {
                id: 'c_r2_4',
                text: '藩を廃止し中央から府知事・県令を派遣',
                isMasked: false,
                maskColor: 'red',
              },
            ],
            [
              {
                id: 'c_r3_1',
                text: '学制発布',
                isMasked: false,
                maskColor: 'red',
              },
              {
                id: 'c_r3_2',
                text: '1872年',
                isMasked: true,
                maskColor: 'blue',
              },
              {
                id: 'c_r3_3',
                text: '文部省',
                isMasked: false,
                maskColor: 'green',
              },
              {
                id: 'c_r3_4',
                text: '国民皆学を目指し全国に小学校を設置',
                isMasked: true,
                maskColor: 'red',
              },
            ],
            [
              {
                id: 'c_r4_1',
                text: '徴兵令',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'c_r4_2',
                text: '1873年',
                isMasked: true,
                maskColor: 'blue',
              },
              {
                id: 'c_r4_3',
                text: '大村益次郎・山県有朋',
                isMasked: true,
                maskColor: 'green',
              },
              {
                id: 'c_r4_4',
                text: '満20歳以上の男子に兵役の義務（血税一揆が発生）',
                isMasked: false,
                maskColor: 'red',
              },
            ],
          ],
        },
        {
          id: 'blk_meiji_md2',
          type: 'markdown',
          content: [
            '## 2. 便利なショートカットと機能メモ',
            '- 編集モードで語句を選択して **Ctrl/Cmd + M** を押すと即マスク化できます。',
            '- 暗記モードでは **Space** でフォーカス中のマスクを開閉、**1 / 2 / 3** キーで理解度（○ / △ / ✕）を即記録できます。',
            '[? 秩禄処分における金禄公債証書の支給条件もあとでまとめる]',
          ].join('\n'),
        },
      ],
    };

    const noteBio: Note = {
      id: 'note_bio_demo',
      subjectId: 'subj_biology_demo',
      title: '細胞の構造とエネルギー代謝（ATP）',
      tags: ['細胞小器官', '代謝', '定期テスト対策'],
      createdAt: now - 1800,
      updatedAt: now - 500,
      blocks: [
        {
          id: 'blk_bio_md1',
          type: 'markdown',
          content: [
            '# 細胞小器官とATPの役割',
            '## 1. エネルギーの通貨 ATP',
            '- すべての生物が共通して利用するエネルギー物質を ==[red]アデノシン三リン酸（ATP）== と呼ぶ。',
            '- アデノシンという物質に ==[blue]3個== のリン酸が結合しており、リン酸どうしの結合を ==[red]高エネルギーリン酸結合== という。',
            '- 光合成を行う原核生物の例として ==[green]シアノバクテリア==（ネンジュモなど）は頻出！',
            '',
            '[? 細胞内共生説の根拠（独自DNAと二重膜構造）を図説で確認する]',
          ].join('\n'),
        },
        {
          id: 'blk_bio_qa1',
          type: 'toggle_qa',
          question: '呼吸と光合成はそれぞれどの細胞小器官で行われるか？またそれぞれの共通構造は？',
          answer:
            '好気呼吸は ==[red]ミトコンドリア==、光合成は ==[green]葉緑体== で行われる。どちらも独自のDNAを持ち、==[blue]二重膜== に包まれているのが特徴。',
          maskColor: 'red',
        },
        {
          id: 'blk_bio_table1',
          type: 'table',
          headers: ['細胞小器官', '存在する細胞', '主な働き', '膜の構造'],
          rows: [
            [
              {
                id: 'bio_c1_1',
                text: 'ミトコンドリア',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'bio_c1_2',
                text: '動物・植物（真核細胞）',
                isMasked: false,
                maskColor: 'green',
              },
              {
                id: 'bio_c1_3',
                text: '呼吸により有機物からATPを合成',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'bio_c1_4',
                text: '二重膜',
                isMasked: true,
                maskColor: 'blue',
              },
            ],
            [
              {
                id: 'bio_c2_1',
                text: '葉緑体',
                isMasked: true,
                maskColor: 'green',
              },
              {
                id: 'bio_c2_2',
                text: '植物細胞・藻類',
                isMasked: true,
                maskColor: 'green',
              },
              {
                id: 'bio_c2_3',
                text: '光エネルギーで有機物を合成（光合成）',
                isMasked: true,
                maskColor: 'red',
              },
              {
                id: 'bio_c2_4',
                text: '二重膜',
                isMasked: true,
                maskColor: 'blue',
              },
            ],
          ],
        },
      ],
    };

    // 初回から「✕・△だけ隠す」や達成率バーがすぐ体験できるよう、一部のアイテムにサンプル評価を設定
    const initialReviews: ReviewItemState[] = [
      {
        itemId: buildReviewItemId(
          noteMeiji.id,
          'blk_meiji_md1',
          'inline:大政奉還#0',
        ),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'mastered',
        intervalDays: 7,
        nextReviewAt: now + 7 * dayMs,
        lastReviewedAt: now - 600,
      },
      {
        itemId: buildReviewItemId(
          noteMeiji.id,
          'blk_meiji_md1',
          'inline:五箇条の御誓文#0',
        ),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'fuzzy',
        intervalDays: 3,
        nextReviewAt: now + 3 * dayMs,
        lastReviewedAt: now - 500,
      },
      {
        itemId: buildReviewItemId(
          noteMeiji.id,
          'blk_meiji_md1',
          'inline:1871年#0',
        ),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'weak',
        intervalDays: 1,
        nextReviewAt: now - 2 * 60 * 60 * 1000, // 初回から「今日の復習」で出題される期限到来データ
        lastReviewedAt: now - dayMs,
      },
      {
        itemId: buildReviewItemId(noteMeiji.id, 'blk_meiji_qa1', 'qa'),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'weak',
        intervalDays: 1,
        nextReviewAt: now - 60 * 60 * 1000, // 期限到来データ
        lastReviewedAt: now - dayMs,
      },
      {
        itemId: buildReviewItemId(noteMeiji.id, 'blk_meiji_table1', 'cell:c_r1_1'),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'mastered',
        intervalDays: 7,
        nextReviewAt: now + 7 * dayMs,
        lastReviewedAt: now - 200,
      },
      {
        itemId: buildReviewItemId(noteMeiji.id, 'blk_meiji_table1', 'cell:c_r2_3'),
        noteId: noteMeiji.id,
        subjectId: noteMeiji.subjectId,
        mastery: 'fuzzy',
        intervalDays: 3,
        nextReviewAt: now + 3 * dayMs,
        lastReviewedAt: now - 100,
      },
    ];

    await db.transaction(
      'rw',
      [db.subjects, db.notes, db.reviewItems],
      async () => {
        await db.subjects.bulkPut(demoSubjects);
        await db.notes.bulkPut([noteMeiji, noteBio]);
        await db.reviewItems.bulkPut(initialReviews);
      },
    );

    await syncNoteQuestionMemos(noteMeiji);
    await syncNoteQuestionMemos(noteBio);

    localStorage.setItem(SEED_STORAGE_KEY, 'true');
  })();

  return seedPromise;
}

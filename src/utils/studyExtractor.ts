import type {
  Note,
  StudyQuestionItem,
  Subject,
} from '../types';
import {
  buildReviewItemId,
  parseMarkdownBlock,
  stripInlineMarkup,
  type InlineSegment,
} from './markdownParser';

function segmentsToPlainText(segments: InlineSegment[]): string {
  return segments
    .map((s) => {
      if (s.type === 'text' || s.type === 'bold') return s.text;
      if (s.type === 'mask') return s.answer;
      return '';
    })
    .join('');
}

/**
 * インラインマスクを含む1行から、特定のマスク位置だけを空欄化した前後文脈を生成する
 */
function buildInlineContext(
  segments: InlineSegment[],
  targetIndex: number,
): { before: string; after: string; promptText: string; ttsQuestion: string } {
  const beforeParts: string[] = [];
  const afterParts: string[] = [];

  segments.forEach((seg, idx) => {
    const txt =
      seg.type === 'text' || seg.type === 'bold'
        ? seg.text
        : seg.type === 'mask'
          ? seg.answer
          : '';
    if (idx < targetIndex) {
      beforeParts.push(txt);
    } else if (idx > targetIndex) {
      afterParts.push(txt);
    }
  });

  const before = beforeParts.join('').trimStart();
  const after = afterParts.join('').trimEnd();
  const promptText = `${before}【 ＿＿＿ 】${after}`.trim();
  const ttsQuestion = `${before}、空欄、${after}`
    .replace(/\s+/g, ' ')
    .trim();

  return { before, after, promptText, ttsQuestion };
}

/**
 * 単一ノートからすべての学習・出題アイテムを抽出する
 */
export function extractStudyQuestionsFromNote(
  note: Note,
  subject?: Subject,
): StudyQuestionItem[] {
  const subjectName = subject?.name ?? '未分類';
  const subjectColor = subject?.color ?? '#4f46e5';
  const results: StudyQuestionItem[] = [];

  for (const block of note.blocks) {
    if (block.type === 'markdown') {
      const parsedLines = parseMarkdownBlock(block.id, block.content);
      let currentSectionHeading = '';

      for (const line of parsedLines) {
        if (
          (line.kind === 'h1' || line.kind === 'h2' || line.kind === 'h3') &&
          line.rawHeadingText
        ) {
          currentSectionHeading = line.rawHeadingText;
        }

        line.segments.forEach((seg, segIdx) => {
          if (seg.type !== 'mask') return;
          const itemId = buildReviewItemId(note.id, block.id, seg.subId);
          const ctx = buildInlineContext(line.segments, segIdx);

          results.push({
            itemId,
            noteId: note.id,
            noteTitle: note.title || '無題のノート',
            subjectId: note.subjectId,
            subjectName,
            subjectColor,
            blockId: block.id,
            kind: 'inline',
            maskColor: seg.color,
            promptText: ctx.promptText,
            contextBefore: ctx.before,
            contextAfter: ctx.after,
            answerText: seg.answer,
            detailText: currentSectionHeading
              ? `見出し: ${currentSectionHeading}`
              : undefined,
            ttsQuestion: ctx.ttsQuestion || `${note.title}の穴埋め問題`,
            ttsAnswer: seg.answer,
          });
        });
      }
    } else if (block.type === 'toggle_qa') {
      const qaItemId = buildReviewItemId(note.id, block.id, 'qa');
      const cleanQuestion = stripInlineMarkup(block.question) || '（問題文未入力）';
      const cleanAnswer = stripInlineMarkup(block.answer) || '（解答未入力）';

      results.push({
        itemId: qaItemId,
        noteId: note.id,
        noteTitle: note.title || '無題のノート',
        subjectId: note.subjectId,
        subjectName,
        subjectColor,
        blockId: block.id,
        kind: 'toggle_qa',
        maskColor: block.maskColor,
        promptText: cleanQuestion,
        answerText: cleanAnswer,
        detailText: cleanAnswer,
        ttsQuestion: cleanQuestion,
        ttsAnswer: cleanAnswer,
      });

      // Q&Aの解説文中に含まれるインラインマスクも抽出
      const ansLines = parseMarkdownBlock(`${block.id}_ans`, block.answer);
      for (const line of ansLines) {
        line.segments.forEach((seg, segIdx) => {
          if (seg.type !== 'mask') return;
          const itemId = buildReviewItemId(
            note.id,
            block.id,
            `ans_${seg.subId}`,
          );
          const ctx = buildInlineContext(line.segments, segIdx);
          results.push({
            itemId,
            noteId: note.id,
            noteTitle: note.title || '無題のノート',
            subjectId: note.subjectId,
            subjectName,
            subjectColor,
            blockId: block.id,
            kind: 'inline',
            maskColor: seg.color,
            promptText: ctx.promptText,
            contextBefore: ctx.before,
            contextAfter: ctx.after,
            answerText: seg.answer,
            detailText: `関連Q&A: ${cleanQuestion}`,
            ttsQuestion: `${cleanQuestion} に関連して、${ctx.ttsQuestion}`,
            ttsAnswer: seg.answer,
          });
        });
      }
    } else if (block.type === 'table') {
      block.rows.forEach((row, rIdx) => {
        row.forEach((cell, cIdx) => {
          if (!cell.isMasked || cell.text.trim() === '') return;

          const itemId = buildReviewItemId(
            note.id,
            block.id,
            `cell:${cell.id}`,
          );
          const colHeader = block.headers[cIdx] || `列${cIdx + 1}`;

          // 行のキー情報（1列目、もし1列目自身が対象セルなら他の非空セルを参照）
          let rowKeyLabel = '';
          if (cIdx !== 0 && row[0]?.text.trim()) {
            rowKeyLabel = row[0].text.trim();
          } else {
            const otherTexts = row
              .filter((_, idx) => idx !== cIdx && row[idx]?.text.trim())
              .map((c) => c.text.trim())
              .slice(0, 2);
            rowKeyLabel =
              otherTexts.length > 0 ? otherTexts.join(' / ') : `${rIdx + 1}行目`;
          }

          const promptText = `「${rowKeyLabel}」における「${colHeader}」は？`;
          const rowSummary = row
            .map((c, idx) => `${block.headers[idx] || `列${idx + 1}`}: ${c.text}`)
            .join(' ｜ ');

          results.push({
            itemId,
            noteId: note.id,
            noteTitle: note.title || '無題のノート',
            subjectId: note.subjectId,
            subjectName,
            subjectColor,
            blockId: block.id,
            kind: 'table_cell',
            maskColor: cell.maskColor,
            promptText,
            answerText: cell.text.trim(),
            detailText: rowSummary,
            ttsQuestion: `${rowKeyLabel} における、${colHeader} は何ですか？`,
            ttsAnswer: cell.text.trim(),
          });
        });
      });
    } else if (block.type === 'media') {
      block.masks.forEach((mask, mIdx) => {
        const itemId = buildReviewItemId(note.id, block.id, `mask:${mask.id}`);
        const label = mask.label?.trim() || `図表マスク #${mIdx + 1}`;
        results.push({
          itemId,
          noteId: note.id,
          noteTitle: note.title || '無題のノート',
          subjectId: note.subjectId,
          subjectName,
          subjectColor,
          blockId: block.id,
          kind: 'media_mask',
          maskColor: mask.color,
          promptText: `${note.title} の図表マスク #${mIdx + 1}`,
          answerText: mask.label?.trim()
            ? mask.label.trim()
            : '（図表をめくって確認）',
          ttsQuestion: `${note.title} の図表マスク ${mIdx + 1}番の内容は何ですか？`,
          ttsAnswer: label,
          mediaPreview: {
            dataUrl: block.dataUrl,
            targetMask: mask,
            allMasks: block.masks,
          },
        });
      });
    }
  }

  void segmentsToPlainText;
  return results;
}

/**
 * 全ノートから条件に合致する学習問題アイテムを一括抽出する
 */
export function extractAllStudyQuestions(
  notes: Note[],
  subjects: Subject[],
): StudyQuestionItem[] {
  const subjectMap = new Map<string, Subject>();
  for (const s of subjects) subjectMap.set(s.id, s);

  const all: StudyQuestionItem[] = [];
  for (const note of notes) {
    all.push(...extractStudyQuestionsFromNote(note, subjectMap.get(note.subjectId)));
  }
  return all;
}

/**
 * 配列を Fisher-Yates アルゴリズムでシャッフルした新しい配列を返す
 */
export function shuffleItems<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

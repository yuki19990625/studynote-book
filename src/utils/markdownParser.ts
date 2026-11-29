import type {
  MaskColor,
  MemorizeItemDescriptor,
  Note,
  OutlineHeading,
} from '../types';

export type InlineSegment =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | {
      type: 'mask';
      color: MaskColor;
      answer: string;
      subId: string;
    }
  | {
      type: 'question_memo';
      text: string;
    };

export interface ParsedMarkdownLine {
  lineIndex: number;
  kind: 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'paragraph' | 'empty';
  numberLabel?: string;
  headingId?: string;
  rawHeadingText?: string;
  segments: InlineSegment[];
}

/**
 * ブロック内の一貫したインラインマスク subId を生成するため、
 * 同じ語句が同一ブロック内に複数回登場しても衝突しないカウンター付きトークナイザー
 */
export function tokenizeInlineContent(
  text: string,
  occurrenceCounter: Map<string, number>,
): InlineSegment[] {
  const segments: InlineSegment[] = [];
  // ==[red|blue|green]語句== / ==語句== / [? 調べる内容] / **太字**
  const tokenRegex =
    /==(?:\[(red|blue|green)\])?([^=\n]+?)==|\[\?\s*([^\]\n]+?)\]|\*\*([^*\n]+?)\*\*/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        text: text.slice(lastIndex, match.index),
      });
    }

    if (match[2] !== undefined) {
      const color = (match[1] as MaskColor | undefined) ?? 'red';
      const answer = match[2].trim();
      const normalizedKey = answer.toLowerCase();
      const count = occurrenceCounter.get(normalizedKey) ?? 0;
      occurrenceCounter.set(normalizedKey, count + 1);
      segments.push({
        type: 'mask',
        color,
        answer: match[2],
        subId: `inline:${normalizedKey}#${count}`,
      });
    } else if (match[3] !== undefined) {
      segments.push({
        type: 'question_memo',
        text: match[3].trim(),
      });
    } else if (match[4] !== undefined) {
      segments.push({
        type: 'bold',
        text: match[4],
      });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      text: text.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Markdown ブロック全文を行単位＋インライン要素に分解する
 */
export function parseMarkdownBlock(
  blockId: string,
  content: string,
): ParsedMarkdownLine[] {
  const lines = content.split(/\r?\n/);
  const occurrenceCounter = new Map<string, number>();

  return lines.map((rawLine, lineIndex) => {
    const trimmed = rawLine.trim();
    if (trimmed === '') {
      return {
        lineIndex,
        kind: 'empty',
        segments: [],
      };
    }

    if (rawLine.startsWith('### ')) {
      const body = rawLine.slice(4);
      return {
        lineIndex,
        kind: 'h3',
        headingId: `heading-${blockId}-${lineIndex}`,
        rawHeadingText: stripInlineMarkup(body),
        segments: tokenizeInlineContent(body, occurrenceCounter),
      };
    }

    if (rawLine.startsWith('## ')) {
      const body = rawLine.slice(3);
      return {
        lineIndex,
        kind: 'h2',
        headingId: `heading-${blockId}-${lineIndex}`,
        rawHeadingText: stripInlineMarkup(body),
        segments: tokenizeInlineContent(body, occurrenceCounter),
      };
    }

    if (rawLine.startsWith('# ')) {
      const body = rawLine.slice(2);
      return {
        lineIndex,
        kind: 'h1',
        headingId: `heading-${blockId}-${lineIndex}`,
        rawHeadingText: stripInlineMarkup(body),
        segments: tokenizeInlineContent(body, occurrenceCounter),
      };
    }

    const bulletMatch = /^\s*[-*]\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      return {
        lineIndex,
        kind: 'bullet',
        segments: tokenizeInlineContent(bulletMatch[1], occurrenceCounter),
      };
    }

    const numMatch = /^\s*(\d+\.)\s+(.*)$/.exec(rawLine);
    if (numMatch) {
      return {
        lineIndex,
        kind: 'numbered',
        numberLabel: numMatch[1],
        segments: tokenizeInlineContent(numMatch[2], occurrenceCounter),
      };
    }

    return {
      lineIndex,
      kind: 'paragraph',
      segments: tokenizeInlineContent(rawLine, occurrenceCounter),
    };
  });
}

/**
 * マークアップ記号を除去してプレーンテキストにする（目次・検索スニペット用）
 */
export function stripInlineMarkup(text: string): string {
  return text
    .replace(/==(?:\[(?:red|blue|green)\])?([^=\n]+?)==/g, '$1')
    .replace(/\[\?\s*([^\]\n]+?)\]/g, '？$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .trim();
}

/**
 * 暗記アイテムの itemId を生成する
 */
export function buildReviewItemId(
  noteId: string,
  blockId: string,
  subId: string,
): string {
  return `${noteId}::${blockId}::${subId}`;
}

/**
 * ノート内のすべての暗記アイテム（インライン穴埋め・トグルQ&A・表マスクセル）を画面順に抽出する
 */
export function extractNoteMemorizeItems(note: Note): MemorizeItemDescriptor[] {
  const items: MemorizeItemDescriptor[] = [];

  for (const block of note.blocks) {
    if (block.type === 'markdown') {
      const parsedLines = parseMarkdownBlock(block.id, block.content);
      for (const line of parsedLines) {
        for (const seg of line.segments) {
          if (seg.type === 'mask') {
            items.push({
              itemId: buildReviewItemId(note.id, block.id, seg.subId),
              blockId: block.id,
              kind: 'inline',
              label: seg.answer,
              color: seg.color,
            });
          }
        }
      }
    } else if (block.type === 'toggle_qa') {
      items.push({
        itemId: buildReviewItemId(note.id, block.id, 'qa'),
        blockId: block.id,
        kind: 'toggle_qa',
        label: block.question || 'トグルQ&A',
        color: block.maskColor,
      });
      // Q&A の解答欄にもインラインマスクが含まれている場合は抽出する
      const answerLines = parseMarkdownBlock(`${block.id}_ans`, block.answer);
      for (const line of answerLines) {
        for (const seg of line.segments) {
          if (seg.type === 'mask') {
            items.push({
              itemId: buildReviewItemId(note.id, block.id, `ans_${seg.subId}`),
              blockId: block.id,
              kind: 'inline',
              label: seg.answer,
              color: seg.color,
            });
          }
        }
      }
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        for (const cell of row) {
          if (cell.isMasked && cell.text.trim() !== '') {
            items.push({
              itemId: buildReviewItemId(note.id, block.id, `cell:${cell.id}`),
              blockId: block.id,
              kind: 'table_cell',
              label: cell.text,
              color: cell.maskColor,
            });
          }
        }
      }
    } else if (block.type === 'media') {
      block.masks.forEach((mask, mIdx) => {
        items.push({
          itemId: buildReviewItemId(note.id, block.id, `mask:${mask.id}`),
          blockId: block.id,
          kind: 'media_mask',
          label: mask.label?.trim() || `図表マスク ${mIdx + 1}`,
          color: mask.color,
        });
      });
    }
  }

  return items;
}

/**
 * ノート内の目次（見出し＋主要ブロック）を抽出する
 */
export function extractNoteOutline(note: Note): OutlineHeading[] {
  const headings: OutlineHeading[] = [];

  for (const block of note.blocks) {
    if (block.type === 'markdown') {
      const parsed = parseMarkdownBlock(block.id, block.content);
      for (const line of parsed) {
        if (
          (line.kind === 'h1' || line.kind === 'h2' || line.kind === 'h3') &&
          line.headingId &&
          line.rawHeadingText
        ) {
          headings.push({
            id: line.headingId,
            blockId: block.id,
            level: line.kind === 'h1' ? 1 : line.kind === 'h2' ? 2 : 3,
            text: line.rawHeadingText,
          });
        }
      }
    } else if (block.type === 'toggle_qa' && block.question.trim()) {
      headings.push({
        id: `block-${block.id}`,
        blockId: block.id,
        level: 3,
        text: `Q. ${stripInlineMarkup(block.question)}`,
      });
    } else if (block.type === 'table') {
      const titleLabel = block.headers.filter(Boolean).slice(0, 2).join('・');
      headings.push({
        id: `block-${block.id}`,
        blockId: block.id,
        level: 3,
        text: `表: ${titleLabel || '比較テーブル'}`,
      });
    } else if (block.type === 'media') {
      headings.push({
        id: `block-${block.id}`,
        blockId: block.id,
        level: 3,
        text: `図表・画像 (${block.masks.length}箇所マスク)`,
      });
    }
  }

  return headings;
}

/**
 * ノート内の `[? 調べる内容]` 付箋テキストと最初に出現する blockId を抽出する
 */
export function extractQuestionMemosWithBlock(
  note: Note,
): Array<{ text: string; blockId: string }> {
  const found: Array<{ text: string; blockId: string }> = [];
  const seen = new Set<string>();
  const memoRegex = /\[\?\s*([^\]\n]+?)\]/g;

  const scan = (src: string, blockId: string) => {
    let m: RegExpExecArray | null;
    memoRegex.lastIndex = 0;
    while ((m = memoRegex.exec(src)) !== null) {
      const text = m[1].trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        found.push({ text, blockId });
      }
    }
  };

  for (const block of note.blocks) {
    if (block.type === 'markdown') {
      scan(block.content, block.id);
    } else if (block.type === 'toggle_qa') {
      scan(block.question, block.id);
      scan(block.answer, block.id);
    }
  }

  return found;
}

/**
 * ノート内の `[? 調べる内容]` 付箋テキストを重複なしで抽出する
 */
export function extractQuestionMemoTexts(note: Note): string[] {
  return extractQuestionMemosWithBlock(note).map((item) => item.text);
}

/**
 * 全文検索用のノート内プレーンテキスト結合＆マッチスニペット生成
 */
export function searchNoteMatch(
  note: Note,
  rawQuery: string,
): { matched: boolean; snippet: string } {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { matched: true, snippet: '' };
  }

  if (note.title.toLowerCase().includes(query)) {
    return { matched: true, snippet: `タイトル一致: ${note.title}` };
  }

  const matchedTag = note.tags.find((t) => t.toLowerCase().includes(query));
  if (matchedTag) {
    return { matched: true, snippet: `タグ一致: #${matchedTag}` };
  }

  const textParts: string[] = [];
  for (const block of note.blocks) {
    if (block.type === 'markdown') {
      textParts.push(stripInlineMarkup(block.content));
    } else if (block.type === 'toggle_qa') {
      textParts.push(stripInlineMarkup(block.question));
      textParts.push(stripInlineMarkup(block.answer));
    } else if (block.type === 'table') {
      textParts.push(block.headers.join(' '));
      for (const row of block.rows) {
        textParts.push(row.map((c) => c.text).join(' '));
      }
    } else if (block.type === 'media') {
      for (const m of block.masks) {
        if (m.label) textParts.push(m.label);
      }
    }
  }

  const fullText = textParts.join(' / ');
  const lowerFull = fullText.toLowerCase();
  const idx = lowerFull.indexOf(query);
  if (idx === -1) {
    return { matched: false, snippet: '' };
  }

  const start = Math.max(0, idx - 22);
  const end = Math.min(fullText.length, idx + query.length + 34);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < fullText.length ? '…' : '';
  return {
    matched: true,
    snippet: `${prefix}${fullText.slice(start, end)}${suffix}`,
  };
}

export type MaskColor = 'red' | 'blue' | 'green';
export type MasteryLevel = 'unrated' | 'weak' | 'fuzzy' | 'mastered';

export interface Subject {
  id: string;
  name: string;
  color: string;
  examDate?: string; // YYYY-MM-DD
  createdAt: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface StrokeData {
  id: string;
  color: string;
  width: number;
  isEraser?: boolean;
  points: StrokePoint[];
}

export interface Note {
  id: string;
  subjectId: string;
  title: string;
  tags: string[];
  blocks: NoteBlock[];
  handwritingStrokes?: StrokeData[];
  updatedAt: number;
  createdAt: number;
}

export type NoteBlock =
  | { id: string; type: 'markdown'; content: string }
  | {
      id: string;
      type: 'toggle_qa';
      question: string;
      answer: string;
      maskColor: MaskColor;
    }
  | { id: string; type: 'table'; headers: string[]; rows: TableCell[][] }
  | {
      id: string;
      type: 'media';
      mimeType: string;
      dataUrl: string;
      masks: MediaMask[];
      strokes: StrokeData[];
    };

export interface TableCell {
  id: string;
  text: string;
  isMasked: boolean;
  maskColor: MaskColor;
}

export interface MediaMask {
  id: string;
  x: number; // 相対座標 0-100 (%)
  y: number;
  width: number;
  height: number;
  color: MaskColor;
  label?: string;
}

export interface ReviewItemState {
  itemId: string; // noteId + blockId + subId
  noteId: string;
  subjectId: string;
  mastery: MasteryLevel;
  intervalDays: number;
  nextReviewAt: number; // timestamp
  lastReviewedAt: number;
}

export interface QuestionMemo {
  id: string;
  noteId: string;
  subjectId: string;
  text: string;
  resolved: boolean;
  createdAt: number;
}

export interface TimerLapRecord {
  id: string;
  noteId?: string;
  label: string;
  durationSec: number;
  recordedAt: number;
}

/** 一括コントロールバーの色フィルター状態 */
export type ColorFilterMode = 'all' | 'red_only' | 'red_blue';

/** ノート内から抽出された暗記対象アイテム情報 */
export interface MemorizeItemDescriptor {
  itemId: string;
  blockId: string;
  kind: 'inline' | 'toggle_qa' | 'table_cell' | 'media_mask';
  label: string;
  color: MaskColor;
}

/** 手書きペンツールの共通設定 */
export interface HandwritingToolState {
  tool: 'pen' | 'eraser';
  color: string;
  width: number;
  palmRejection: boolean;
}

/** 目次（アウトライン）項目 */
export interface OutlineHeading {
  id: string;
  blockId: string;
  level: 1 | 2 | 3;
  text: string;
}

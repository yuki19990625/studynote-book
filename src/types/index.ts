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

/** メイン画面のビュー種別 */
export type ActiveAppView =
  | 'note'
  | 'today_review'
  | 'weak_sheet'
  | 'quiz'
  | 'audio_player'
  | 'heatmap'
  | 'question_list'
  | 'backup';

/** 内蔵タイマーの動作モード */
export type StudyTimerMode = 'pomodoro' | 'countdown' | 'stopwatch';

/** 全データJSONバックアップのファイル構造 */
export interface StudyNoteBackupFile {
  app: 'StudyNoteBook';
  version: number;
  exportedAt: number;
  data: {
    subjects: Subject[];
    notes: Note[];
    reviewItems: ReviewItemState[];
    questionMemos: QuestionMemo[];
    timerLapRecords: TimerLapRecord[];
  };
}

/** 忘却曲線（間隔反復）の評価グレード */
export type ReviewGrade = 'easy' | 'normal' | 'hard';

/** 演習・復習・音声読み上げ用に抽出された統一問題アイテム */
export interface StudyQuestionItem {
  itemId: string;
  noteId: string;
  noteTitle: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  blockId: string;
  kind: 'inline' | 'toggle_qa' | 'table_cell' | 'media_mask';
  maskColor: MaskColor;
  /** 画面表示用の問題文（インライン穴埋めは前後文脈付き） */
  promptText: string;
  /** インライン穴埋め用の前文脈・後文脈 */
  contextBefore?: string;
  contextAfter?: string;
  /** 正解テキスト */
  answerText: string;
  /** 補足・解説全文（トグルQ&Aや表の周辺情報） */
  detailText?: string;
  /** 音声読み上げ用の自然な問題文 */
  ttsQuestion: string;
  /** 音声読み上げ用の自然な答え文 */
  ttsAnswer: string;
  /** 画像マスク問題用の画像とマスク情報 */
  mediaPreview?: {
    dataUrl: string;
    targetMask: MediaMask;
    allMasks: MediaMask[];
  };
}

/** 目次（アウトライン）項目 */
export interface OutlineHeading {
  id: string;
  blockId: string;
  level: 1 | 2 | 3;
  text: string;
}

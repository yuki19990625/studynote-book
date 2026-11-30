export type PaperTemplate = 'blank' | 'ruled' | 'grid';
export type TapeColor = 'yellow' | 'red' | 'blue';
export type StampKind = 'circle' | 'cross';
export type ActiveTool =
  | 'view'
  | 'tape'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'stamp';

/** A4縦 (1 : √2) の固定論理キャンバス基準サイズ */
export const PAGE_BASE_WIDTH = 1000;
export const PAGE_BASE_HEIGHT = 1414;

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface Notebook {
  id: string;
  folderId: string | null;
  title: string;
  coverColor: string;
  defaultTemplate: PaperTemplate;
  createdAt: number;
  updatedAt: number;
}

export interface StrokePoint {
  x: number; // 0..1000 (PAGE_BASE_WIDTH 基準) ※旧 0..1 データも自動互換対応
  y: number; // 0..1414 (PAGE_BASE_HEIGHT 基準)
  pressure?: number;
}

export interface InkStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  width: number; // PAGE_BASE_WIDTH(1000) 基準の線幅
  points: StrokePoint[];
}

export interface MaskingTape {
  id: string;
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
  width: number; // 0..100 (%)
  height: number; // 0..100 (%)
  color: TapeColor;
  isRevealed?: boolean;
}

export interface TextBoxItem {
  id: string;
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
  width: number; // 0..100 (%)
  text: string;
  fontSize: number; // PAGE_BASE_WIDTH(1000) 基準のpxサイズ
  color: string;
}

export interface StampItem {
  id: string;
  kind: StampKind;
  x: number; // 中心X座標 0..100 (%)
  y: number; // 中心Y座標 0..100 (%)
  size: number; // シート幅に対する %
  color: string; // HEXカラー
}

export interface PdfTextItem {
  str: string;
  x: number; // PDFページ幅に対する % (0..100)
  y: number; // PDFページ高さに対する % (0..100)
  width: number; // PDFページ幅に対する % (0..100)
  height: number; // PDFページ高さに対する % (0..100)
  fontSizeCqw: number; // PDFページ幅に対するフォント高さ % (cqw)
  scaleX?: number; // 描画幅と一致させるための横スケール比
  angleDeg?: number; // 回転・縦書き角度（度）
  hasEOL?: boolean; // 行末改行フラグ
}

export interface NotebookPage {
  id: string;
  notebookId: string;
  order: number;
  template: PaperTemplate;
  backgroundDataUrl?: string;
  /** PDFページ本来の縦横比 (width / height) */
  backgroundAspectRatio?: number;
  /** PDFから抽出した透明テキスト選択レイヤー用データ */
  pdfTextItems?: PdfTextItem[];
  /** Word風フルページ文書HTML */
  docHtml?: string;
  strokes: InkStroke[];
  tapes: MaskingTape[];
  /** 旧バージョン互換用 */
  textBoxes: TextBoxItem[];
  /** ○・×採点スタンプ */
  stamps?: StampItem[];
  createdAt: number;
  updatedAt: number;
}

/** 印刷／PDF保存時のマスキングテープ表現モード */
export type TapePrintMode = 'blank_box' | 'revealed' | 'as_is';

export interface SimpleBackupFile {
  app: 'StudyNoteGood';
  version: 1;
  exportedAt: number;
  data: {
    folders: Folder[];
    notebooks: Notebook[];
    pages: NotebookPage[];
  };
}

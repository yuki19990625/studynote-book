export type PaperTemplate = 'blank' | 'ruled' | 'grid';
export type TapeColor = 'red' | 'blue' | 'green' | 'yellow';
export type ActiveTool =
  | 'view'
  | 'pen'
  | 'highlighter'
  | 'tape'
  | 'text'
  | 'eraser';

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
  x: number; // 0..1 正規化座標
  y: number; // 0..1 正規化座標
  pressure?: number;
}

export interface InkStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  width: number;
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
  fontSize: number;
  color: string;
}

export interface NotebookPage {
  id: string;
  notebookId: string;
  order: number;
  template: PaperTemplate;
  backgroundDataUrl?: string;
  strokes: InkStroke[];
  tapes: MaskingTape[];
  textBoxes: TextBoxItem[];
  createdAt: number;
  updatedAt: number;
}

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

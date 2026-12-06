import {
  ArrowLeft,
  ArrowRight,
  FileImage,
  FileText,
  Grid3X3,
  Loader2,
  Plus,
  Rows3,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { NotebookPage, PaperTemplate, PdfTextItem } from '../../types';
import { htmlToPlainText } from '../../utils/docHtmlHelper';
import {
  convertPdfToPages,
  loadImageFileWithAspect,
} from '../../utils/mediaLoader';
import {
  getPaperBackgroundStyle,
  isLandscapeSheet,
  resolveSheetAspectRatio,
} from './PageSheetCanvas';

export interface BackgroundPageImportInput {
  dataUrl: string;
  aspectRatio?: number;
  textItems?: PdfTextItem[];
}

interface PageThumbnailsDrawerProps {
  isOpen: boolean;
  pages: NotebookPage[];
  currentPageIndex: number;
  onClose: () => void;
  onSelectPage: (index: number) => void;
  onAddTemplatePage: (template: PaperTemplate) => Promise<void>;
  onAddBackgroundPages: (items: BackgroundPageImportInput[]) => Promise<void>;
  onMovePage: (index: number, delta: -1 | 1) => Promise<void>;
  onDeletePage: (pageId: string) => Promise<void>;
}

export function PageThumbnailsDrawer({
  isOpen,
  pages,
  currentPageIndex,
  onClose,
  onSelectPage,
  onAddTemplatePage,
  onAddBackgroundPages,
  onMovePage,
  onDeletePage,
}: PageThumbnailsDrawerProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [busyText, setBusyText] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleImportImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyText('画像をページへ追加しています…');
    try {
      const items: BackgroundPageImportInput[] = [];
      for (const f of Array.from(files)) {
        if (f.type.startsWith('image/')) {
          const loaded = await loadImageFileWithAspect(f);
          items.push({
            dataUrl: loaded.dataUrl,
            aspectRatio: loaded.aspectRatio,
          });
        }
      }
      if (items.length > 0) {
        await onAddBackgroundPages(items);
      }
    } catch (err) {
      console.error(err);
      alert('画像の読み込みに失敗しました。');
    } finally {
      setBusyText(null);
    }
  };

  const handleImportPdf = async (file: File | undefined) => {
    if (!file) return;
    setBusyText('PDFページを読み込んでいます…');
    try {
      const extractedPages = await convertPdfToPages(file, (curr, total) => {
        setBusyText(`PDF変換中 (${curr} / ${total} ページ)…`);
      });
      if (extractedPages.length > 0) {
        await onAddBackgroundPages(extractedPages);
      }
    } catch (err) {
      console.error(err);
      alert('PDFの読み込みに失敗しました。');
    } finally {
      setBusyText(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-start">
      <div className="bg-slate-50 w-full max-w-2xl h-full shadow-2xl border-r border-slate-200 flex flex-col">
        {/* ドロワーヘッダー */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              ページ一覧（全 {pages.length} ページ）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="ページ一覧を閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ページ追加ツールバー */}
        <div className="px-5 py-3 bg-white border-b border-slate-200/80 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium mr-1">ページ追加:</span>
          <button
            type="button"
            disabled={!!busyText}
            onClick={() => void onAddTemplatePage('blank')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <Plus className="w-3 h-3 -ml-0.5" />
            白紙
          </button>
          <button
            type="button"
            disabled={!!busyText}
            onClick={() => void onAddTemplatePage('ruled')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
          >
            <Rows3 className="w-3.5 h-3.5" />
            <Plus className="w-3 h-3 -ml-0.5" />
            罫線
          </button>
          <button
            type="button"
            disabled={!!busyText}
            onClick={() => void onAddTemplatePage('grid')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <Plus className="w-3 h-3 -ml-0.5" />
            方眼
          </button>

          <button
            type="button"
            disabled={!!busyText}
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold cursor-pointer"
          >
            <FileImage className="w-3.5 h-3.5" />
            画像追加
          </button>

          <button
            type="button"
            disabled={!!busyText}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF追加
          </button>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleImportImages(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              void handleImportPdf(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {busyText && (
          <div className="px-5 py-2.5 bg-indigo-50 border-b border-indigo-100 text-xs text-indigo-800 font-medium flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>{busyText}</span>
          </div>
        )}

        {/* サムネイルグリッド */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
            {pages.map((p, idx) => {
              const isCurrent = idx === currentPageIndex;
              const isLandscape = isLandscapeSheet(p);
              const thumbAspect = resolveSheetAspectRatio(p);
              return (
                <div key={p.id} className="space-y-2">
                  <div
                    onClick={() => {
                      onSelectPage(idx);
                      onClose();
                    }}
                    className="relative aspect-[210/250] rounded-xl bg-slate-200/45 p-1.5 flex items-center justify-center cursor-pointer"
                  >
                    <div
                      style={{
                        ...getPaperBackgroundStyle(p.template),
                        aspectRatio: String(thumbAspect),
                      }}
                      className={`relative rounded-lg overflow-hidden border-2 transition-all shadow-xs ${
                        isLandscape ? 'w-full max-h-full' : 'h-full max-w-full'
                      } ${
                        isCurrent
                          ? 'border-sky-500 ring-2 ring-sky-500/25'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {p.backgroundDataUrl && (
                        <img
                          src={p.backgroundDataUrl}
                          alt={`ページ ${idx + 1}`}
                          className="w-full h-full object-contain bg-white"
                        />
                      )}
                      {!p.backgroundDataUrl &&
                        (p.docHtml || p.textBoxes.length > 0) && (
                          <div className="p-2.5 text-[8px] text-slate-500 line-clamp-6 leading-tight whitespace-pre-line pointer-events-none">
                            {htmlToPlainText(p.docHtml) ||
                              p.textBoxes.map((t) => t.text).join('\n')}
                          </div>
                        )}
                      {p.tapes.length > 0 && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-bold">
                          テープ {p.tapes.length}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-1 text-xs text-slate-600">
                    <span className="font-bold">{idx + 1} ページ</span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void onMovePage(idx, -1)}
                        title="前へ移動"
                        className="p-1.5 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pages.length - 1}
                        onClick={() => void onMovePage(idx, 1)}
                        title="後ろへ移動"
                        className="p-1.5 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {pages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void onDeletePage(p.id)}
                          title="このページを削除"
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 右側の背景クリックで閉じる */}
      <div className="flex-1" onClick={onClose} />
    </div>
  );
}

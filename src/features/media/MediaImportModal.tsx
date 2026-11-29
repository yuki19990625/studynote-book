import {
  CheckSquare,
  FileImage,
  FileText,
  Loader2,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MediaMask } from '../../types';
import {
  generateSampleDiagramData,
  loadImageFileAsDataUrl,
  openPdfForImport,
  type LoadedPdfSession,
} from '../../utils/mediaLoader';

export interface ImportedMediaPayload {
  mimeType: string;
  dataUrl: string;
  masks?: MediaMask[];
}

interface MediaImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportMediaList: (items: ImportedMediaPayload[]) => void;
}

export function MediaImportModal({
  isOpen,
  onClose,
  onImportMediaList,
}: MediaImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [pdfSession, setPdfSession] = useState<LoadedPdfSession | null>(null);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);

  useEffect(() => {
    if (!isOpen) {
      pdfSession?.destroy();
      setPdfSession(null);
      setSelectedPages([]);
      setStatusMessage(null);
      setErrorMessage(null);
      setIsBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);

    const files = Array.from(fileList);
    const pdfFile = files.find(
      (f) =>
        f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );

    // PDFが含まれている場合はPDFページ選択ステップを表示
    if (pdfFile) {
      setIsBusy(true);
      setStatusMessage('PDFページを解析しています（完全ローカル処理）…');
      try {
        pdfSession?.destroy();
        const session = await openPdfForImport(pdfFile);
        setPdfSession(session);
        setSelectedPages(
          Array.from({ length: session.pageCount }, (_, i) => i + 1),
        );
        setStatusMessage(null);
      } catch (err) {
        console.error('[PDF Import Error]', err);
        setErrorMessage(
          err instanceof Error
            ? `PDFの読み込みに失敗しました: ${err.message}`
            : 'PDFの読み込みに失敗しました。',
        );
        setStatusMessage(null);
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // 画像ファイル（PNG / JPG / WebP）の取り込み
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setErrorMessage(
        '対応している形式は PNG / JPG / WebP 画像または PDF ファイルです。',
      );
      return;
    }

    setIsBusy(true);
    setStatusMessage('画像を最適化してノートに取り込んでいます…');
    try {
      const imported: ImportedMediaPayload[] = [];
      for (const imgFile of imageFiles) {
        const res = await loadImageFileAsDataUrl(imgFile);
        imported.push(res);
      }
      onImportMediaList(imported);
      onClose();
    } catch (err) {
      console.error('[Image Import Error]', err);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : '画像の読み込み中にエラーが発生しました。',
      );
    } finally {
      setIsBusy(false);
      setStatusMessage(null);
    }
  };

  const togglePageNumber = (pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b),
    );
  };

  const handleImportPdfPages = async (targetPages: number[]) => {
    if (!pdfSession || targetPages.length === 0) return;
    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(
      `PDFページを高精細画像へ変換しています (0 / ${targetPages.length})…`,
    );

    try {
      const rendered = await pdfSession.renderPagesHighRes(
        targetPages,
        (done, total) => {
          setStatusMessage(
            `PDFページを高精細画像へ変換しています (${done} / ${total})…`,
          );
        },
      );
      onImportMediaList(
        rendered.map((p) => ({
          mimeType: p.mimeType,
          dataUrl: p.dataUrl,
        })),
      );
      onClose();
    } catch (err) {
      console.error('[PDF Render Error]', err);
      setErrorMessage('PDFページの画像変換に失敗しました。');
    } finally {
      setIsBusy(false);
      setStatusMessage(null);
    }
  };

  const handleInsertSampleDiagram = () => {
    const sample = generateSampleDiagramData();
    onImportMediaList([sample]);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* ヘッダー */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              画像・PDF図表をノートに取り込む
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              外部サーバーへ送信せず、端末内（オフライン対応）で画像化してマスク・手書き対象にします
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* コンテンツ */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMessage && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 font-medium">
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-4 py-3 text-xs text-indigo-800 font-medium flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {!pdfSession ? (
            <>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFilesSelected(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-2xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/40 hover:bg-indigo-50/80 p-8 text-center space-y-3 transition-colors cursor-pointer"
              >
                <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-xs">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800">
                    クリックしてファイルを選択、またはここにドロップ
                  </p>
                  <p className="text-xs text-slate-500">
                    対応形式：PNG / JPG / WebP 画像、または PDF プリント・資料
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200">
                    <FileImage className="w-3.5 h-3.5 text-emerald-600" />
                    図表・写真
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200">
                    <FileText className="w-3.5 h-3.5 text-rose-600" />
                    PDFプリント（ページ選択可）
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                  multiple
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-800">
                    手元にファイルがない場合：サンプル図解で試す
                  </div>
                  <div className="text-[11px] text-slate-500">
                    色別マスク付きの「植物細胞のつくり」イラストを挿入して操作を体験できます
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleInsertSampleDiagram}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  サンプル図解を挿入
                </button>
              </div>
            </>
          ) : (
            /* PDFページ選択UI */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
                <div className="font-bold text-slate-800 truncate max-w-xs">
                  {pdfSession.fileName}（全 {pdfSession.pageCount} ページ）
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setSelectedPages(
                        Array.from(
                          { length: pdfSession.pageCount },
                          (_, i) => i + 1,
                        ),
                      )
                    }
                    className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                  >
                    全選択
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setSelectedPages([])}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    全解除
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      pdfSession.destroy();
                      setPdfSession(null);
                      setSelectedPages([]);
                    }}
                    className="text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    別のファイルを選ぶ
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pdfSession.thumbnails.map((thumb) => {
                  const checked = selectedPages.includes(thumb.pageNumber);
                  return (
                    <button
                      key={thumb.pageNumber}
                      type="button"
                      disabled={isBusy}
                      onClick={() => togglePageNumber(thumb.pageNumber)}
                      className={`group rounded-xl border p-2 text-left transition-all cursor-pointer ${
                        checked
                          ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="aspect-[3/4] bg-slate-100 rounded-lg overflow-hidden mb-2 flex items-center justify-center border border-slate-200/70">
                        <img
                          src={thumb.thumbDataUrl}
                          alt={`ページ ${thumb.pageNumber}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs px-0.5">
                        <span className="font-semibold text-slate-800">
                          ページ {thumb.pageNumber}
                        </span>
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* フッター（PDF選択時） */}
        {pdfSession && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void handleImportPdfPages(
                  Array.from({ length: pdfSession.pageCount }, (_, i) => i + 1),
                )
              }
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              全 {pdfSession.pageCount} ページを一括追加
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={isBusy || selectedPages.length === 0}
                onClick={() => void handleImportPdfPages(selectedPages)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold shadow-xs cursor-pointer disabled:cursor-not-allowed"
              >
                選択した {selectedPages.length} ページを追加
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

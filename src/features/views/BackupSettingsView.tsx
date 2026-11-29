import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDriveDownload,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  buildFullBackupObject,
  parseAndValidateBackupJson,
  restoreBackupToDb,
  type ImportBackupMode,
  type ImportSummary,
} from '../../db/backupService';

interface BackupSettingsViewProps {
  counts: {
    subjects: number;
    notes: number;
    reviewItems: number;
    questionMemos: number;
    timerLaps: number;
  };
}

export function BackupSettingsView({ counts }: BackupSettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<ImportBackupMode>('merge');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    title: string;
    detail: string;
  } | null>(null);

  const handleExportJson = async () => {
    setErrorText(null);
    setSuccessInfo(null);
    setIsProcessing(true);
    try {
      const backupObj = await buildFullBackupObject();
      const jsonStr = JSON.stringify(backupObj, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      const fileName = `studynote-backup-${stamp}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setSuccessInfo({
        title: 'JSONバックアップをエクスポートしました',
        detail: `ファイル名: ${fileName}（科目 ${backupObj.data.subjects.length}件 / ノート ${backupObj.data.notes.length}件 / 復習履歴 ${backupObj.data.reviewItems.length}件）`,
      });
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'バックアップデータの書き出しに失敗しました。',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorText(null);
    setSuccessInfo(null);
    setIsProcessing(true);

    try {
      const rawText = await file.text();
      const validated = parseAndValidateBackupJson(rawText);
      const summary: ImportSummary = await restoreBackupToDb(
        validated,
        importMode,
      );

      const modeLabel =
        importMode === 'overwrite' ? 'すべて上書き復元' : '既存データへマージ';
      setSuccessInfo({
        title: `バックアップからの復元が完了しました（${modeLabel}）`,
        detail: `科目 ${summary.subjectsCount}件・ノート ${summary.notesCount}件・復習状態 ${summary.reviewItemsCount}件・？付箋 ${summary.questionMemosCount}件・タイマー履歴 ${summary.timerLapRecordsCount}件 を取り込みました。`,
      });
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'バックアップファイルの読み込み中にエラーが発生しました。',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* ヘッダー＆現在データ件数 */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              JSONバックアップ／復元（PC ⇔ iPad データ移行）
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              すべてのデータ（画像・PDF図表・手書きストローク・復習間隔・付箋・タイマー履歴）を1つのJSONファイルで保存・移行できます。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 text-center text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-slate-500 font-medium">科目フォルダ</div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {counts.subjects}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-slate-500 font-medium">ノート数</div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {counts.notes}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-slate-500 font-medium">復習記録</div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {counts.reviewItems}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-slate-500 font-medium">？付箋メモ</div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {counts.questionMemos}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 col-span-2 sm:col-span-1">
            <div className="text-slate-500 font-medium">タイマー履歴</div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {counts.timerLaps}
            </div>
          </div>
        </div>
      </section>

      {/* エラー通知 / 完了通知 */}
      {errorText && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-300 p-4 flex items-start gap-3 text-xs text-rose-800"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold text-sm text-rose-900">
              インポートエラー
            </div>
            <p className="leading-relaxed font-medium">{errorText}</p>
          </div>
        </div>
      )}

      {successInfo && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 flex items-start gap-3 text-xs text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold text-sm">{successInfo.title}</div>
            <p className="leading-relaxed">{successInfo.detail}</p>
          </div>
        </div>
      )}

      {/* 1. エクスポート */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <HardDriveDownload className="w-4 h-4 text-indigo-600" />
          <span>1. 全データを JSON ファイルへ書き出す（エクスポート）</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          PCで作成したノートを AirDrop・iCloud Drive・Google Drive 等経由で iPad へ送る場合や、定期バックアップとして保存する場合にご利用ください。
        </p>
        <button
          type="button"
          disabled={isProcessing}
          onClick={() => void handleExportJson()}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold shadow-sm cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>JSONバックアップファイルをダウンロード</span>
        </button>
      </section>

      {/* 2. インポート（復元・マージ） */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <RefreshCw className="w-4 h-4 text-emerald-600" />
          <span>2. JSON バックアップファイルから復元（インポート）</span>
        </div>

        {/* モード選択ラジオカード */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <button
            type="button"
            onClick={() => setImportMode('merge')}
            className={`text-left rounded-xl border-2 p-3.5 space-y-1 cursor-pointer transition-all ${
              importMode === 'merge'
                ? 'border-indigo-600 bg-indigo-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="font-extrabold text-slate-900 flex items-center justify-between">
              <span>既存データへマージ（推奨）</span>
              <span
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                  importMode === 'merge'
                    ? 'border-indigo-600'
                    : 'border-slate-300'
                }`}
              >
                {importMode === 'merge' && (
                  <span className="w-2 h-2 rounded-full bg-indigo-600" />
                )}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              いま端末にある別ノートを残したまま統合します。同じIDのノート・復習記録は新しい日時の方を優先します。
            </p>
          </button>

          <button
            type="button"
            onClick={() => setImportMode('overwrite')}
            className={`text-left rounded-xl border-2 p-3.5 space-y-1 cursor-pointer transition-all ${
              importMode === 'overwrite'
                ? 'border-rose-600 bg-rose-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="font-extrabold text-slate-900 flex items-center justify-between">
              <span>すべて上書き（完全置き換え）</span>
              <span
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                  importMode === 'overwrite'
                    ? 'border-rose-600'
                    : 'border-slate-300'
                }`}
              >
                {importMode === 'overwrite' && (
                  <span className="w-2 h-2 rounded-full bg-rose-600" />
                )}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              この端末の既存データを一度消去し、バックアップJSONの内容と完全に一致させます。
            </p>
          </button>
        </div>

        {/* ファイル選択エリア */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            void handleImportFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/70 hover:bg-indigo-50/40 p-6 text-center space-y-2 transition-colors cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-indigo-600 flex items-center justify-center mx-auto shadow-2xs">
            <Upload className="w-5 h-5" />
          </div>
          <div className="text-xs font-bold text-slate-800">
            クリックして JSON ファイルを選択、またはここにドロップして復元実行
          </div>
          <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
            <FileJson className="w-3.5 h-3.5" />
            <span>選択中モード：{importMode === 'merge' ? '既存データへマージ' : 'すべて上書き'}</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              void handleImportFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>
      </section>
    </div>
  );
}

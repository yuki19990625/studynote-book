import { BookOpen, CheckCircle2, Laptop, Tablet } from 'lucide-react';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              StudyNote Book
            </h1>
            <p className="text-sm text-slate-500">
              完全ローカル・オフライン対応 学習ノート＆暗記帳
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-4 space-y-2">
          <div className="flex items-center gap-2 text-indigo-700 font-medium text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>プロジェクト初期構築・PWA基盤の準備が完了しました</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            React + TypeScript + Vite + Tailwind CSS + Dexie + PDF.js + PWA の開発基盤が稼働しています。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <Laptop className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>PCでの高速ノート作成・整理</span>
          </div>
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <Tablet className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>iPadでのタップ暗記・手書き復習</span>
          </div>
        </div>
      </div>
    </div>
  );
}

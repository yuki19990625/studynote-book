import {
  Bell,
  BookmarkCheck,
  Clock,
  Flame,
  Hourglass,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { StudyTimerMode, TimerLapRecord } from '../../types';
import {
  formatTimerDisplay,
  type StudyTimerController,
} from './useStudyTimer';

interface TimerPanelProps {
  timer: StudyTimerController;
  currentNoteId?: string;
  currentNoteTitle?: string;
  lapRecords: TimerLapRecord[];
}

export function TimerPanelSection({
  timer,
  currentNoteId,
  currentNoteTitle,
  lapRecords,
}: TimerPanelProps) {
  const [lapSavedFeedback, setLapSavedFeedback] = useState(false);

  const displayTime =
    timer.mode === 'stopwatch'
      ? formatTimerDisplay(timer.elapsedSec)
      : formatTimerDisplay(timer.remainingSec);

  const handleSaveLap = async () => {
    const saved = await timer.saveStopwatchLap(currentNoteId, currentNoteTitle);
    if (saved) {
      setLapSavedFeedback(true);
      window.setTimeout(() => setLapSavedFeedback(false), 2200);
    }
  };

  return (
    <section className="rounded-2xl bg-slate-900 text-white p-3.5 space-y-3">
      {/* モード切替タブ */}
      <div className="grid grid-cols-3 gap-1 bg-slate-800 p-0.5 rounded-lg text-[11px]">
        {(
          [
            { id: 'pomodoro', label: 'ポモドーロ' },
            { id: 'countdown', label: '試験計測' },
            { id: 'stopwatch', label: '周回計測' },
          ] as Array<{ id: StudyTimerMode; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => timer.switchMode(tab.id)}
            className={`py-1 rounded-md font-bold transition-colors cursor-pointer ${
              timer.mode === tab.id
                ? 'bg-indigo-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* メイン時刻表示 ＆ 再生/一時停止/リセット */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div>
          <div className="text-[10px] font-semibold text-indigo-300">
            {timer.mode === 'pomodoro'
              ? timer.pomodoroPhase === 'work'
                ? `集中タイム (${timer.workMinutes}分)`
                : `休憩タイム (${timer.breakMinutes}分)`
              : timer.mode === 'countdown'
                ? '残り試験時間'
                : '1周の経過タイム'}
          </div>
          <div className="text-2xl font-extrabold tracking-tight tabular-nums font-mono">
            {displayTime}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={timer.toggleStartPause}
            aria-label={timer.isRunning ? 'タイマーを一時停止' : 'タイマーを開始'}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              timer.isRunning
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                : 'bg-indigo-500 hover:bg-indigo-400 text-white'
            }`}
          >
            {timer.isRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                停止
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                開始
              </>
            )}
          </button>

          <button
            type="button"
            onClick={timer.resetTimer}
            title="リセット"
            aria-label="タイマーをリセット"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 各モード別の詳細設定・周回保存 */}
      {timer.mode === 'pomodoro' && (
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-[11px]">
          <label className="flex items-center justify-between bg-slate-800/80 rounded-lg px-2 py-1">
            <span className="text-slate-400">集中(分)</span>
            <input
              type="number"
              min={1}
              max={120}
              value={timer.workMinutes}
              onChange={(e) =>
                timer.updatePomodoroConfig(
                  Number(e.target.value) || 25,
                  timer.breakMinutes,
                )
              }
              className="w-11 text-right bg-transparent font-bold text-white focus:outline-none"
            />
          </label>
          <label className="flex items-center justify-between bg-slate-800/80 rounded-lg px-2 py-1">
            <span className="text-slate-400">休憩(分)</span>
            <input
              type="number"
              min={1}
              max={60}
              value={timer.breakMinutes}
              onChange={(e) =>
                timer.updatePomodoroConfig(
                  timer.workMinutes,
                  Number(e.target.value) || 5,
                )
              }
              className="w-11 text-right bg-transparent font-bold text-white focus:outline-none"
            />
          </label>
        </div>
      )}

      {timer.mode === 'countdown' && (
        <div className="space-y-1.5 pt-2 border-t border-slate-800 text-[11px]">
          <div className="flex items-center justify-between gap-1">
            {[10, 30, 60, 90].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => timer.updateCountdownMinutes(m)}
                className={`flex-1 py-1 rounded font-semibold cursor-pointer ${
                  timer.countdownMinutes === m
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {m}分
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between bg-slate-800/80 rounded-lg px-2.5 py-1">
            <span className="text-slate-400">任意の試験時間（分）</span>
            <input
              type="number"
              min={1}
              max={240}
              value={timer.countdownMinutes}
              onChange={(e) =>
                timer.updateCountdownMinutes(Number(e.target.value) || 60)
              }
              className="w-14 text-right bg-transparent font-bold text-white focus:outline-none"
            />
          </label>
        </div>
      )}

      {timer.mode === 'stopwatch' && (
        <div className="space-y-2 pt-2 border-t border-slate-800 text-[11px]">
          <button
            type="button"
            disabled={timer.elapsedSec === 0}
            onClick={() => void handleSaveLap()}
            className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>
              {lapSavedFeedback
                ? '周回タイムを履歴に保存しました！'
                : 'この周回タイムを記録保存'}
            </span>
          </button>

          {lapRecords.length > 0 && (
            <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
              {lapRecords.slice(0, 8).map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-1.5 bg-slate-800/80 rounded px-2 py-1 text-[10px]"
                >
                  <span className="truncate text-slate-300">{rec.label}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-bold text-emerald-300">
                      {formatTimerDisplay(rec.durationSec)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void timer.deleteLapRecord(rec.id)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      aria-label="履歴を削除"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * トップヘッダー常駐のコンパクトタイマーピル（クリックでポップオーバー操作可能）
 */
export function HeaderTimerPill({
  timer,
  currentNoteId,
  currentNoteTitle,
  lapRecords,
}: TimerPanelProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);

  const displayTime =
    timer.mode === 'stopwatch'
      ? formatTimerDisplay(timer.elapsedSec)
      : formatTimerDisplay(timer.remainingSec);

  const ModeIcon =
    timer.mode === 'pomodoro'
      ? Flame
      : timer.mode === 'countdown'
        ? Hourglass
        : Timer;

  return (
    <div className="relative shrink-0 no-print">
      <div
        className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-bold transition-colors ${
          timer.isRunning
            ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
            : 'bg-slate-100 border-slate-200 text-slate-700'
        }`}
      >
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          title="内蔵タイマー設定を開く"
          className="inline-flex items-center gap-1 px-1 cursor-pointer"
        >
          <ModeIcon
            className={`w-3.5 h-3.5 ${
              timer.isRunning ? 'text-indigo-600' : 'text-slate-500'
            }`}
          />
          <span className="font-mono tabular-nums">{displayTime}</span>
        </button>

        <button
          type="button"
          onClick={timer.toggleStartPause}
          title={timer.isRunning ? '一時停止' : 'タイマー開始'}
          aria-label={timer.isRunning ? '一時停止' : 'タイマー開始'}
          className={`p-1 rounded-md cursor-pointer ${
            timer.isRunning
              ? 'bg-amber-400/90 text-slate-950 hover:bg-amber-400'
              : 'bg-white text-indigo-600 hover:bg-indigo-50 border border-slate-200'
          }`}
        >
          {timer.isRunning ? (
            <Pause className="w-3 h-3" />
          ) : (
            <Play className="w-3 h-3" />
          )}
        </button>
      </div>

      {popoverOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setPopoverOpen(false)}
          />
          <div className="absolute right-0 mt-2 w-76 z-40 shadow-2xl rounded-2xl overflow-hidden border border-slate-700">
            <TimerPanelSection
              timer={timer}
              currentNoteId={currentNoteId}
              currentNoteTitle={currentNoteTitle}
              lapRecords={lapRecords}
            />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * タイマー終了時のアラート通知バナー
 */
export function TimerAlertBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (!message) return null;

  return (
    <div className="bg-amber-500 text-slate-950 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-extrabold shadow-sm z-30 no-print">
      <div className="flex items-center gap-2">
        <Bell className="w-4 h-4 shrink-0 animate-bounce" />
        <Clock className="w-4 h-4 shrink-0 hidden sm:inline" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="p-1 rounded-lg bg-black/10 hover:bg-black/20 cursor-pointer shrink-0"
        aria-label="アラートを閉じる"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

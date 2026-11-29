import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../../db/database';
import type { StudyTimerMode, TimerLapRecord } from '../../types';

export type PomodoroPhase = 'work' | 'break';

export interface StudyTimerController {
  mode: StudyTimerMode;
  isRunning: boolean;
  pomodoroPhase: PomodoroPhase;
  workMinutes: number;
  breakMinutes: number;
  countdownMinutes: number;
  remainingSec: number;
  elapsedSec: number;
  alertMessage: string | null;
  dismissAlert: () => void;
  switchMode: (nextMode: StudyTimerMode) => void;
  toggleStartPause: () => void;
  resetTimer: () => void;
  updatePomodoroConfig: (workMin: number, breakMin: number) => void;
  updateCountdownMinutes: (minutes: number) => void;
  setCustomCountdownSeconds: (seconds: number) => void;
  saveStopwatchLap: (noteId?: string, customLabel?: string) => Promise<TimerLapRecord | null>;
  deleteLapRecord: (lapId: string) => Promise<void>;
}

/**
 * タイマー終了時に優しい通知チャイム音を鳴らす（オフライン・外部音源不要）
 */
function playTimerChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(
        0.12,
        ctx.currentTime + idx * 0.14 + 0.03,
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        ctx.currentTime + idx * 0.14 + 0.35,
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch {
    // 音声自動再生制限時はサイレントフォールバック（画面アラートは常時表示）
  }
}

export function formatTimerDisplay(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useStudyTimer(defaultNoteTitle?: string): StudyTimerController {
  const [mode, setMode] = useState<StudyTimerMode>('pomodoro');
  const [isRunning, setIsRunning] = useState(false);

  // ポモドーロ設定（デフォルト 25分集中 + 5分休憩）
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>('work');
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);

  // カウントダウン設定（デフォルト 60分試験）
  const [countdownMinutes, setCountdownMinutes] = useState(60);

  // 残り秒数（pomodoro / countdown 用）と経過秒数（stopwatch 用）
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  const stateRef = useRef({
    mode,
    pomodoroPhase,
    workMinutes,
    breakMinutes,
  });
  stateRef.current = {
    mode,
    pomodoroPhase,
    workMinutes,
    breakMinutes,
  };

  useEffect(() => {
    if (!isRunning) return;

    const id = window.setInterval(() => {
      const current = stateRef.current;

      if (current.mode === 'stopwatch') {
        setElapsedSec((prev) => prev + 1);
        return;
      }

      setRemainingSec((prev) => {
        if (prev > 1) {
          return prev - 1;
        }

        // 0秒到達時の処理
        playTimerChime();

        if (current.mode === 'pomodoro') {
          if (current.pomodoroPhase === 'work') {
            setPomodoroPhase('break');
            setAlertMessage(
              `ポモドーロ集中（${current.workMinutes}分）が完了しました！${current.breakMinutes}分間の休憩に入りましょう。`,
            );
            return current.breakMinutes * 60;
          } else {
            setPomodoroPhase('work');
            setAlertMessage(
              `休憩（${current.breakMinutes}分）が終了しました！次の集中セッションを始めましょう。`,
            );
            return current.workMinutes * 60;
          }
        }

        // countdown モード完了
        setIsRunning(false);
        setAlertMessage('カウントダウン終了！設定した試験計測時間が経過しました。');
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [isRunning]);

  const switchMode = useCallback(
    (nextMode: StudyTimerMode) => {
      setIsRunning(false);
      setMode(nextMode);
      setAlertMessage(null);
      if (nextMode === 'pomodoro') {
        setPomodoroPhase('work');
        setRemainingSec(workMinutes * 60);
      } else if (nextMode === 'countdown') {
        setRemainingSec(countdownMinutes * 60);
      }
    },
    [workMinutes, countdownMinutes],
  );

  const toggleStartPause = useCallback(() => {
    setAlertMessage(null);
    setIsRunning((prev) => {
      if (!prev && mode !== 'stopwatch' && remainingSec <= 0) {
        setRemainingSec(
          mode === 'pomodoro'
            ? (pomodoroPhase === 'work' ? workMinutes : breakMinutes) * 60
            : countdownMinutes * 60,
        );
      }
      return !prev;
    });
  }, [
    mode,
    remainingSec,
    pomodoroPhase,
    workMinutes,
    breakMinutes,
    countdownMinutes,
  ]);

  const resetTimer = useCallback(() => {
    setIsRunning(false);
    setAlertMessage(null);
    if (mode === 'pomodoro') {
      setPomodoroPhase('work');
      setRemainingSec(workMinutes * 60);
    } else if (mode === 'countdown') {
      setRemainingSec(countdownMinutes * 60);
    } else {
      setElapsedSec(0);
    }
  }, [mode, workMinutes, breakMinutes, countdownMinutes]);

  const updatePomodoroConfig = useCallback(
    (nextWorkMin: number, nextBreakMin: number) => {
      const safeWork = Math.max(1, Math.min(120, Math.round(nextWorkMin)));
      const safeBreak = Math.max(1, Math.min(60, Math.round(nextBreakMin)));
      setWorkMinutes(safeWork);
      setBreakMinutes(safeBreak);
      if (mode === 'pomodoro' && !isRunning) {
        setRemainingSec(
          (pomodoroPhase === 'work' ? safeWork : safeBreak) * 60,
        );
      }
    },
    [mode, isRunning, pomodoroPhase],
  );

  const updateCountdownMinutes = useCallback(
    (minutes: number) => {
      const safe = Math.max(1, Math.min(240, Math.round(minutes)));
      setCountdownMinutes(safe);
      if (mode === 'countdown') {
        setIsRunning(false);
        setRemainingSec(safe * 60);
      }
    },
    [mode],
  );

  const setCustomCountdownSeconds = useCallback(
    (seconds: number) => {
      const safe = Math.max(1, Math.round(seconds));
      if (mode === 'countdown') {
        setIsRunning(false);
        setRemainingSec(safe);
      }
    },
    [mode],
  );

  const saveStopwatchLap = useCallback(
    async (noteId?: string, customLabel?: string) => {
      if (elapsedSec <= 0) return null;
      const now = Date.now();
      const record: TimerLapRecord = {
        id: `lap_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        noteId,
        label:
          customLabel?.trim() ||
          defaultNoteTitle?.trim() ||
          '1周タイム計測',
        durationSec: elapsedSec,
        recordedAt: now,
      };
      await db.timerLapRecords.put(record);
      return record;
    },
    [elapsedSec, defaultNoteTitle],
  );

  const deleteLapRecord = useCallback(async (lapId: string) => {
    await db.timerLapRecords.delete(lapId);
  }, []);

  return {
    mode,
    isRunning,
    pomodoroPhase,
    workMinutes,
    breakMinutes,
    countdownMinutes,
    remainingSec,
    elapsedSec,
    alertMessage,
    dismissAlert: () => setAlertMessage(null),
    switchMode,
    toggleStartPause,
    resetTimer,
    updatePomodoroConfig,
    updateCountdownMinutes,
    setCustomCountdownSeconds,
    saveStopwatchLap,
    deleteLapRecord,
  };
}

import {
  Headphones,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Note,
  ReviewItemState,
  StudyQuestionItem,
  Subject,
} from '../../types';

export type AudioScopePreset =
  | { kind: 'note'; noteId: string }
  | { kind: 'subject'; subjectId: string }
  | { kind: 'weak'; subjectId: string | 'all' }
  | { kind: 'all' };

interface AudioStudyViewProps {
  allQuestions: StudyQuestionItem[];
  notes: Note[];
  subjects: Subject[];
  reviewItems: ReviewItemState[];
  initialScope: AudioScopePreset;
}

type PlaybackPhase = 'idle' | 'question' | 'pause_wait' | 'answer';

export function AudioStudyView({
  allQuestions,
  notes,
  subjects,
  reviewItems,
  initialScope,
}: AudioStudyViewProps) {
  const [scopeKind, setScopeKind] = useState<'note' | 'subject' | 'weak' | 'all'>(
    initialScope.kind,
  );
  const [targetNoteId, setTargetNoteId] = useState<string>(
    initialScope.kind === 'note' ? initialScope.noteId : notes[0]?.id ?? '',
  );
  const [targetSubjectId, setTargetSubjectId] = useState<string>(
    initialScope.kind === 'subject'
      ? initialScope.subjectId
      : initialScope.kind === 'weak' && initialScope.subjectId !== 'all'
        ? initialScope.subjectId
        : subjects[0]?.id ?? '',
  );

  // プレイヤー設定
  const [rate, setRate] = useState<number>(1.0); // 0.8x 〜 2.0x
  const [pauseSec, setPauseSec] = useState<number>(3); // 1 〜 10秒
  const [lang, setLang] = useState<'ja-JP' | 'en-US'>('ja-JP');
  const [loopEnabled, setLoopEnabled] = useState<boolean>(true);

  // 再生状態
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [phase, setPhase] = useState<PlaybackPhase>('idle');
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [availableVoices, setAvailableVoices] = useState<
    SpeechSynthesisVoice[]
  >([]);

  const sessionTokenRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    setScopeKind(initialScope.kind);
    if (initialScope.kind === 'note') setTargetNoteId(initialScope.noteId);
    if (initialScope.kind === 'subject') {
      setTargetSubjectId(initialScope.subjectId);
    }
  }, [initialScope]);

  // 利用可能なブラウザ音声リストを取得
  useEffect(() => {
    if (!speechSupported) return;
    const updateVoices = () => {
      setAvailableVoices(window.speechSynthesis.getVoices());
    };
    updateVoices();
    window.speechSynthesis.addEventListener('voiceschanged', updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', updateVoices);
    };
  }, [speechSupported]);

  const reviewById = useMemo(() => {
    const map = new Map<string, ReviewItemState>();
    for (const r of reviewItems) map.set(r.itemId, r);
    return map;
  }, [reviewItems]);

  const playlist = useMemo(() => {
    return allQuestions.filter((q) => {
      if (scopeKind === 'note') return q.noteId === targetNoteId;
      if (scopeKind === 'subject') return q.subjectId === targetSubjectId;
      if (scopeKind === 'weak') {
        const m = reviewById.get(q.itemId)?.mastery;
        return m === 'weak' || m === 'fuzzy';
      }
      return true;
    });
  }, [allQuestions, scopeKind, targetNoteId, targetSubjectId, reviewById]);

  const clearTimersAndSpeech = useCallback(() => {
    sessionTokenRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
  }, [speechSupported]);

  useEffect(() => {
    return () => {
      clearTimersAndSpeech();
    };
  }, [clearTimersAndSpeech]);

  // プレイリストが変わったら一旦停止して先頭に戻す
  useEffect(() => {
    clearTimersAndSpeech();
    setIsPlaying(false);
    setPhase('idle');
    setCurrentIndex(0);
    setCountdownSec(0);
  }, [scopeKind, targetNoteId, targetSubjectId, clearTimersAndSpeech]);

  // Web Speech API で1フレーズを読み上げるPromise（環境非応答時の安全タイムアウト付き）
  const speakPhrase = useCallback(
    (text: string, currentRate: number, currentLang: 'ja-JP' | 'en-US', token: number) =>
      new Promise<void>((resolve) => {
        if (token !== sessionTokenRef.current) {
          resolve();
          return;
        }
        if (!speechSupported || !text.trim()) {
          const fallbackMs = Math.max(600, Math.round((text.length * 70) / currentRate));
          timerRef.current = window.setTimeout(() => resolve(), fallbackMs);
          return;
        }

        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = currentLang;
        utter.rate = currentRate;

        const langPrefix = currentLang.split('-')[0].toLowerCase();
        const matchedVoice = availableVoices.find((v) =>
          v.lang.toLowerCase().startsWith(langPrefix),
        );
        if (matchedVoice) {
          utter.voice = matchedVoice;
        }

        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          resolve();
        };

        utter.onend = done;
        utter.onerror = done;

        // 音声合成エンジンがイベントを返さないヘッドレス等の環境でも進行させる上限ガード
        const safetyMs = Math.max(
          1800,
          Math.min(18000, Math.round((text.length * 180) / currentRate) + 1200),
        );
        timerRef.current = window.setTimeout(done, safetyMs);

        window.speechSynthesis.speak(utter);
      }),
    [speechSupported, availableVoices],
  );

  // 指定インデックスから連続再生を実行する非同期ループ
  const runTrackAt = useCallback(
    async (
      index: number,
      opts: {
        rateVal: number;
        pauseVal: number;
        langVal: 'ja-JP' | 'en-US';
        loopVal: boolean;
      },
    ) => {
      clearTimersAndSpeech();
      const token = sessionTokenRef.current;

      if (playlist.length === 0) {
        setIsPlaying(false);
        setPhase('idle');
        return;
      }

      const safeIdx = ((index % playlist.length) + playlist.length) % playlist.length;
      const item = playlist[safeIdx];
      setCurrentIndex(safeIdx);
      setIsPlaying(true);

      // 1. 問題文の読み上げ
      setPhase('question');
      setCountdownSec(0);
      const qPrefix = opts.langVal === 'en-US' ? 'Question. ' : '問題。';
      await speakPhrase(
        `${qPrefix}${item.ttsQuestion}`,
        opts.rateVal,
        opts.langVal,
        token,
      );
      if (token !== sessionTokenRef.current) return;

      // 2. 指定秒数の無音シンキングポーズ
      setPhase('pause_wait');
      setCountdownSec(opts.pauseVal);

      await new Promise<void>((resolve) => {
        let remaining = opts.pauseVal;
        countdownIntervalRef.current = window.setInterval(() => {
          remaining -= 1;
          if (remaining > 0) {
            setCountdownSec(remaining);
          }
        }, 1000);

        timerRef.current = window.setTimeout(() => {
          if (countdownIntervalRef.current !== null) {
            window.clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          setCountdownSec(0);
          resolve();
        }, opts.pauseVal * 1000);
      });
      if (token !== sessionTokenRef.current) return;

      // 3. 答えの読み上げ
      setPhase('answer');
      const aPrefix = opts.langVal === 'en-US' ? 'Answer. ' : '正解は、';
      await speakPhrase(
        `${aPrefix}${item.ttsAnswer}`,
        opts.rateVal,
        opts.langVal,
        token,
      );
      if (token !== sessionTokenRef.current) return;

      // 4. 短い余韻のあと次のトラックへ自動進行
      await new Promise<void>((resolve) => {
        timerRef.current = window.setTimeout(resolve, 700);
      });
      if (token !== sessionTokenRef.current) return;

      const nextIdx = safeIdx + 1;
      if (nextIdx < playlist.length || opts.loopVal) {
        void runTrackAt(nextIdx % playlist.length, opts);
      } else {
        setIsPlaying(false);
        setPhase('idle');
      }
    },
    [playlist, clearTimersAndSpeech, speakPhrase],
  );

  const currentOpts = {
    rateVal: rate,
    pauseVal: pauseSec,
    langVal: lang,
    loopVal: loopEnabled,
  };

  const handleTogglePlayPause = () => {
    if (isPlaying) {
      clearTimersAndSpeech();
      setIsPlaying(false);
      setPhase('idle');
      setCountdownSec(0);
    } else {
      void runTrackAt(currentIndex, currentOpts);
    }
  };

  const handleStop = () => {
    clearTimersAndSpeech();
    setIsPlaying(false);
    setPhase('idle');
    setCurrentIndex(0);
    setCountdownSec(0);
  };

  const handleSkip = (delta: -1 | 1) => {
    if (playlist.length === 0) return;
    const nextIdx =
      (currentIndex + delta + playlist.length) % playlist.length;
    if (isPlaying) {
      void runTrackAt(nextIdx, currentOpts);
    } else {
      setCurrentIndex(nextIdx);
      setPhase('idle');
    }
  };

  const activeTrack = playlist[currentIndex] ?? null;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* ヘッダー＆再生リスト選択 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
              <Headphones className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                音声「聞き流し暗記モード」
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                「問題読み上げ → シンキングポーズ → 答え読み上げ」を自動連続再生します
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLoopEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              loopEnabled
                ? 'bg-violet-50 text-violet-700 border-violet-300'
                : 'bg-white text-slate-500 border-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            ループ再生 {loopEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* 対象リスト選択 */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs">
          <span className="font-semibold text-slate-600">再生対象:</span>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                { id: 'note', label: 'ノート単位' },
                { id: 'subject', label: '科目単位' },
                { id: 'weak', label: '✕・△ 弱点リスト' },
                { id: 'all', label: '全ノート' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScopeKind(opt.id)}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  scopeKind === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {scopeKind === 'note' && (
            <select
              value={targetNoteId}
              onChange={(e) => setTargetNoteId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 max-w-[240px]"
            >
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || '無題のノート'}
                </option>
              ))}
            </select>
          )}

          {scopeKind === 'subject' && (
            <select
              value={targetSubjectId}
              onChange={(e) => setTargetSubjectId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <span className="ml-auto text-slate-500 font-semibold">
            全 {playlist.length} トラック
          </span>
        </div>
      </div>

      {/* メインプレイヤーカード */}
      {playlist.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <p className="font-bold text-slate-800">
            選択した範囲に読み上げ対象の問題がありません
          </p>
          <p className="text-xs text-slate-500">
            別のノートや科目を選択してください。
          </p>
        </div>
      ) : (
        activeTrack && (
          <div className="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl">
            {/* ステータスバッジ ＆ トラック番号 */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-indigo-200 font-bold">
                <Volume2 className="w-3.5 h-3.5" />
                <span>
                  {phase === 'question'
                    ? '問題を読み上げ中…'
                    : phase === 'pause_wait'
                      ? `シンキングポーズ中（残り ${countdownSec} 秒）`
                      : phase === 'answer'
                        ? '答えを読み上げ中！'
                        : '待機中（再生ボタンでスタート）'}
                </span>
              </div>

              <span className="text-slate-400 font-bold tabular-nums">
                トラック {currentIndex + 1} / {playlist.length}
              </span>
            </div>

            {/* 問題・答えディスプレイ */}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-5 sm:p-6 space-y-4 min-h-[170px] flex flex-col justify-center">
              <div className="text-xs text-slate-400">
                {activeTrack.subjectName} / {activeTrack.noteTitle}
              </div>

              <div className="text-lg sm:text-xl font-bold text-white leading-relaxed">
                Q. {activeTrack.promptText}
              </div>

              <div
                className={`rounded-xl p-3.5 transition-all ${
                  phase === 'answer' || !isPlaying
                    ? 'bg-indigo-500/25 border border-indigo-400/40 text-indigo-100'
                    : 'bg-white/5 border border-white/10 text-slate-400'
                }`}
              >
                {phase === 'answer' || !isPlaying ? (
                  <div className="font-extrabold text-base">
                    A. {activeTrack.answerText}
                  </div>
                ) : phase === 'pause_wait' ? (
                  <div className="font-semibold text-sm text-amber-300">
                    頭の中で答えを思い浮かべてください…（あと {countdownSec} 秒）
                  </div>
                ) : (
                  <div className="text-xs">
                    （ポーズ後に答えが表示されます）
                  </div>
                )}
              </div>
            </div>

            {/* 再生コントロールボタン群 */}
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => handleSkip(-1)}
                title="前の問題へ"
                className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
              >
                <SkipBack className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleTogglePlayPause}
                className="inline-flex items-center gap-2 px-6 sm:px-7 py-3.5 sm:py-4 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-sm shadow-lg shadow-indigo-500/30 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-5 h-5 shrink-0" />
                    <span>一時停止</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 shrink-0" />
                    <span>連続再生スタート</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSkip(1)}
                title="次の問題へスキップ"
                className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
              >
                <SkipForward className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleStop}
                disabled={!isPlaying && currentIndex === 0}
                title="停止して先頭へ戻す"
                className="p-3 rounded-full bg-white/10 hover:bg-rose-500/40 disabled:opacity-30 text-white transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4" />
              </button>
            </div>

            {/* 速度・ポーズ秒数・言語設定パネル */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs">
              {/* 読み上げ速度 (0.8x 〜 2.0x) */}
              <div className="rounded-xl bg-white/5 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-semibold">
                    読み上げ速度
                  </span>
                  <span className="font-extrabold text-indigo-300 tabular-nums">
                    {rate.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.0}
                  step={0.1}
                  value={rate}
                  onChange={(e) => {
                    const nextRate = Number(e.target.value);
                    setRate(nextRate);
                    if (isPlaying) {
                      void runTrackAt(currentIndex, {
                        ...currentOpts,
                        rateVal: nextRate,
                      });
                    }
                  }}
                  aria-label="読み上げ速度"
                  className="w-full accent-indigo-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  {[0.8, 1.0, 1.2, 1.5, 2.0].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setRate(preset);
                        if (isPlaying) {
                          void runTrackAt(currentIndex, {
                            ...currentOpts,
                            rateVal: preset,
                          });
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        Math.abs(rate - preset) < 0.05
                          ? 'bg-indigo-500 text-white font-bold'
                          : 'hover:text-white'
                      }`}
                    >
                      {preset.toFixed(1)}x
                    </button>
                  ))}
                </div>
              </div>

              {/* 無音ポーズ時間 (1 〜 10秒) */}
              <div className="rounded-xl bg-white/5 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-semibold">
                    ポーズ時間
                  </span>
                  <span className="font-extrabold text-indigo-300 tabular-nums">
                    {pauseSec} 秒
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={pauseSec}
                  onChange={(e) => setPauseSec(Number(e.target.value))}
                  aria-label="ポーズ時間"
                  className="w-full accent-indigo-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  {[1, 3, 5, 10].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPauseSec(sec)}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        pauseSec === sec
                          ? 'bg-indigo-500 text-white font-bold'
                          : 'hover:text-white'
                      }`}
                    >
                      {sec}秒
                    </button>
                  ))}
                </div>
              </div>

              {/* 音声言語切替 (日本語 / 英語) */}
              <div className="rounded-xl bg-white/5 p-3 space-y-2 flex flex-col justify-between">
                <div className="text-slate-300 font-semibold">音声言語</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLang('ja-JP');
                      if (isPlaying) {
                        void runTrackAt(currentIndex, {
                          ...currentOpts,
                          langVal: 'ja-JP',
                        });
                      }
                    }}
                    className={`py-2 rounded-lg font-bold transition-colors cursor-pointer ${
                      lang === 'ja-JP'
                        ? 'bg-indigo-500 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    日本語
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang('en-US');
                      if (isPlaying) {
                        void runTrackAt(currentIndex, {
                          ...currentOpts,
                          langVal: 'en-US',
                        });
                      }
                    }}
                    className={`py-2 rounded-lg font-bold transition-colors cursor-pointer ${
                      lang === 'en-US'
                        ? 'bg-indigo-500 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    英語 (EN)
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      )}

      {/* トラック一覧（クリックでジャンプ再生） */}
      {playlist.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="text-xs font-bold text-slate-700 px-1">
            再生プレイリスト（タップしてその問題から再生）
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {playlist.map((item, idx) => {
              const active = idx === currentIndex;
              return (
                <button
                  key={item.itemId}
                  type="button"
                  onClick={() => void runTrackAt(idx, currentOpts)}
                  className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer rounded-lg ${
                    active
                      ? 'bg-violet-50 text-violet-900 font-bold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    {idx + 1}. {item.promptText}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {item.subjectName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

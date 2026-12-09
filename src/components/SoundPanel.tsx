import { motion } from 'motion/react';
import { Mic, Volume2 } from 'lucide-react';
import type { SoundMode } from '../types/graph';
import type { NarrationVoicePreset } from '../utils/audioEngine';

interface SoundPanelProps {
  darkMode: boolean;
  volume: number;
  onVolumeChange: (val: number) => void;
  soundMode: SoundMode;
  onSoundModeChange: (mode: SoundMode) => void;
  voiceEnabled: boolean;
  onSetVoiceMode: (voicePlusTones: boolean) => void;
  humanVoiceName: NarrationVoicePreset;
  onHumanVoiceNameChange: (name: NarrationVoicePreset) => void;
  onTestHumanVoice: () => void;
  onTestSound: () => void;
}

export function SoundPanel({
  darkMode,
  volume,
  onVolumeChange,
  soundMode,
  onSoundModeChange,
  voiceEnabled,
  onSetVoiceMode,
  humanVoiceName,
  onHumanVoiceNameChange,
  onTestHumanVoice,
  onTestSound,
}: SoundPanelProps) {
  const dividerCls = darkMode ? 'border-slate-800' : 'border-slate-200';
  const headingCls = darkMode ? 'text-slate-100' : 'text-slate-900';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const segWrapCls = darkMode ? 'bg-slate-900' : 'bg-slate-200/80';

  return (
    <div className={`divide-y ${dividerCls}`}>
      {/* 1. Screen-Reader Safe & Teacher Voice Mode */}
      <section className="pb-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mic
              className={`h-4 w-4 ${darkMode ? 'text-sky-400' : 'text-sky-700'}`}
              aria-hidden="true"
            />
            <h2 className={`text-sm font-bold ${headingCls}`}>Voice &amp; Screen-Reader Mode</h2>
          </div>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onTestHumanVoice}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400 whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hear Voice Sample</span>
          </motion.button>
        </div>

        <div
          role="group"
          aria-label="Voice and screen-reader mode"
          className={`grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-lg p-1 ${segWrapCls}`}
        >
          <button
            type="button"
            aria-pressed={voiceEnabled}
            onClick={() => onSetVoiceMode(true)}
            className={`h-10 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
              voiceEnabled
                ? darkMode
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-emerald-700 text-white'
                : darkMode
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Voice + Tones
          </button>

          <button
            type="button"
            aria-pressed={!voiceEnabled}
            onClick={() => onSetVoiceMode(false)}
            className={`h-10 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
              !voiceEnabled
                ? darkMode
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-sky-700 text-white'
                : darkMode
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Tones Only (Screen-Reader Safe)
          </button>
        </div>

        {voiceEnabled && (
          <div>
            <p className={`mb-1.5 text-xs font-medium ${mutedCls}`}>
              Narration Voice
            </p>
            <div className={`grid grid-cols-3 gap-1 rounded-lg p-1 ${segWrapCls}`}>
              {(
                [
                  ['warm', 'Warm'],
                  ['bright', 'Bright'],
                  ['calm', 'Calm'],
                ] as const
              ).map(([vId, label]) => (
                <button
                  key={vId}
                  type="button"
                  aria-pressed={humanVoiceName === vId}
                  onClick={() => onHumanVoiceNameChange(vId)}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    humanVoiceName === vId
                      ? darkMode
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white text-slate-950 shadow-xs'
                      : darkMode
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Sound Volume, Instrument & Speed */}
      <section className="py-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-sm font-bold ${headingCls}`}>
            Loudness:{' '}
            <span
              className={`font-mono tabular-nums ${darkMode ? 'text-sky-300' : 'text-sky-800'}`}
            >
              {Math.round(volume * 100)}%
            </span>
          </span>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onTestSound}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Test Volume</span>
          </motion.button>
        </div>

        <input
          type="range"
          min={0.15}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          aria-label="Speaker loudness"
          className="w-full accent-sky-600 cursor-pointer"
        />

        <div>
          <p className={`mb-1.5 text-xs font-medium ${mutedCls}`}>Instrument Sound</p>
          <div className={`grid grid-cols-3 gap-1 rounded-lg p-1 ${segWrapCls}`}>
            {(
              [
                ['musical', 'Piano Notes'],
                ['smooth', 'Smooth Flute'],
                ['ticks', 'Wood Ticks'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSoundModeChange(id)}
                className={`h-9 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  soundMode === id
                    ? darkMode
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-white text-slate-950 shadow-xs'
                    : darkMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Keyboard Shortcuts */}
      <section className="pt-5 space-y-3 text-xs">
        <p className={`font-bold ${headingCls}`}>Keyboard Shortcuts</p>
        <div className={`grid grid-cols-2 gap-y-1.5 font-mono text-[11px] ${mutedCls}`}>
          <span>Space · Play / Pause</span>
          <span>← / → · Back / Forward</span>
          <span>↑ / ↓ · Switch Line</span>
          <span>M · Mute / Sound On</span>
          <span>+ / - · Zoom In / Out</span>
          <span>F · Full Screen</span>
          <span>0 · Reset Zoom</span>
        </div>
      </section>
    </div>
  );
}

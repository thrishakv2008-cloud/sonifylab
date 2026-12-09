import type {
  GraphLandmark,
  GraphPoint,
  GraphSeries,
  LandmarkType,
  SoundMode,
  StemGraphConfig,
} from '../types/graph';

// Warm C4..C6 pentatonic notes for clear, pleasant, memorizable playback
const PENTATONIC_FREQS = [
  261.63, 293.66, 329.63, 392.0, 440.0,
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5,
];

export type NarrationVoicePreset = 'warm' | 'bright' | 'calm';

const VOICE_PRESET_TUNING: Record<NarrationVoicePreset, { pitch: number; rate: number }> = {
  warm: { pitch: 0.9, rate: 0.92 },
  bright: { pitch: 1.18, rate: 1.05 },
  calm: { pitch: 1.0, rate: 0.85 },
};

interface ContinuousVoice {
  oscMain: OscillatorNode;
  oscHarm2: OscillatorNode;
  oscHarm3: OscillatorNode;
  subOsc: OscillatorNode;
  subGain: GainNode;
  voiceGain: GainNode;
  panner: StereoPannerNode;
  toneFilter: BiquadFilterNode;
}

class SonifyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private isMuted = false;
  private volume = 0.88;
  private speechTimer: number | null = null;
  private sweepVoices: ContinuousVoice[] = [];
  private activeToneOscillators: OscillatorNode[] = [];

  private useHumanVoice = true;
  private voiceName: NarrationVoicePreset = 'warm';

  constructor() {
    if (typeof window !== 'undefined') {
      const cleanupOnUnload = () => {
        this.stopSpeech();
        this.stopContinuousSweep();
        this.stopActiveTones();
      };
      window.addEventListener('beforeunload', cleanupOnUnload);
      window.addEventListener('pagehide', cleanupOnUnload);
    }
  }

  private safeFreq(hz: number, fallback = 440): number {
    if (!Number.isFinite(hz)) return fallback;
    return Math.max(60, Math.min(2000, hz));
  }

  private safePan(pan: number): number {
    if (!Number.isFinite(pan)) return 0;
    return Math.max(-1, Math.min(1, pan));
  }

  private safeFilterFreq(hz: number, fallback = 1400): number {
    if (!Number.isFinite(hz)) return fallback;
    return Math.max(80, Math.min(4000, hz));
  }

  private safeUnit(val: number, fallback = 0.5): number {
    if (!Number.isFinite(val)) return fallback;
    return Math.max(0, Math.min(1, val));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(20, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(5, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }

    return this.ctx;
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  public setHumanVoiceConfig(enabled: boolean, voice: NarrationVoicePreset): void {
    this.useHumanVoice = enabled;
    this.voiceName = voice;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, now, 0.02);
    }
    if (muted) {
      this.stopContinuousSweep();
      this.stopActiveTones();
      this.stopSpeech();
    }
  }

  public setVolume(vol: number): void {
    const safeVol = Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 0.88;
    this.volume = safeVol;
    if (this.ctx && this.masterGain && !this.isMuted) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.02);
    }
  }

  public mapYToFreq(yNorm: number, mode: SoundMode, isFlat = false): number {
    if (isFlat || !Number.isFinite(yNorm)) {
      return 440;
    }
    const clamped = this.safeUnit(yNorm, 0.5);
    if (mode === 'musical' || mode === 'ticks') {
      const idx = Math.round(clamped * (PENTATONIC_FREQS.length - 1));
      return this.safeFreq(PENTATONIC_FREQS[idx], 440);
    }
    return this.safeFreq(240 * Math.pow(2, clamped * 2), 440); // 240 Hz .. 960 Hz
  }

  public stopActiveTones(): void {
    if (this.activeToneOscillators.length === 0) return;
    const oscs = [...this.activeToneOscillators];
    this.activeToneOscillators = [];
    for (const osc of oscs) {
      try {
        osc.stop();
      } catch {
        // Ignore already-stopped oscillator
      }
      try {
        osc.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
  }

  private registerToneOscillator(osc: OscillatorNode): void {
    this.activeToneOscillators.push(osc);
    osc.onended = () => {
      this.activeToneOscillators = this.activeToneOscillators.filter((o) => o !== osc);
    };
  }

  // Play a smooth rising calibration sweep synced with the visual Y-axis line (yMin -> yMax)
  public playScalePreview(
    minYNorm = 0,
    _midYNorm = 0.5,
    maxYNorm = 1,
    mode: SoundMode = 'musical',
    durationMs = 1350,
  ): { lowHz: number; highHz: number; durationMs: number } {
    const pitchMode: SoundMode = mode === 'ticks' ? 'smooth' : mode;
    const lowHz = this.safeFreq(this.mapYToFreq(minYNorm, pitchMode));
    const highHz = this.safeFreq(Math.max(lowHz + 120, this.mapYToFreq(maxYNorm, pitchMode)));

    if (this.isMuted) {
      return { lowHz: Math.round(lowHz), highHz: Math.round(highHz), durationMs };
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return { lowHz: Math.round(lowHz), highHz: Math.round(highHz), durationMs };
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.stopContinuousSweep();
    this.stopActiveTones();

    const now = ctx.currentTime;
    const durSec = Math.max(0.6, durationMs / 1000);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(0, now);
    panner.connect(this.masterGain);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(this.safeFilterFreq(lowHz * 3.2), now);
    toneFilter.frequency.exponentialRampToValueAtTime(this.safeFilterFreq(highHz * 3.2), now + durSec);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.4, now + 0.04);
    env.gain.setValueAtTime(0.4, now + Math.max(0.08, durSec - 0.14));
    env.gain.exponentialRampToValueAtTime(0.0008, now + durSec);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(lowHz, now);
    osc1.frequency.exponentialRampToValueAtTime(highHz, now + durSec);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(this.safeFreq(lowHz * 2), now);
    osc2.frequency.exponentialRampToValueAtTime(this.safeFreq(highHz * 2), now + durSec);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, now);

    osc1.connect(toneFilter);
    osc2.connect(g2);
    g2.connect(toneFilter);
    toneFilter.connect(env);
    env.connect(panner);

    this.registerToneOscillator(osc1);
    this.registerToneOscillator(osc2);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durSec + 0.03);
    osc2.stop(now + durSec + 0.03);

    return { lowHz: Math.round(lowHz), highHz: Math.round(highHz), durationMs };
  }

  public startContinuousSweep(hasSecondSeries: boolean): void {
    this.stopContinuousSweep();
    this.stopActiveTones();
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const voiceCount = hasSecondSeries ? 2 : 1;

    for (let sIdx = 0; sIdx < voiceCount; sIdx++) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(0, now);

      const toneFilter = ctx.createBiquadFilter();
      toneFilter.type = 'lowpass';
      toneFilter.frequency.setValueAtTime(this.safeFilterFreq(sIdx === 1 ? 1050 : 1900), now);
      toneFilter.Q.setValueAtTime(0.8, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(sIdx === 1 ? 0.24 : 0.36, now + 0.045);

      // Voice A: Warm Electric-Piano / Flute (pure sine + soft 2nd & 3rd harmonics)
      // Voice B: Warm Cello (filtered triangle + gentle octave harmonic)
      const oscMain = ctx.createOscillator();
      oscMain.type = sIdx === 1 ? 'triangle' : 'sine';
      oscMain.frequency.setValueAtTime(440, now);

      const oscHarm2 = ctx.createOscillator();
      oscHarm2.type = 'sine';
      oscHarm2.frequency.setValueAtTime(880, now);
      const harm2Gain = ctx.createGain();
      harm2Gain.gain.setValueAtTime(sIdx === 1 ? 0.25 : 0.22, now);

      const oscHarm3 = ctx.createOscillator();
      oscHarm3.type = 'sine';
      oscHarm3.frequency.setValueAtTime(1320, now);
      const harm3Gain = ctx.createGain();
      harm3Gain.gain.setValueAtTime(sIdx === 1 ? 0.1 : 0.06, now);

      oscMain.connect(toneFilter);
      oscHarm2.connect(harm2Gain);
      harm2Gain.connect(toneFilter);
      oscHarm3.connect(harm3Gain);
      harm3Gain.connect(toneFilter);
      toneFilter.connect(voiceGain);

      // Warm low-octave harmonic undertone when value drops below 0
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(130, now);
      const subFilter = ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(420, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, now);
      subOsc.connect(subFilter);
      subFilter.connect(subGain);
      subGain.connect(voiceGain);

      voiceGain.connect(panner);
      panner.connect(this.masterGain);

      oscMain.start(now);
      oscHarm2.start(now);
      oscHarm3.start(now);
      subOsc.start(now);

      this.sweepVoices.push({
        oscMain,
        oscHarm2,
        oscHarm3,
        subOsc,
        subGain,
        voiceGain,
        panner,
        toneFilter,
      });
    }
  }

  public updateContinuousSweep(opts: {
    xNorm: number;
    yNormA: number;
    isNegativeA: boolean;
    hasGapA?: boolean;
    isFlatA?: boolean;
    yNormB?: number;
    isNegativeB?: boolean;
    isFlatB?: boolean;
    mode: SoundMode;
  }): number {
    if (this.isMuted || this.sweepVoices.length === 0) {
      return Math.round(this.mapYToFreq(opts.yNormA, opts.mode, Boolean(opts.isFlatA)));
    }
    const ctx = this.ctx;
    if (!ctx) return 440;
    const now = ctx.currentTime;

    const safeX = this.safeUnit(opts.xNorm, 0.5);
    const basePan = this.safePan(Math.max(-0.92, Math.min(0.92, safeX * 2 - 1)));
    const safeYA = this.safeUnit(opts.yNormA, 0.5);
    const safeYB = opts.yNormB !== undefined ? this.safeUnit(opts.yNormB, 0.5) : undefined;
    const closeCurves = safeYB !== undefined && Math.abs(safeYA - safeYB) < 0.08;

    const updateVoice = (
      voice: ContinuousVoice,
      yNorm: number,
      isNeg: boolean,
      hasGap: boolean,
      isFlat: boolean,
      panOffset: number,
      baseLevel: number,
    ) => {
      const freq = this.safeFreq(this.mapYToFreq(yNorm, opts.mode, isFlat));
      const smoothTc = opts.mode === 'musical' ? 0.028 : 0.018;
      voice.oscMain.frequency.setTargetAtTime(freq, now, smoothTc);
      voice.oscHarm2.frequency.setTargetAtTime(this.safeFreq(freq * 2), now, smoothTc);
      voice.oscHarm3.frequency.setTargetAtTime(this.safeFreq(freq * 3), now, smoothTc);
      voice.toneFilter.frequency.setTargetAtTime(this.safeFilterFreq(freq * 3.2), now, smoothTc);

      const targetPan = this.safePan(Math.max(-0.95, Math.min(0.95, basePan + panOffset)));
      voice.panner.pan.setTargetAtTime(targetPan, now, 0.02);
      voice.voiceGain.gain.setTargetAtTime(hasGap ? 0.0001 : baseLevel, now, 0.015);

      const subFreq = this.safeFreq(Math.max(75, freq * 0.5));
      voice.subOsc.frequency.setTargetAtTime(subFreq, now, 0.025);
      voice.subGain.gain.setTargetAtTime(isNeg && !hasGap ? 0.38 : 0.0001, now, 0.025);
      return freq;
    };

    const freqA = updateVoice(
      this.sweepVoices[0],
      safeYA,
      opts.isNegativeA,
      Boolean(opts.hasGapA),
      Boolean(opts.isFlatA),
      closeCurves ? -0.15 : 0,
      0.36,
    );

    if (this.sweepVoices[1] && safeYB !== undefined) {
      updateVoice(
        this.sweepVoices[1],
        safeYB,
        Boolean(opts.isNegativeB),
        false,
        Boolean(opts.isFlatB),
        closeCurves ? 0.15 : 0,
        0.24,
      );
    }

    return Math.round(freqA);
  }

  public stopContinuousSweep(): void {
    if (!this.ctx || this.sweepVoices.length === 0) {
      this.sweepVoices = [];
      return;
    }
    const now = this.ctx.currentTime;
    const voices = [...this.sweepVoices];
    this.sweepVoices = [];

    for (const v of voices) {
      try {
        v.voiceGain.gain.cancelScheduledValues(now);
        v.voiceGain.gain.setTargetAtTime(0.0001, now, 0.015);
        v.oscMain.stop(now + 0.06);
        v.oscHarm2.stop(now + 0.06);
        v.oscHarm3.stop(now + 0.06);
        v.subOsc.stop(now + 0.06);
      } catch {
        // Ignore already-stopped oscillators
      }
    }
  }

  public playPoint(opts: {
    xNorm: number;
    yNorm: number;
    mode: SoundMode;
    seriesIndex?: 0 | 1;
    durationMs?: number;
    isNegative?: boolean;
    isFlat?: boolean;
  }): number {
    const safeX = this.safeUnit(opts.xNorm, 0.5);
    const safeY = this.safeUnit(opts.yNorm, 0.5);
    const freq = this.safeFreq(this.mapYToFreq(safeY, opts.mode, Boolean(opts.isFlat)));
    if (this.isMuted) return Math.round(freq);

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return Math.round(freq);
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    // Single-active-playback guard: stop previous step/point oscillators before triggering new one
    this.stopActiveTones();

    const now = ctx.currentTime;
    const isPluckedB = opts.seriesIndex === 1;
    const durMs = Number.isFinite(opts.durationMs) ? (opts.durationMs as number) : 190;
    const durSec =
      opts.mode === 'ticks'
        ? 0.11
        : isPluckedB
          ? Math.max(0.18, durMs / 1000)
          : Math.max(0.16, durMs / 1000);
    const panVal = this.safePan(Math.max(-0.95, Math.min(0.95, safeX * 2 - 1)));

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panVal, now);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(
      this.safeFilterFreq(isPluckedB ? freq * 4.2 : freq * 3.1),
      now,
    );
    if (isPluckedB) {
      toneFilter.frequency.exponentialRampToValueAtTime(
        this.safeFilterFreq(Math.max(380, freq * 1.4)),
        now + durSec,
      );
    }

    const env = ctx.createGain();
    const peakGain = isPluckedB ? 0.36 : 0.44;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + (isPluckedB ? 0.005 : 0.012));
    env.gain.exponentialRampToValueAtTime(0.0008, now + durSec);

    const oscMain = ctx.createOscillator();
    oscMain.type = isPluckedB ? 'triangle' : 'sine';
    oscMain.frequency.setValueAtTime(freq, now);

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(this.safeFreq(isPluckedB ? freq * 3 : freq * 2), now);
    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(isPluckedB ? 0.28 : 0.22, now);

    oscMain.connect(toneFilter);
    oscHarm.connect(harmGain);
    harmGain.connect(toneFilter);
    toneFilter.connect(env);

    this.registerToneOscillator(oscMain);
    this.registerToneOscillator(oscHarm);

    if (opts.isNegative) {
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(this.safeFreq(Math.max(75, freq * 0.5)), now);
      const subFilter = ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(420, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.38, now);
      subOsc.connect(subFilter);
      subFilter.connect(subGain);
      subGain.connect(env);
      this.registerToneOscillator(subOsc);
      subOsc.start(now);
      subOsc.stop(now + durSec + 0.02);
    }

    env.connect(panner);
    panner.connect(this.masterGain);

    oscMain.start(now);
    oscHarm.start(now);
    oscMain.stop(now + durSec + 0.02);
    oscHarm.stop(now + durSec + 0.02);

    return Math.round(freq);
  }

  public playChime(type: LandmarkType | 'test' | 'victory', xNorm = 0.5): void {
    if (this.isMuted && type !== 'test') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (type === 'test') {
      this.stopContinuousSweep();
      this.stopActiveTones();
    }

    const now = ctx.currentTime;
    const safeX = this.safeUnit(xNorm, 0.5);
    const panVal = this.safePan(Math.max(-0.95, Math.min(0.95, safeX * 2 - 1)));
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panVal, now);
    panner.connect(this.masterGain);

    const scheduleNote = (
      freq: number,
      offsetSec: number,
      durSec: number,
      wave: OscillatorType = 'sine',
      gainVal = 0.42,
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(this.safeFreq(freq), now + offsetSec);
      g.gain.setValueAtTime(0.0001, now + offsetSec);
      g.gain.linearRampToValueAtTime(gainVal, now + offsetSec + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + offsetSec + durSec);
      osc.connect(g);
      g.connect(panner);
      osc.start(now + offsetSec);
      osc.stop(now + offsetSec + durSec + 0.02);
    };

    switch (type) {
      case 'test':
        scheduleNote(440, 0, 0.18, 'sine', 0.48);
        scheduleNote(554.37, 0.13, 0.18, 'sine', 0.48);
        scheduleNote(659.25, 0.26, 0.34, 'sine', 0.52);
        break;
      case 'victory':
        scheduleNote(523.25, 0, 0.15, 'sine', 0.46);
        scheduleNote(659.25, 0.11, 0.15, 'sine', 0.46);
        scheduleNote(783.99, 0.22, 0.18, 'sine', 0.48);
        scheduleNote(1046.5, 0.33, 0.38, 'sine', 0.52);
        break;
      case 'max':
        scheduleNote(880, 0, 0.14, 'sine', 0.42);
        scheduleNote(1174.66, 0.09, 0.26, 'sine', 0.44);
        break;
      case 'min':
        scheduleNote(329.63, 0, 0.16, 'sine', 0.42);
        scheduleNote(261.63, 0.11, 0.26, 'sine', 0.46);
        break;
      case 'zero':
        // Crisp zero-crossing tick + bell anchor
        scheduleNote(1046.5, 0, 0.075, 'triangle', 0.44);
        scheduleNote(523.25, 0.025, 0.2, 'sine', 0.42);
        break;
      case 'intersection':
        scheduleNote(523.25, 0, 0.26, 'sine', 0.38);
        scheduleNote(659.25, 0, 0.26, 'sine', 0.38);
        scheduleNote(783.99, 0.08, 0.3, 'sine', 0.42);
        break;
      case 'steepest':
        scheduleNote(440, 0, 0.1, 'sine', 0.4);
        scheduleNote(784, 0.08, 0.2, 'sine', 0.44);
        break;
      case 'asymptote':
        scheduleNote(146.83, 0, 0.24, 'triangle', 0.42);
        break;
      default:
        scheduleNote(440, 0, 0.15, 'sine', 0.36);
    }
  }

  public playZeroCrossingCue(xNorm = 0.5): void {
    this.playChime('zero', xNorm);
  }

  private pickDistinctVoicesByPreset(): Record<NarrationVoicePreset, SpeechSynthesisVoice | null> {
    const empty: Record<NarrationVoicePreset, SpeechSynthesisVoice | null> = {
      warm: null,
      bright: null,
      calm: null,
    };
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return empty;
    try {
      const allVoices = window.speechSynthesis.getVoices();
      if (!allVoices.length) return empty;

      const enVoices = allVoices.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const pool = enVoices.length > 0 ? enVoices : allVoices;

      const usedUris = new Set<string>();
      const pickFor = (patterns: RegExp[], fallbackOffset: number): SpeechSynthesisVoice | null => {
        for (const pat of patterns) {
          const match = pool.find((v) => !usedUris.has(v.voiceURI) && pat.test(v.name));
          if (match) {
            usedUris.add(match.voiceURI);
            return match;
          }
        }
        const unused = pool.find((v) => !usedUris.has(v.voiceURI));
        if (unused) {
          usedUris.add(unused.voiceURI);
          return unused;
        }
        return pool[fallbackOffset % pool.length] ?? null;
      };

      return {
        warm: pickFor(
          [
            /Microsoft (Guy|Andrew|Brian|Aria) Online/i,
            /Google UK English Male/i,
            /Daniel|Arthur|Oliver|David|Alex/i,
            /Natural/i,
          ],
          0,
        ),
        bright: pickFor(
          [
            /Microsoft (Jenny|Ana|Emma|Ava) Online/i,
            /Google US English/i,
            /Samantha|Zira|Karen|Tessa|Victoria/i,
            /Natural/i,
          ],
          1,
        ),
        calm: pickFor(
          [
            /Microsoft (Sonia|Libby|Steffan) Online/i,
            /Google UK English Female/i,
            /Moira|Serena|Catherine|Hazel|Mark/i,
            /Natural/i,
          ],
          2,
        ),
      };
    } catch {
      return empty;
    }
  }

  private speakWithBrowserSpeech(text: string, presetOverride?: NarrationVoicePreset): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const clean = text.trim();
    if (!clean) return;

    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks: string[] = [];
    for (const s of sentences) {
      if (s.length <= 150) {
        chunks.push(s);
      } else {
        const words = s.split(/\s+/);
        let cur = '';
        for (const w of words) {
          if ((cur + ' ' + w).trim().length > 140) {
            if (cur) chunks.push(cur.trim());
            cur = w;
          } else {
            cur = cur ? `${cur} ${w}` : w;
          }
        }
        if (cur) chunks.push(cur.trim());
      }
    }

    const activePreset = presetOverride ?? this.voiceName;
    const voiceTuning = VOICE_PRESET_TUNING[activePreset] ?? VOICE_PRESET_TUNING.warm;
    const assignedVoice = this.pickDistinctVoicesByPreset()[activePreset];

    try {
      window.speechSynthesis.cancel();
      for (const chunk of chunks) {
        const utt = new SpeechSynthesisUtterance(chunk);
        if (assignedVoice) utt.voice = assignedVoice;
        utt.volume = Math.max(0.3, Math.min(1, this.volume));
        utt.rate = voiceTuning.rate;
        utt.pitch = voiceTuning.pitch;
        utt.onerror = () => {};
        window.speechSynthesis.speak(utt);
      }
    } catch {
      // Ignore browser speech errors cleanly
    }
  }

  public speakChunked(
    text: string,
    enabled: boolean,
    immediate = false,
    _preferNatural = false,
    presetOverride?: NarrationVoicePreset,
  ): void {
    if (!enabled || this.isMuted) return;
    if (!this.useHumanVoice && !immediate) return;

    if (this.speechTimer !== null) {
      window.clearTimeout(this.speechTimer);
      this.speechTimer = null;
    }

    const run = () => {
      this.speakWithBrowserSpeech(text, presetOverride);
    };

    if (immediate) {
      run();
    } else {
      this.speechTimer = window.setTimeout(run, 130);
    }
  }

  public speak(text: string, enabled: boolean, immediate = false): void {
    this.speakChunked(text, enabled, immediate, false);
  }

  public stopSpeech(): void {
    if (this.speechTimer !== null) {
      window.clearTimeout(this.speechTimer);
      this.speechTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup error
      }
    }
  }

  public async renderGraphToWavBlob(opts: {
    config: StemGraphConfig;
    seriesList: GraphSeries[];
    landmarks: GraphLandmark[];
    windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number };
    minY: number;
    maxY: number;
    mode: SoundMode;
    sweepSpeed: number;
    dualSimultaneous: boolean;
  }): Promise<Blob> {
    const primary = opts.seriesList[0];
    if (!primary || primary.points.length === 0) {
      throw new Error('No graph points available to export audio.');
    }
    const secondary = opts.seriesList[1];
    const sampleRate = 44100;
    const isDiscrete =
      opts.config.kind === 'bar' ||
      opts.config.kind === 'pie' ||
      opts.config.kind === 'flowchart';

    const safeSpeed = Number.isFinite(opts.sweepSpeed) && opts.sweepSpeed > 0 ? opts.sweepSpeed : 0.75;
    const playDurationSec = isDiscrete
      ? Math.max(2.0, (primary.points.length * (opts.config.kind === 'bar' ? 0.55 : 0.9)) / safeSpeed)
      : Math.max(2.4, 8.8 / safeSpeed);
    const totalDurationSec = playDurationSec + 0.45;
    const totalFrames = Math.ceil(totalDurationSec * sampleRate);

    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) {
      throw new Error('OfflineAudioContext is not supported in this browser.');
    }

    const offline = new OfflineCtx(2, totalFrames, sampleRate);
    const master = offline.createGain();
    master.gain.setValueAtTime(Math.max(0.25, Math.min(1, this.volume)), 0);
    master.connect(offline.destination);

    const isFlatY =
      !Number.isFinite(opts.minY) ||
      !Number.isFinite(opts.maxY) ||
      Math.abs(opts.maxY - opts.minY) < 1e-9;
    const ySpan = isFlatY ? 1 : opts.maxY - opts.minY;
    const xSpan = Math.max(1e-6, opts.windowBounds.xMax - opts.windowBounds.xMin);

    const scheduleDiscreteNote = (
      t0: number,
      durSec: number,
      xNorm: number,
      yNorm: number,
      isNegative: boolean,
      isSecondary: boolean,
    ) => {
      const noteMode: SoundMode = opts.config.kind === 'bar' ? 'musical' : opts.mode;
      const freq = this.safeFreq(this.mapYToFreq(yNorm, noteMode, isFlatY));
      const panner = offline.createStereoPanner();
      panner.pan.setValueAtTime(this.safePan(Math.max(-0.95, Math.min(0.95, xNorm * 2 - 1))), t0);

      const filter = offline.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.safeFilterFreq(freq * 3.2), t0);

      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(isSecondary ? 0.34 : 0.44, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, t0 + durSec);

      const osc1 = offline.createOscillator();
      osc1.type = isSecondary ? 'triangle' : 'sine';
      osc1.frequency.setValueAtTime(freq, t0);

      const osc2 = offline.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(this.safeFreq(freq * 2), t0);
      const g2 = offline.createGain();
      g2.gain.setValueAtTime(0.22, t0);

      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(env);

      if (isNegative) {
        const sub = offline.createOscillator();
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(this.safeFreq(Math.max(75, freq * 0.5)), t0);
        const sf = offline.createBiquadFilter();
        sf.type = 'lowpass';
        sf.frequency.setValueAtTime(420, t0);
        const sg = offline.createGain();
        sg.gain.setValueAtTime(0.36, t0);
        sub.connect(sf);
        sf.connect(sg);
        sg.connect(env);
        sub.start(t0);
        sub.stop(t0 + durSec + 0.02);
      }

      env.connect(panner);
      panner.connect(master);
      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + durSec + 0.02);
      osc2.stop(t0 + durSec + 0.02);
    };

    if (isDiscrete || primary.points.length === 1) {
      const stepSec = playDurationSec / Math.max(1, primary.points.length);
      primary.points.forEach((pt, idx) => {
        const xNorm =
          primary.points.length > 1 ? idx / (primary.points.length - 1) : 0.5;
        const yNorm = isFlatY ? 0.5 : this.safeUnit((pt.y - opts.minY) / ySpan, 0.5);
        scheduleDiscreteNote(
          idx * stepSec,
          Math.max(0.18, Math.min(0.45, stepSec * 0.85)),
          xNorm,
          yNorm,
          pt.y < 0,
          false,
        );
      });
    } else if (opts.mode === 'ticks') {
      const tickCount = 32;
      const stepSec = playDurationSec / tickCount;
      for (let step = 0; step <= tickCount; step++) {
        const frac = step / tickCount;
        const idx =
          primary.points.length > 1
            ? Math.min(primary.points.length - 1, Math.round(frac * (primary.points.length - 1)))
            : 0;
        const pt = primary.points[idx];
        if (pt.gapBefore) continue;
        const xNorm =
          primary.points.length <= 1
            ? 0.5
            : opts.config.kind === 'polar'
              ? frac
              : this.safeUnit((pt.x - opts.windowBounds.xMin) / xSpan, 0.5);
        const yNorm = isFlatY ? 0.5 : this.safeUnit((pt.y - opts.minY) / ySpan, 0.5);
        scheduleDiscreteNote(step * stepSec, 0.12, xNorm, yNorm, pt.y < 0, false);
      }
    } else {
      const buildContinuousChannel = (
        points: GraphPoint[],
        isSecondary: boolean,
        panBias: number,
        baseLevel: number,
      ) => {
        const panner = offline.createStereoPanner();
        const filter = offline.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(0.8, 0);

        const voiceGain = offline.createGain();
        voiceGain.gain.setValueAtTime(0.0001, 0);
        voiceGain.gain.linearRampToValueAtTime(baseLevel, 0.045);

        const oscMain = offline.createOscillator();
        oscMain.type = isSecondary ? 'triangle' : 'sine';
        const osc2 = offline.createOscillator();
        osc2.type = 'sine';
        const g2 = offline.createGain();
        g2.gain.setValueAtTime(isSecondary ? 0.25 : 0.22, 0);

        const subOsc = offline.createOscillator();
        subOsc.type = 'triangle';
        const subFilter = offline.createBiquadFilter();
        subFilter.type = 'lowpass';
        subFilter.frequency.setValueAtTime(420, 0);
        const subGain = offline.createGain();
        subGain.gain.setValueAtTime(0.0001, 0);

        oscMain.connect(filter);
        osc2.connect(g2);
        g2.connect(filter);
        filter.connect(voiceGain);
        subOsc.connect(subFilter);
        subFilter.connect(subGain);
        subGain.connect(voiceGain);
        voiceGain.connect(panner);
        panner.connect(master);

        const slices = Math.min(240, Math.max(60, points.length));
        for (let i = 0; i <= slices; i++) {
          const progress = i / slices;
          const t = progress * playDurationSec;
          const pIdx =
            points.length > 1
              ? Math.min(points.length - 1, Math.round(progress * (points.length - 1)))
              : 0;
          const pt = points[pIdx];
          const xNorm =
            points.length <= 1
              ? 0.5
              : opts.config.kind === 'polar'
                ? progress
                : this.safeUnit((pt.x - opts.windowBounds.xMin) / xSpan, 0.5);
          const yNorm = isFlatY ? 0.5 : this.safeUnit((pt.y - opts.minY) / ySpan, 0.5);
          const freq = this.safeFreq(this.mapYToFreq(yNorm, opts.mode, isFlatY));
          const pan = this.safePan(Math.max(-0.95, Math.min(0.95, xNorm * 2 - 1 + panBias)));

          oscMain.frequency.setValueAtTime(freq, t);
          osc2.frequency.setValueAtTime(this.safeFreq(freq * 2), t);
          filter.frequency.setValueAtTime(this.safeFilterFreq(freq * 3.2), t);
          panner.pan.setValueAtTime(pan, t);
          voiceGain.gain.setValueAtTime(pt.gapBefore ? 0.0001 : baseLevel, t);
          subOsc.frequency.setValueAtTime(this.safeFreq(Math.max(75, freq * 0.5)), t);
          subGain.gain.setValueAtTime(pt.y < 0 && !pt.gapBefore ? 0.36 : 0.0001, t);
        }

        voiceGain.gain.setValueAtTime(baseLevel, playDurationSec);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, playDurationSec + 0.14);

        oscMain.start(0);
        osc2.start(0);
        subOsc.start(0);
        oscMain.stop(playDurationSec + 0.18);
        osc2.stop(playDurationSec + 0.18);
        subOsc.stop(playDurationSec + 0.18);
      };

      const useDual = opts.dualSimultaneous && Boolean(secondary && secondary.points.length >= 2);
      buildContinuousChannel(primary.points, false, useDual ? -0.12 : 0, 0.36);
      if (useDual && secondary) {
        buildContinuousChannel(secondary.points, true, 0.12, 0.24);
      }
    }

    // Subtle landmark anchor chimes
    for (const lm of opts.landmarks) {
      if (lm.type === 'yIntercept' || primary.points.length < 2) continue;
      const frac = this.safeUnit(lm.pointIndex / (primary.points.length - 1), 0.5);
      const t0 = frac * playDurationSec;
      const panner = offline.createStereoPanner();
      panner.pan.setValueAtTime(this.safePan(Math.max(-0.95, Math.min(0.95, frac * 2 - 1))), t0);
      panner.connect(master);

      const chimeFreq =
        lm.type === 'max'
          ? 880
          : lm.type === 'min'
            ? 293.66
            : lm.type === 'intersection'
              ? 659.25
              : 523.25;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.safeFreq(chimeFreq), t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.28, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.18);
      osc.connect(g);
      g.connect(panner);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }

    const rendered = await offline.startRendering();
    return audioBufferToWavBlob(rendered);
  }
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export const audioEngine = new SonifyAudioEngine();

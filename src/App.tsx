import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { GraphStage } from './components/GraphStage';
import { CsvTablePanel, configToCsvFormState } from './components/CsvTablePanel';
import { EquationPanel } from './components/EquationPanel';
import { PresetsPanel } from './components/PresetsPanel';
import { SoundPanel } from './components/SoundPanel';
import { STEM_PRESETS } from './data/stemPresets';
import type {
  CsvFormState,
  EquationFormState,
  GraphLandmark,
  GraphPoint,
  GraphSeries,
  SavePresetResult,
  SoundMode,
  StemGraphConfig,
  SubjectCategory,
  VariationPhase,
} from './types/graph';
import { audioEngine, type NarrationVoicePreset } from './utils/audioEngine';
import {
  analyzeGraph,
  formatSpokenUnit,
} from './utils/graphAnalyzer';
import {
  exportStudyPacketPdf,
  type GraphDiagramSnapshot,
} from './utils/pdfStudyPacket';
import {
  parseCsvData,
  sampleCartesian,
  sampleParametric,
  samplePolar,
} from './utils/mathParser';
import {
  safeGetStorageItem,
  safeReadJson,
  safeSetStorageItem,
  safeWriteJson,
} from './utils/safeStorage';
import { decodeGraphShareParam } from './utils/shareLink';

type RightTab = 'presets' | 'equation' | 'csv' | 'sound';

const SAVED_STORAGE_KEY = 'sonifylab_saved_graphs_v1';
const THEME_STORAGE_KEY = 'sonifylab_theme_v1';

function buildEquationFormFromConfig(
  cfg: StemGraphConfig,
  allowDual: boolean,
  prev?: EquationFormState,
): EquationFormState {
  if (cfg.formulaA) {
    return {
      formulaA: cfg.formulaA,
      hasSecondLine: allowDual && cfg.kind === 'dual' && Boolean(cfg.formulaB),
      formulaB: cfg.formulaB || prev?.formulaB || '0.5*x',
      xMinStr: String(Number(cfg.defaultWindow.xMin.toFixed(2))),
      xMaxStr: String(Number(cfg.defaultWindow.xMax.toFixed(2))),
      customTitle: cfg.title,
      xLabel: cfg.xLabel || 'x',
      xUnit: cfg.xUnit || '',
      yLabel: cfg.yLabel || 'y',
      yUnit: cfg.yUnit || '',
      subject: cfg.subject || 'Mathematics',
      showMetaAccordion: prev?.showMetaAccordion ?? false,
    };
  }
  return {
    formulaA: prev?.formulaA || 'sin(x)',
    hasSecondLine: false,
    formulaB: prev?.formulaB || '0.5*x',
    xMinStr: prev?.xMinStr || '-10',
    xMaxStr: prev?.xMaxStr || '10',
    customTitle: prev?.customTitle || '',
    xLabel: prev?.xLabel || 'x',
    xUnit: prev?.xUnit || '',
    yLabel: prev?.yLabel || 'y',
    yUnit: prev?.yUnit || '',
    subject: prev?.subject || 'Mathematics',
    showMetaAccordion: prev?.showMetaAccordion ?? false,
  };
}

function cleanNum(n: number, digits = 2): number {
  if (Math.abs(n) < 0.01) return 0;
  const v = Number(n.toFixed(digits));
  return Object.is(v, -0) || Math.abs(v) < 0.01 ? 0 : v;
}

function interpolateSeriesAtX(
  points: GraphPoint[],
  targetX: number,
): { x: number; y: number; nearestIdx: number; hasGap: boolean } {
  if (points.length === 0) return { x: targetX, y: 0, nearestIdx: 0, hasGap: false };
  if (targetX <= points[0].x) {
    return { x: points[0].x, y: points[0].y, nearestIdx: 0, hasGap: Boolean(points[0].gapBefore) };
  }
  const lastIdx = points.length - 1;
  if (targetX >= points[lastIdx].x) {
    return {
      x: points[lastIdx].x,
      y: points[lastIdx].y,
      nearestIdx: lastIdx,
      hasGap: Boolean(points[lastIdx].gapBefore),
    };
  }

  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1];
    const p2 = points[i];
    if (targetX >= p1.x && targetX <= p2.x) {
      const span = p2.x - p1.x;
      const frac = span > 1e-7 ? (targetX - p1.x) / span : 0;
      const nearestIdx = frac < 0.5 ? i - 1 : i;
      if (p2.gapBefore) {
        return { x: targetX, y: points[nearestIdx].y, nearestIdx, hasGap: true };
      }
      return {
        x: targetX,
        y: p1.y + (p2.y - p1.y) * frac,
        nearestIdx,
        hasGap: false,
      };
    }
  }
  return { x: points[lastIdx].x, y: points[lastIdx].y, nearestIdx: lastIdx, hasGap: false };
}

export default function App() {
  const initialShared = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return decodeGraphShareParam(new URLSearchParams(window.location.search).get('g'));
  }, []);

  const [darkMode, setDarkMode] = useState<boolean>(
    () => safeGetStorageItem(THEME_STORAGE_KEY) === 'dark',
  );
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('presets');
  const [activeConfig, setActiveConfig] = useState<StemGraphConfig>(
    () => initialShared?.config ?? STEM_PRESETS[0],
  );
  const [windowBounds, setWindowBounds] = useState(
    () => initialShared?.windowBounds ?? STEM_PRESETS[0].defaultWindow,
  );
  const [equationForm, setEquationForm] = useState<EquationFormState>(() => {
    const startCfg = initialShared?.config ?? STEM_PRESETS[0];
    return buildEquationFormFromConfig(startCfg, Boolean(initialShared?.config));
  });
  const [csvForm, setCsvForm] = useState<CsvFormState>(() =>
    configToCsvFormState(initialShared?.config ?? STEM_PRESETS[0]),
  );

  const [savedConfigs, setSavedConfigs] = useState<StemGraphConfig[]>(() => {
    const parsed = safeReadJson<unknown>(SAVED_STORAGE_KEY, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StemGraphConfig =>
        Boolean(item) && typeof item === 'object' && typeof (item as StemGraphConfig).title === 'string',
    );
  });

  const [cursorIndex, setCursorIndex] = useState(0);
  const [activeSeriesIdx, setActiveSeriesIdx] = useState<0 | 1>(0);
  const [dualSimultaneous, setDualSimultaneous] = useState(
    () => (initialShared?.config ?? STEM_PRESETS[0]).kind === 'dual',
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopRunId, setLoopRunId] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.88);
  const [soundMode, setSoundMode] = useState<SoundMode>('musical');
  const [sweepSpeed, setSweepSpeed] = useState(() => initialShared?.sweepSpeed ?? 0.75);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [humanVoiceEnabled, setHumanVoiceEnabled] = useState(true);
  const [humanVoiceName, setHumanVoiceName] = useState<NarrationVoicePreset>('warm');

  const [showTangent, setShowTangent] = useState(() =>
    Boolean((initialShared?.config ?? STEM_PRESETS[0]).showTangentDefault),
  );
  const [showArea, setShowArea] = useState(() =>
    Boolean((initialShared?.config ?? STEM_PRESETS[0]).showAreaDefault),
  );

  const [liveFreq, setLiveFreq] = useState(0);
  const [livePan, setLivePan] = useState(0);
  const [liveYValue, setLiveYValue] = useState<number | null>(null);
  const [pulseTick, setPulseTick] = useState(0);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [ariaAnnouncement, setAriaAnnouncement] = useState('');
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [fallbackGraph, setFallbackGraph] = useState<{
    seriesList: GraphSeries[];
    config: StemGraphConfig;
  }>(() => ({
    seriesList: [],
    config: initialShared?.config ?? STEM_PRESETS[0],
  }));
  const [phaseSweepRange, setPhaseSweepRange] = useState<{
    startIndex: number;
    endIndex: number;
  } | null>(null);

  const lastChimedLmRef = useRef<string | null>(null);
  const firedLandmarksRef = useRef<Set<string>>(new Set());
  const phaseTimerRef = useRef<number | null>(null);

  const clearPlaybackTimers = useCallback(() => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    safeSetStorageItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const unlockOnce = () => {
      void audioEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, capture: true });
    window.addEventListener('keydown', unlockOnce, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
  }, []);

  useEffect(() => {
    audioEngine.setHumanVoiceConfig(humanVoiceEnabled, humanVoiceName);
  }, [humanVoiceEnabled, humanVoiceName]);

  useEffect(() => {
    safeWriteJson(SAVED_STORAGE_KEY, savedConfigs);
  }, [savedConfigs]);

  const { seriesList, parseErr } = useMemo<{
    seriesList: GraphSeries[];
    parseErr: string | null;
  }>(() => {
    if (activeConfig.staticSeries && activeConfig.staticSeries.length > 0) {
      return { seriesList: activeConfig.staticSeries, parseErr: null };
    }

    if (activeConfig.kind === 'flowchart' && activeConfig.flowNodes) {
      const flowSeries: GraphSeries = {
        id: 'flow',
        name: activeConfig.title,
        colorKey: 'primary',
        points: activeConfig.flowNodes.map((n) => ({
          x: Number((n.xNorm * 10).toFixed(2)),
          y: Number((n.yNorm * 10).toFixed(2)),
          label: n.label,
        })),
      };
      return { seriesList: [flowSeries], parseErr: null };
    }

    if (activeConfig.kind === 'parametric') {
      const res = sampleParametric(
        activeConfig.parametricX || 't',
        activeConfig.parametricY || 'sin(t)',
        activeConfig.tMin ?? 0,
        activeConfig.tMax ?? Math.PI * 2,
      );
      if (res.error) return { seriesList: [], parseErr: res.error };
      return {
        seriesList: [
          { id: 'series-a', name: activeConfig.title, colorKey: 'primary', points: res.points },
        ],
        parseErr: null,
      };
    }

    if (activeConfig.kind === 'polar') {
      const res = samplePolar(activeConfig.polarFormula || '4*cos(3*theta)', activeConfig.thetaMax);
      if (res.error) return { seriesList: [], parseErr: res.error };
      return {
        seriesList: [
          { id: 'series-a', name: activeConfig.title, colorKey: 'primary', points: res.points },
        ],
        parseErr: null,
      };
    }

    const resA = sampleCartesian(
      activeConfig.formulaA || 'sin(x)',
      windowBounds.xMin,
      windowBounds.xMax,
      320,
    );
    if (resA.error) return { seriesList: [], parseErr: resA.error };

    const out: GraphSeries[] = [
      {
        id: 'series-a',
        name: activeConfig.formulaA || 'Line A',
        colorKey: 'primary',
        points: resA.points,
      },
    ];

    if (activeConfig.kind === 'dual' && activeConfig.formulaB) {
      const resB = sampleCartesian(
        activeConfig.formulaB,
        windowBounds.xMin,
        windowBounds.xMax,
        320,
      );
      if (resB.error) return { seriesList: out, parseErr: resB.error };
      out.push({
        id: 'series-b',
        name: activeConfig.formulaB,
        colorKey: 'secondary',
        points: resB.points,
      });
    }

    return { seriesList: out, parseErr: null };
  }, [activeConfig, windowBounds.xMax, windowBounds.xMin]);

  useEffect(() => {
    if (!parseErr && seriesList.length > 0 && seriesList[0].points.length >= 2) {
      setFallbackGraph({ seriesList, config: activeConfig });
    }
  }, [activeConfig, parseErr, seriesList]);

  const effectiveSeriesList =
    seriesList.length > 0 && seriesList[0].points.length >= 2
      ? seriesList
      : fallbackGraph.seriesList;
  const effectiveConfig =
    seriesList.length > 0 && seriesList[0].points.length >= 2
      ? activeConfig
      : fallbackGraph.config;

  const insights = useMemo(
    () => analyzeGraph(effectiveConfig, effectiveSeriesList),
    [effectiveConfig, effectiveSeriesList],
  );
  const activeSeries = effectiveSeriesList[activeSeriesIdx] ?? effectiveSeriesList[0];
  const pointCount = activeSeries?.points.length ?? 0;

  const { minY, maxY, isFlatY } = useMemo(() => {
    const allPts =
      dualSimultaneous && effectiveSeriesList.length > 1
        ? effectiveSeriesList.flatMap((s) => s.points)
        : activeSeries?.points ?? [];
    if (allPts.length === 0) return { minY: 0, maxY: 1, isFlatY: true };
    let lo = Infinity;
    let hi = -Infinity;
    for (const pt of allPts) {
      if (!Number.isFinite(pt.y)) continue;
      if (pt.y < lo) lo = pt.y;
      if (pt.y > hi) hi = pt.y;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { minY: 0, maxY: 1, isFlatY: true };
    }
    const flat = hi === lo || Math.abs(hi - lo) < 1e-9;
    if (flat) {
      return { minY: lo - 1, maxY: hi + 1, isFlatY: true };
    }
    return { minY: lo, maxY: hi, isFlatY: false };
  }, [activeSeries, dualSimultaneous, effectiveSeriesList]);

  const playSoundAtIndex = useCallback(
    (idx: number, seriesOverride?: 0 | 1, speakNow = false, preferHumanCloud = false) => {
      const sIdx = seriesOverride ?? activeSeriesIdx;
      const s = effectiveSeriesList[sIdx] ?? effectiveSeriesList[0];
      if (!s || s.points.length === 0) return;

      const clampedIdx = Math.max(0, Math.min(s.points.length - 1, idx));
      const pt = s.points[clampedIdx];
      const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
      const xNorm =
        s.points.length <= 1
          ? 0.5
          : effectiveConfig.kind === 'polar' ||
              effectiveConfig.kind === 'pie' ||
              effectiveConfig.kind === 'bar' ||
              effectiveConfig.kind === 'flowchart'
            ? clampedIdx / (s.points.length - 1)
            : Math.max(0, Math.min(1, (pt.x - windowBounds.xMin) / xSpan));
      const yNorm = isFlatY
        ? 0.5
        : Math.max(0, Math.min(1, (pt.y - minY) / Math.max(1e-6, maxY - minY)));

      setLivePan(Number((xNorm * 2 - 1).toFixed(2)));
      setLiveYValue(pt.y);

      if (pt.gapBefore) {
        audioEngine.playChime('asymptote', xNorm);
        setPulseTick((t) => t + 1);
        setLiveFreq(0);
      } else {
        const hz = audioEngine.playPoint({
          xNorm,
          yNorm,
          mode: effectiveConfig.kind === 'bar' ? 'musical' : soundMode,
          seriesIndex: sIdx,
          durationMs: effectiveConfig.kind === 'bar' ? 280 : sweepSpeed <= 0.75 ? 230 : 160,
          isNegative: pt.y < 0,
          isFlat: isFlatY,
        });
        setLiveFreq(hz);
      }

      const hit = insights.landmarks.find(
        (lm) => Math.abs(lm.pointIndex - clampedIdx) <= 0 && lm.type !== 'yIntercept',
      );
      if (hit && lastChimedLmRef.current !== hit.id) {
        lastChimedLmRef.current = hit.id;
        audioEngine.playChime(hit.type, xNorm);
        setPulseTick((t) => t + 1);
      } else if (!hit) {
        lastChimedLmRef.current = null;
      }

      const spokenXUnit = formatSpokenUnit(effectiveConfig.xUnit);
      const spokenYUnit = formatSpokenUnit(effectiveConfig.yUnit);
      const unitX = spokenXUnit ? ` ${spokenXUnit}` : '';
      const unitY = spokenYUnit ? ` ${spokenYUnit}` : '';

      const spoken =
        effectiveConfig.kind === 'flowchart' && effectiveConfig.flowNodes?.[clampedIdx]
          ? `${effectiveConfig.flowNodes[clampedIdx].label}. ${effectiveConfig.flowNodes[clampedIdx].description}`
          : effectiveConfig.kind === 'pie'
            ? `${pt.label || `${cleanNum(pt.y)} percent`}`
            : effectiveConfig.kind === 'bar' && pt.label
              ? `${pt.label}, ${effectiveConfig.yLabel} is ${cleanNum(pt.y)}${unitY}${hit ? `. ${hit.label}` : ''}`
              : `${effectiveConfig.xLabel} ${cleanNum(pt.x)}${unitX}, ${effectiveConfig.yLabel} is ${cleanNum(pt.y)}${unitY}${hit ? `. ${hit.label}` : ''}`;

      setAriaAnnouncement(spoken);
      if (speakNow) {
        audioEngine.speakChunked(spoken, voiceEnabled, false, preferHumanCloud);
      }
    },
    [
      activeSeriesIdx,
      effectiveConfig,
      effectiveSeriesList,
      insights.landmarks,
      isFlatY,
      maxY,
      minY,
      soundMode,
      sweepSpeed,
      voiceEnabled,
      windowBounds.xMax,
      windowBounds.xMin,
    ],
  );

  useEffect(() => {
    if (!isPlaying || pointCount < 2) {
      audioEngine.stopContinuousSweep();
      return;
    }

    const isDiscreteChart =
      effectiveConfig.kind === 'pie' ||
      effectiveConfig.kind === 'flowchart' ||
      effectiveConfig.kind === 'bar';

    if (isDiscreteChart) {
      const baseMs = effectiveConfig.kind === 'bar' ? 600 : 1300;
      const intervalMs = Math.max(280, Math.round(baseMs / sweepSpeed));
      const id = window.setInterval(() => {
        setCursorIndex((prev) => {
          const next = prev + 1;
          if (next >= pointCount) {
            if (loopEnabled) {
              playSoundAtIndex(0, activeSeriesIdx, effectiveConfig.kind !== 'bar', true);
              return 0;
            }
            setIsPlaying(false);
            return pointCount - 1;
          }
          playSoundAtIndex(next, activeSeriesIdx, effectiveConfig.kind !== 'bar', true);
          return next;
        });
      }, intervalMs);
      return () => window.clearInterval(id);
    }

    const primary = effectiveSeriesList[0];
    const secondary = effectiveSeriesList[1];
    if (!primary || primary.points.length < 2) {
      setIsPlaying(false);
      return;
    }

    const startIdx = phaseSweepRange ? phaseSweepRange.startIndex : 0;
    const endIdx = phaseSweepRange ? phaseSweepRange.endIndex : primary.points.length - 1;
    const safeStart = Math.max(0, Math.min(primary.points.length - 2, startIdx));
    const safeEnd = Math.max(safeStart + 1, Math.min(primary.points.length - 1, endIdx));

    const startX = primary.points[safeStart].x;
    const endX = primary.points[safeEnd].x;
    const isUniformX =
      effectiveConfig.kind !== 'polar' &&
      effectiveConfig.kind !== 'parametric' &&
      endX > startX;

    const fullSpanRatio = phaseSweepRange
      ? Math.max(0.22, (safeEnd - safeStart) / Math.max(1, primary.points.length - 1))
      : 1;
    const totalDurationMs = Math.max(2400, Math.round((8800 * fullSpanRatio) / sweepSpeed));

    const useDual = dualSimultaneous && Boolean(secondary && secondary.points.length >= 2);
    if (soundMode !== 'ticks') {
      audioEngine.startContinuousSweep(useDual);
    }

    firedLandmarksRef.current = new Set();
    const startTime = performance.now();
    let lastTickStep = -1;
    let prevSweepY: number | null = null;
    let rafId = 0;
    let loopTimer: number | null = null;

    const stepFrame = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.max(0, Math.min(1, elapsed / totalDurationMs));

      let curX: number;
      let curY: number;
      let nearestIdx: number;
      let hasGap = false;
      let curYB: number | undefined;

      if (isUniformX) {
        const targetX = startX + progress * (endX - startX);
        const evalA = interpolateSeriesAtX(primary.points, targetX);
        curX = evalA.x;
        curY = evalA.y;
        nearestIdx = evalA.nearestIdx;
        hasGap = evalA.hasGap;

        if (useDual && secondary) {
          const evalB = interpolateSeriesAtX(secondary.points, targetX);
          curYB = evalB.y;
        }
      } else {
        const floatIdx = safeStart + progress * (safeEnd - safeStart);
        const i0 = Math.floor(floatIdx);
        const i1 = Math.min(primary.points.length - 1, i0 + 1);
        const frac = floatIdx - i0;
        const p0 = primary.points[i0];
        const p1 = primary.points[i1];
        curX = p0.x + (p1.x - p0.x) * frac;
        curY = p0.y + (p1.y - p0.y) * frac;
        nearestIdx = Math.round(floatIdx);
        hasGap = Boolean(p1.gapBefore);
      }

      const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
      const xNorm =
        effectiveConfig.kind === 'polar'
          ? progress
          : Math.max(0, Math.min(1, (curX - windowBounds.xMin) / xSpan));
      const ySpan = Math.max(1e-6, maxY - minY);
      const yNormA = isFlatY ? 0.5 : Math.max(0, Math.min(1, (curY - minY) / ySpan));
      const yNormB =
        curYB !== undefined
          ? isFlatY
            ? 0.5
            : Math.max(0, Math.min(1, (curYB - minY) / ySpan))
          : undefined;

      setCursorIndex(nearestIdx);
      setLivePan(Number((xNorm * 2 - 1).toFixed(2)));
      setLiveYValue(curY);

      if (soundMode === 'ticks') {
        const tickStep = Math.floor(progress * 32);
        if (tickStep !== lastTickStep) {
          lastTickStep = tickStep;
          if (hasGap) {
            setLiveFreq(0);
          } else {
            const hz = audioEngine.playPoint({
              xNorm,
              yNorm: yNormA,
              mode: 'ticks',
              seriesIndex: 0,
              isNegative: curY < 0,
              isFlat: isFlatY,
            });
            setLiveFreq(hz);
          }
        }
      } else {
        const hz = audioEngine.updateContinuousSweep({
          xNorm,
          yNormA,
          isNegativeA: curY < 0,
          hasGapA: hasGap,
          isFlatA: isFlatY,
          yNormB,
          isNegativeB: curYB !== undefined ? curYB < 0 : false,
          isFlatB: isFlatY,
          mode: soundMode,
        });
        setLiveFreq(hz);
      }

      for (const lm of insights.landmarks) {
        if (lm.type === 'yIntercept') continue;
        if (firedLandmarksRef.current.has(lm.id)) continue;
        const passed = isUniformX ? curX >= lm.x : nearestIdx >= lm.pointIndex;
        if (passed && lm.pointIndex >= safeStart && lm.pointIndex <= safeEnd) {
          firedLandmarksRef.current.add(lm.id);
          audioEngine.playChime(lm.type, xNorm);
          setPulseTick((t) => t + 1);
        }
      }

      if (
        !hasGap &&
        prevSweepY !== null &&
        ((prevSweepY > 0 && curY <= 0) || (prevSweepY < 0 && curY >= 0))
      ) {
        const nearbyZeroLm = insights.landmarks.find(
          (lm) => lm.type === 'zero' && Math.abs(lm.x - curX) <= xSpan * 0.06,
        );
        if (!nearbyZeroLm || !firedLandmarksRef.current.has(nearbyZeroLm.id)) {
          if (nearbyZeroLm) firedLandmarksRef.current.add(nearbyZeroLm.id);
          audioEngine.playZeroCrossingCue(xNorm);
          setPulseTick((t) => t + 1);
        }
      }
      if (!hasGap) {
        prevSweepY = curY;
      }

      if (progress >= 1) {
        audioEngine.stopContinuousSweep();
        if (loopEnabled && !phaseSweepRange) {
          loopTimer = window.setTimeout(() => {
            setCursorIndex(0);
            setLoopRunId((r) => r + 1);
          }, 550);
          return;
        }
        setPhaseSweepRange(null);
        setIsPlaying(false);
        return;
      }

      rafId = window.requestAnimationFrame(stepFrame);
    };

    rafId = window.requestAnimationFrame(stepFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (loopTimer !== null) window.clearTimeout(loopTimer);
      audioEngine.stopContinuousSweep();
    };
  }, [
    activeSeriesIdx,
    dualSimultaneous,
    effectiveConfig.kind,
    effectiveSeriesList,
    insights.landmarks,
    isFlatY,
    isPlaying,
    loopEnabled,
    loopRunId,
    maxY,
    minY,
    phaseSweepRange,
    playSoundAtIndex,
    pointCount,
    soundMode,
    sweepSpeed,
    windowBounds.xMax,
    windowBounds.xMin,
  ]);

  useEffect(() => {
    const onBlur = () => {
      clearPlaybackTimers();
      setIsPlaying(false);
      audioEngine.stopContinuousSweep();
      audioEngine.stopActiveTones();
      audioEngine.stopSpeech();
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      clearPlaybackTimers();
      audioEngine.stopContinuousSweep();
      audioEngine.stopActiveTones();
      audioEngine.stopSpeech();
    };
  }, [clearPlaybackTimers]);

  const handleTogglePlay = useCallback(async () => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    if (isPlaying) {
      setIsPlaying(false);
      setPhaseSweepRange(null);
      audioEngine.stopContinuousSweep();
      audioEngine.stopActiveTones();
      setAriaAnnouncement('Playback paused');
      return;
    }
    audioEngine.stopContinuousSweep();
    audioEngine.stopActiveTones();
    setPhaseSweepRange(null);
    const startAt = cursorIndex >= pointCount - 1 ? 0 : cursorIndex;
    setCursorIndex(startAt);

    if (
      voiceEnabled &&
      startAt === 0 &&
      effectiveConfig.kind !== 'pie' &&
      effectiveConfig.kind !== 'flowchart'
    ) {
      const yUnitSpoken = formatSpokenUnit(effectiveConfig.yUnit);
      const steadyVal = cleanNum((minY + maxY) / 2, 1);
      const introText = isFlatY
        ? `Steady at ${steadyVal}${yUnitSpoken ? ` ${yUnitSpoken}` : ''}.`
        : `Going from ${cleanNum(minY, 1)} up to ${cleanNum(maxY, 1)}${yUnitSpoken ? ` ${yUnitSpoken}` : ''}.`;
      audioEngine.speakChunked(introText, true, true, true);
    }
    playSoundAtIndex(
      startAt,
      activeSeriesIdx,
      effectiveConfig.kind === 'pie' || effectiveConfig.kind === 'flowchart',
      true,
    );
    setIsPlaying(true);
  }, [
    activeSeriesIdx,
    clearPlaybackTimers,
    cursorIndex,
    effectiveConfig.kind,
    effectiveConfig.yUnit,
    isFlatY,
    isMuted,
    isPlaying,
    maxY,
    minY,
    playSoundAtIndex,
    pointCount,
    voiceEnabled,
  ]);

  const handlePlayPhase = async (phase: VariationPhase) => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    setIsPlaying(false);
    audioEngine.stopContinuousSweep();
    audioEngine.stopActiveTones();
    setCursorIndex(phase.startIndex);
    setPhaseSweepRange({ startIndex: phase.startIndex, endIndex: phase.endIndex });
    audioEngine.speakChunked(phase.summary, voiceEnabled, true, true);
    phaseTimerRef.current = window.setTimeout(() => {
      phaseTimerRef.current = null;
      setIsPlaying(true);
    }, 90);
  };

  const handleStepPoint = useCallback(
    async (delta: number) => {
      clearPlaybackTimers();
      await audioEngine.unlock();
      if (isMuted) {
        setIsMuted(false);
        audioEngine.setMuted(false);
      }
      setIsPlaying(false);
      audioEngine.stopContinuousSweep();
      setPhaseSweepRange(null);
      setCursorIndex((prev) => {
        const next = Math.max(0, Math.min(Math.max(0, pointCount - 1), prev + delta));
        playSoundAtIndex(next, activeSeriesIdx, true, false);
        const pts = activeSeries?.points;
        if (pts && prev !== next && pts[prev] && pts[next]) {
          const y0 = pts[prev].y;
          const y1 = pts[next].y;
          const crossedZero =
            (y0 > 0 && y1 <= 0) || (y0 < 0 && y1 >= 0) || (y0 !== 0 && y1 === 0);
          if (crossedZero) {
            const lmAtNext = insights.landmarks.find(
              (lm) => lm.pointIndex === next && lm.type === 'zero',
            );
            if (!lmAtNext) {
              const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
              const xNorm = Math.max(0, Math.min(1, (pts[next].x - windowBounds.xMin) / xSpan));
              audioEngine.playZeroCrossingCue(xNorm);
              setPulseTick((t) => t + 1);
            }
          }
        }
        return next;
      });
    },
    [
      activeSeries?.points,
      activeSeriesIdx,
      clearPlaybackTimers,
      insights.landmarks,
      isMuted,
      playSoundAtIndex,
      pointCount,
      windowBounds.xMax,
      windowBounds.xMin,
    ],
  );

  const handleNextLandmark = useCallback(async () => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    setIsPlaying(false);
    audioEngine.stopContinuousSweep();
    if (insights.landmarks.length === 0) return;
    const sorted = [...insights.landmarks].sort((a, b) => a.pointIndex - b.pointIndex);
    const nextLm = sorted.find((l) => l.pointIndex > cursorIndex) ?? sorted[0];
    const targetSeriesIdx: 0 | 1 = nextLm.seriesId === 'series-b' ? 1 : 0;
    setActiveSeriesIdx(targetSeriesIdx);
    setCursorIndex(nextLm.pointIndex);
    playSoundAtIndex(nextLm.pointIndex, targetSeriesIdx, false, false);
    const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
    const xNorm = Math.max(0, Math.min(1, (nextLm.x - windowBounds.xMin) / xSpan));
    audioEngine.playChime(nextLm.type, xNorm);
    setPulseTick((t) => t + 1);
    audioEngine.speakChunked(`${nextLm.label}. ${nextLm.detail}`, voiceEnabled, true, true);
  }, [
    clearPlaybackTimers,
    cursorIndex,
    insights.landmarks,
    isMuted,
    playSoundAtIndex,
    voiceEnabled,
    windowBounds.xMax,
    windowBounds.xMin,
  ]);

  const handleToggleMute = useCallback(async () => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    setIsMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      if (next) setIsPlaying(false);
      setAriaAnnouncement(next ? 'Sound muted' : 'Sound turned on');
      return next;
    });
  }, [clearPlaybackTimers]);

  const handleSwitchSeries = useCallback(async () => {
    if (effectiveSeriesList.length < 2) return;
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    setIsPlaying(false);
    audioEngine.stopContinuousSweep();
    setPhaseSweepRange(null);
    const nextS: 0 | 1 = activeSeriesIdx === 0 ? 1 : 0;
    setActiveSeriesIdx(nextS);
    setDualSimultaneous(false);
    playSoundAtIndex(cursorIndex, nextS, true, false);
  }, [
    activeSeriesIdx,
    clearPlaybackTimers,
    cursorIndex,
    effectiveSeriesList.length,
    isMuted,
    playSoundAtIndex,
  ]);

  const handleTestSound = useCallback(async () => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    setIsPlaying(false);
    audioEngine.setVolume(volume);
    audioEngine.playChime('test', 0.5);
    setPulseTick((t) => t + 1);
    setLiveFreq(659);
  }, [clearPlaybackTimers, isMuted, volume]);

  const handleTestHumanVoice = async (presetOverride?: NarrationVoicePreset) => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    const preset = presetOverride ?? humanVoiceName;
    const presetLabel = preset === 'warm' ? 'Warm' : preset === 'bright' ? 'Bright' : 'Calm';
    audioEngine.speakChunked(
      `Hi! This is the ${presetLabel} narration voice. Ready to explore your graph.`,
      true,
      true,
      true,
      preset,
    );
  };

  const handleSaveConfig = (cfg: StemGraphConfig): SavePresetResult => {
    const incomingTitleKey = cfg.title.trim().toLowerCase();
    const existing = savedConfigs.find(
      (p) => p.title.trim().toLowerCase() === incomingTitleKey,
    );
    if (existing) {
      const updatedCfg: StemGraphConfig = { ...cfg, id: existing.id };
      setSavedConfigs((prev) =>
        prev.map((item) => (item.id === existing.id ? updatedCfg : item)),
      );
      setActiveConfig(updatedCfg);
      setAriaAnnouncement(`Updated ${cfg.title} in presets`);
      return 'updated';
    }
    setSavedConfigs((prev) => [cfg, ...prev.slice(0, 9)]);
    setActiveConfig(cfg);
    setAriaAnnouncement(`Saved ${cfg.title} to presets`);
    return 'saved';
  };

  const handleSelectConfig = (
    cfg: StemGraphConfig,
    source: 'preset' | 'saved' | 'equation' | 'csv' = 'preset',
  ) => {
    clearPlaybackTimers();
    setIsPlaying(false);
    audioEngine.stopContinuousSweep();
    audioEngine.stopActiveTones();
    audioEngine.stopSpeech();
    setPhaseSweepRange(null);
    setCursorIndex(0);
    setLiveFreq(0);
    setLivePan(0);
    setLiveYValue(null);
    lastChimedLmRef.current = null;
    firedLandmarksRef.current = new Set();

    setActiveConfig(cfg);
    setWindowBounds(cfg.defaultWindow);
    setActiveSeriesIdx(0);
    setDualSimultaneous(cfg.kind === 'dual');
    setCsvError(null);

    if (source === 'preset') {
      setShowTangent(false);
      setShowArea(false);
      setEquationForm((prev) => buildEquationFormFromConfig(cfg, false, prev));
      if (cfg.staticSeries && cfg.staticSeries.length > 0) {
        setCsvForm((prev) => configToCsvFormState(cfg, prev.showRawCsv));
      }
    } else if (source === 'saved') {
      setShowTangent(false);
      setShowArea(false);
      if (cfg.formulaA) {
        setEquationForm((prev) => buildEquationFormFromConfig(cfg, true, prev));
      } else {
        setEquationForm((prev) => ({ ...prev, hasSecondLine: false }));
      }
      if (cfg.staticSeries && cfg.staticSeries.length > 0) {
        setCsvForm((prev) => configToCsvFormState(cfg, prev.showRawCsv));
      }
    } else if (source === 'csv') {
      setShowTangent(false);
      setShowArea(false);
      setEquationForm((prev) => ({ ...prev, hasSecondLine: false }));
    }

    setAriaAnnouncement(`Loaded graph: ${cfg.title}. ${cfg.subtitle}`);
  };

  const handleApplyCsv = (
    rawCsv: string,
    kind: 'cartesian' | 'bar' | 'scatter',
    subject: SubjectCategory,
    respectExplicitKind = false,
  ): StemGraphConfig | null => {
    const parsed = parseCsvData(rawCsv, kind === 'cartesian');
    if (parsed.error) {
      setCsvError(parsed.error);
      return null;
    }
    setCsvError(null);
    const resolvedKind = !respectExplicitKind && parsed.hasTextLabels ? 'bar' : kind;
    const allPts = parsed.series.flatMap((s) => s.points);
    const xs = allPts.map((p) => p.x);
    const ys = allPts.map((p) => p.y);
    const useCategoricalRange = parsed.hasTextLabels;
    const xMin = useCategoricalRange ? 0.35 : Math.min(...xs);
    const xMax = useCategoricalRange
      ? parsed.series[0].points.length + 0.65
      : Math.max(...xs);
    const yMin = Math.min(...ys);
    const yMax = Math.max(...ys);
    const xPad = useCategoricalRange ? 0 : Math.max(0.5, (xMax - xMin) * 0.08);
    const yPad = Math.max(1, (yMax - yMin) * 0.16);

    const nextCfg: StemGraphConfig = {
      id: `csv-${Date.now()}`,
      title: `${parsed.yLabel} vs. ${parsed.xLabel}`,
      subtitle:
        resolvedKind === 'bar' && parsed.hasTextLabels
          ? 'Side-by-side bars built from your data table'
          : resolvedKind === 'scatter'
            ? 'Plotted dots with a smooth best-fit line from your table'
            : 'Line chart built from the numbers in your table',
      subject,
      kind: resolvedKind,
      xLabel: parsed.xLabel,
      xUnit: '',
      xDefinition: parsed.hasTextLabels
        ? `Each spot from left to right stands for a different group or label in ${parsed.xLabel}.`
        : `Counts ${parsed.xLabel} moving steadily from left to right.`,
      yLabel: parsed.yLabel,
      yUnit: '',
      yDefinition: `Shows how big or small ${parsed.yLabel} is—taller spots sound higher in pitch.`,
      measuresSummary: `Follows how ${parsed.yLabel} changes from one ${parsed.xLabel} to the next in your table.`,
      defaultWindow: {
        xMin: xMin - xPad,
        xMax: xMax + xPad,
        yMin: Math.min(0, yMin - (yMin < 0 ? yPad : 0)),
        yMax: yMax + yPad,
      },
      staticSeries: parsed.series,
    };

    handleSelectConfig(nextCfg, 'csv');
    return nextCfg;
  };

  const handleJumpToLandmark = async (lm: GraphLandmark) => {
    clearPlaybackTimers();
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    setIsPlaying(false);
    audioEngine.stopContinuousSweep();
    setPhaseSweepRange(null);
    const targetSeriesIdx: 0 | 1 = lm.seriesId === 'series-b' ? 1 : 0;
    setActiveSeriesIdx(targetSeriesIdx);
    setCursorIndex(lm.pointIndex);
    playSoundAtIndex(lm.pointIndex, targetSeriesIdx, false, false);
    const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
    const xNorm = Math.max(0, Math.min(1, (lm.x - windowBounds.xMin) / xSpan));
    audioEngine.playChime(lm.type, xNorm);
    setPulseTick((t) => t + 1);
    audioEngine.speakChunked(`${lm.label}. ${lm.detail}`, voiceEnabled, true, true);
  };

  const handleSpeakSummary = async () => {
    await audioEngine.unlock();
    if (isMuted) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    const text = [
      `${effectiveConfig.title}.`,
      `Left to right, the X-axis is ${effectiveConfig.xLabel}: ${effectiveConfig.xDefinition || ''}`,
      `Up and down, the Y-axis is ${effectiveConfig.yLabel}: ${effectiveConfig.yDefinition || ''}`,
      `What this graph shows: ${effectiveConfig.measuresSummary || effectiveConfig.subtitle}.`,
      `The story of this graph: ${insights.domainInterpretation}`,
    ].join(' ');
    audioEngine.speakChunked(text, true, true, true);
  };

  const handleExportStudyPacket = (diagram?: GraphDiagramSnapshot) => {
    exportStudyPacketPdf({
      config: effectiveConfig,
      insights,
      diagram,
    });
    setAriaAnnouncement('Study packet PDF downloaded');
  };

  const handleExportAudioWav = async () => {
    if (isExportingWav || effectiveSeriesList.length === 0) return;
    setIsExportingWav(true);
    try {
      const blob = await audioEngine.renderGraphToWavBlob({
        config: effectiveConfig,
        seriesList: effectiveSeriesList,
        landmarks: insights.landmarks,
        windowBounds,
        minY,
        maxY,
        mode: soundMode,
        sweepSpeed,
        dualSimultaneous,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${effectiveConfig.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-sonification.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore audio export failures gracefully
    } finally {
      setIsExportingWav(false);
    }
  };

  const zoomGraphBy = useCallback((factor: number) => {
    setWindowBounds((prev) => {
      const cx = (prev.xMin + prev.xMax) / 2;
      const cy = (prev.yMin + prev.yMax) / 2;
      const halfW = ((prev.xMax - prev.xMin) / 2) * factor;
      const halfH = ((prev.yMax - prev.yMin) / 2) * factor;
      return {
        xMin: Number((cx - halfW).toFixed(3)),
        xMax: Number((cx + halfW).toFixed(3)),
        yMin: Number((cy - halfH).toFixed(3)),
        yMax: Number((cy + halfH).toFixed(3)),
      };
    });
  }, []);

  useEffect(() => {
    const isTypingTarget = (node: EventTarget | null): boolean => {
      if (!(node instanceof HTMLElement)) return false;
      const tag = node.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        node.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        void handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void handleStepPoint(e.shiftKey ? 5 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void handleStepPoint(e.shiftKey ? -5 : -1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        if (effectiveSeriesList.length > 1) {
          e.preventDefault();
          void handleSwitchSeries();
        }
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void handleToggleMute();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomGraphBy(0.75);
        setAriaAnnouncement('Zoomed in');
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomGraphBy(1.3);
        setAriaAnnouncement('Zoomed out');
      } else if (e.key === '0') {
        e.preventDefault();
        setWindowBounds(effectiveConfig.defaultWindow);
        setAriaAnnouncement('Zoom reset');
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => {
          const next = !v;
          setAriaAnnouncement(
            next ? 'Entered classroom full-screen mode' : 'Exited classroom full-screen mode',
          );
          return next;
        });
      } else if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        setIsFullScreen(false);
        setAriaAnnouncement('Exited classroom full-screen mode');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [
    effectiveConfig.defaultWindow,
    effectiveSeriesList.length,
    handleStepPoint,
    handleSwitchSeries,
    handleToggleMute,
    handleTogglePlay,
    isFullScreen,
    zoomGraphBy,
  ]);

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors ${
        darkMode ? 'bg-[#0B1120] text-slate-100' : 'bg-white text-slate-900'
      }`}
    >
      <a
        href="#graph-canvas"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-sky-600 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to Interactive Graph
      </a>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {ariaAnnouncement}
      </div>

      {/* Top Bar: Minimal Header (Title + Theme Toggle Only) */}
      {!isFullScreen && (
      <header
        className={`sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-6 border-b px-6 ${
          darkMode ? 'border-slate-800 bg-[#0F172A]' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
          SonifyLab
        </span>

        <button
          type="button"
          onClick={() => {
            setDarkMode((d) => {
              const next = !d;
              setAriaAnnouncement(next ? 'Switched to dark mode' : 'Switched to light mode');
              return next;
            });
          }}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            darkMode
              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'bg-slate-200 text-slate-900 hover:bg-slate-300'
          }`}
        >
          {darkMode ? (
            <Sun className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
          )}
          <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>
      )}

      {/* Main 2-Zone Sandbox */}
      <main className={isFullScreen ? 'flex flex-1 flex-col h-screen overflow-hidden' : 'workspace-grid flex-1'}>
        <section
          className={
            isFullScreen
              ? 'flex flex-col w-full h-screen'
              : `flex flex-col min-w-0 min-[900px]:border-r ${
                  darkMode ? 'border-slate-800' : 'border-slate-200'
                }`
          }
        >
          <GraphStage
            config={effectiveConfig}
            seriesList={effectiveSeriesList}
            insights={insights}
            windowBounds={windowBounds}
            onWindowChange={setWindowBounds}
            onResetWindow={() => setWindowBounds(effectiveConfig.defaultWindow)}
            cursorIndex={cursorIndex}
            activeSeriesIdx={activeSeriesIdx}
            onSelectSeriesIdx={(idx) => setActiveSeriesIdx(idx)}
            onSwitchSeries={() => void handleSwitchSeries()}
            dualSimultaneous={dualSimultaneous}
            onToggleDualSimultaneous={() => setDualSimultaneous((v) => !v)}
            onScrubIndex={(idx, speakNow) => {
              clearPlaybackTimers();
              void audioEngine.unlock();
              setIsPlaying(false);
              audioEngine.stopContinuousSweep();
              setPhaseSweepRange(null);
              setCursorIndex(idx);
              playSoundAtIndex(idx, activeSeriesIdx, speakNow, Boolean(speakNow));
            }}
            onStepPoint={(delta) => void handleStepPoint(delta)}
            onNextLandmark={() => void handleNextLandmark()}
            onPlayPhase={(phase) => void handlePlayPhase(phase)}
            onTogglePlay={() => void handleTogglePlay()}
            onToggleMute={() => void handleToggleMute()}
            loopEnabled={loopEnabled}
            onToggleLoop={() => setLoopEnabled((v) => !v)}
            sweepSpeed={sweepSpeed}
            onSweepSpeedChange={setSweepSpeed}
            isPlaying={isPlaying}
            isMuted={isMuted}
            liveFreq={liveFreq}
            livePan={livePan}
            liveYValue={liveYValue}
            minY={minY}
            maxY={maxY}
            pulseTick={pulseTick}
            darkMode={darkMode}
            showTangent={showTangent}
            onToggleTangent={() =>
              setShowTangent((v) => {
                const next = !v;
                setAriaAnnouncement(next ? 'Slope line shown' : 'Slope line hidden');
                return next;
              })
            }
            showArea={showArea}
            onToggleArea={() =>
              setShowArea((v) => {
                const next = !v;
                setAriaAnnouncement(next ? 'Area under curve shaded' : 'Area shading hidden');
                return next;
              })
            }
            ariaAnnouncement={ariaAnnouncement}
            onSpeakSummary={() => void handleSpeakSummary()}
            onJumpToLandmark={(lm) => void handleJumpToLandmark(lm)}
            onExportStudyPacket={handleExportStudyPacket}
            onExportAudioWav={() => void handleExportAudioWav()}
            isExportingWav={isExportingWav}
            isFullScreen={isFullScreen}
            onToggleFullScreen={() =>
              setIsFullScreen((v) => {
                const next = !v;
                setAriaAnnouncement(
                  next
                    ? 'Entered classroom full-screen mode'
                    : 'Exited classroom full-screen mode',
                );
                return next;
              })
            }
            showTable={showTable}
            onToggleTable={() =>
              setShowTable((v) => {
                const next = !v;
                setAriaAnnouncement(
                  next
                    ? 'Switched to accessible coordinate table'
                    : 'Switched back to interactive graph',
                );
                return next;
              })
            }
          />
        </section>

        {!isFullScreen && (
        <aside
          className={`flex flex-col min-w-0 min-[900px]:sticky min-[900px]:top-13 min-[900px]:max-h-[calc(100vh-3.25rem)] ${
            darkMode ? 'bg-[#0F172A]' : 'bg-slate-50/70'
          }`}
        >
          <div
            className={`flex items-center justify-between gap-2 border-b px-4 py-2.5 ${
              darkMode ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div className="flex w-full items-center gap-1 overflow-x-auto" role="tablist" aria-label="Workspace panels">
              {(
                [
                  ['presets', 'Presets'],
                  ['equation', 'Equation'],
                  ['csv', 'CSV Table'],
                  ['sound', 'Sound'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={rightTab === tabId}
                  onClick={() => setRightTab(tabId)}
                  className={`relative rounded-md px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    rightTab === tabId
                      ? darkMode
                        ? 'text-sky-400'
                        : 'text-sky-800'
                      : darkMode
                        ? 'text-slate-400 hover:text-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                  {rightTab === tabId && (
                    <motion.span
                      layoutId="active-right-tab"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      className="absolute inset-x-2 -bottom-2.5 h-0.5 bg-sky-500"
                    />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            <AnimatePresence mode="wait">
              {rightTab === 'presets' && (
                <motion.div
                  key="tab-presets"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <PresetsPanel
                    activeConfig={activeConfig}
                    savedConfigs={savedConfigs}
                    darkMode={darkMode}
                    onSelectConfig={(cfg, source) => handleSelectConfig(cfg, source)}
                    onDeleteSaved={(id) =>
                      setSavedConfigs((prev) => prev.filter((item) => item.id !== id))
                    }
                  />
                </motion.div>
              )}

              {rightTab === 'equation' && (
                <motion.div
                  key="tab-equation"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <EquationPanel
                    form={equationForm}
                    onFormChange={setEquationForm}
                    darkMode={darkMode}
                    onApplyEquation={(cfg) => handleSelectConfig(cfg, 'equation')}
                    onSaveConfig={handleSaveConfig}
                  />
                </motion.div>
              )}

              {rightTab === 'csv' && (
                <motion.div
                  key="tab-csv"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <CsvTablePanel
                    activeConfig={activeConfig}
                    form={csvForm}
                    onFormChange={setCsvForm}
                    darkMode={darkMode}
                    csvError={csvError}
                    onApplyCsv={handleApplyCsv}
                    onSaveConfig={handleSaveConfig}
                  />
                </motion.div>
              )}

              {rightTab === 'sound' && (
                <motion.div
                  key="tab-sound"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <SoundPanel
                    darkMode={darkMode}
                    volume={volume}
                    onVolumeChange={(v) => {
                      setVolume(v);
                      audioEngine.setVolume(v);
                    }}
                    soundMode={soundMode}
                    onSoundModeChange={setSoundMode}
                    voiceEnabled={voiceEnabled}
                    onSetVoiceMode={(voicePlusChimes) => {
                      setVoiceEnabled(voicePlusChimes);
                      setHumanVoiceEnabled(voicePlusChimes);
                      if (!voicePlusChimes) {
                        audioEngine.stopSpeech();
                      }
                    }}
                    humanVoiceName={humanVoiceName}
                    onHumanVoiceNameChange={(nextVoice) => {
                      setHumanVoiceName(nextVoice);
                      audioEngine.setHumanVoiceConfig(true, nextVoice);
                      setVoiceEnabled(true);
                      setHumanVoiceEnabled(true);
                      void handleTestHumanVoice(nextVoice);
                    }}
                    onTestHumanVoice={() => void handleTestHumanVoice(humanVoiceName)}
                    onTestSound={() => void handleTestSound()}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
        )}
      </main>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  GitBranch,
  Layers,
  LineChart,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  SkipForward,
  Table2,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  GraphInsights,
  GraphLandmark,
  GraphPoint,
  GraphSeries,
  StemGraphConfig,
  VariationPhase,
} from '../types/graph';
import { computeLinearRegression } from '../utils/mathParser';
import type { GraphDiagramSnapshot } from '../utils/pdfStudyPacket';

interface GraphStageProps {
  config: StemGraphConfig;
  seriesList: GraphSeries[];
  insights: GraphInsights;
  windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  onWindowChange: (next: { xMin: number; xMax: number; yMin: number; yMax: number }) => void;
  onResetWindow: () => void;
  cursorIndex: number;
  activeSeriesIdx: 0 | 1;
  onSelectSeriesIdx: (idx: 0 | 1) => void;
  onSwitchSeries: () => void;
  dualSimultaneous: boolean;
  onToggleDualSimultaneous: () => void;
  onScrubIndex: (idx: number, speakNow?: boolean) => void;
  onStepPoint: (delta: number) => void;
  onNextLandmark: () => void;
  onPlayPhase: (phase: VariationPhase) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  sweepSpeed: number;
  onSweepSpeedChange: (speed: number) => void;
  isPlaying: boolean;
  isMuted: boolean;
  liveFreq: number;
  livePan: number;
  liveYValue: number | null;
  minY: number;
  maxY: number;
  pulseTick: number;
  darkMode: boolean;
  showTangent: boolean;
  onToggleTangent: () => void;
  showArea: boolean;
  onToggleArea: () => void;
  ariaAnnouncement: string;
  onSpeakSummary: () => void;
  onJumpToLandmark: (lm: GraphLandmark) => void;
  onExportStudyPacket: (diagram?: GraphDiagramSnapshot) => void;
  onExportAudioWav: () => void;
  isExportingWav?: boolean;
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  showTable: boolean;
  onToggleTable: () => void;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const clean = Object.is(n, -0) || Math.abs(n) < 0.01 ? 0 : n;
  if (Math.abs(clean) >= 10000) {
    return Math.round(clean).toLocaleString('en-US');
  }
  const rounded = Number(clean.toFixed(2));
  return (Object.is(rounded, -0) || Math.abs(rounded) < 0.01 ? 0 : rounded).toString();
}

interface DrawGraphCanvasParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dpr: number;
  darkMode: boolean;
  config: StemGraphConfig;
  seriesList: GraphSeries[];
  primarySeries?: GraphSeries;
  activeSeries?: GraphSeries;
  activeSeriesIdx: 0 | 1;
  activePoint?: GraphPoint;
  cursorIndex: number;
  insights: GraphInsights;
  windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  isPlaying: boolean;
  showArea: boolean;
  showTangent: boolean;
  isPrintSnapshot?: boolean;
}

function mapDataToPx(
  x: number,
  y: number,
  width: number,
  height: number,
  windowBounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  pad = { l: 54, r: 22, t: 26, b: 36 },
) {
  const plotW = Math.max(40, width - pad.l - pad.r);
  const plotH = Math.max(40, height - pad.t - pad.b);
  const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
  const ySpan = Math.max(1e-6, windowBounds.yMax - windowBounds.yMin);
  return {
    px: pad.l + ((x - windowBounds.xMin) / xSpan) * plotW,
    py: pad.t + (1 - (y - windowBounds.yMin) / ySpan) * plotH,
  };
}

function drawGraphCanvas({
  canvas,
  width,
  height,
  dpr,
  darkMode,
  config,
  seriesList,
  primarySeries,
  activeSeries,
  activeSeriesIdx,
  activePoint,
  cursorIndex,
  insights,
  windowBounds,
  isPlaying,
  showArea,
  showTangent,
  isPrintSnapshot = false,
}: DrawGraphCanvasParams) {
  const safeDpr = Number.isFinite(dpr) && dpr >= 1 ? dpr : 1;
  canvas.width = Math.max(1, Math.round(width * safeDpr));
  canvas.height = Math.max(1, Math.round(height * safeDpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const toPx = (x: number, y: number, pad = { l: 54, r: 22, t: 26, b: 36 }) =>
    mapDataToPx(x, y, width, height, windowBounds, pad);

  ctx.save();
  ctx.scale(safeDpr, safeDpr);

  const bg = darkMode ? '#0B1120' : '#FFFFFF';
  const gridColor = darkMode ? '#1A2438' : '#E2E8F0';
  const axisColor = darkMode ? '#64748B' : '#475569';
  const textColor = darkMode ? '#94A3B8' : '#334155';
  const curveAColor = darkMode ? '#38BDF8' : '#0284C7';
  const curveBColor = darkMode ? '#F59E0B' : '#D97706';
  const landmarkColor = darkMode ? '#10B981' : '#059669';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const pad = { l: 54, r: 22, t: 26, b: 36 };
  const plotW = Math.max(40, width - pad.l - pad.r);
  const plotH = Math.max(40, height - pad.t - pad.b);

  if (config.kind === 'flowchart' && config.flowNodes && config.flowNodes.length > 0) {
    const nodes = config.flowNodes;
    const edges = config.flowEdges ?? [];

    for (const edge of edges) {
      const from = nodes.find((n) => n.id === edge.from);
      const to = nodes.find((n) => n.id === edge.to);
      if (!from || !to) continue;
      const x1 = pad.l + from.xNorm * plotW;
      const y1 = pad.t + (1 - from.yNorm) * plotH;
      const x2 = pad.l + to.xNorm * plotW;
      const y2 = pad.t + (1 - to.yNorm) * plotH;

      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.fillStyle = curveAColor;
      ctx.beginPath();
      ctx.moveTo(x2 - Math.cos(angle) * 18, y2 - Math.sin(angle) * 18);
      ctx.lineTo(x2 - Math.cos(angle - 0.35) * 30, y2 - Math.sin(angle - 0.35) * 30);
      ctx.lineTo(x2 - Math.cos(angle + 0.35) * 30, y2 - Math.sin(angle + 0.35) * 30);
      ctx.closePath();
      ctx.fill();

      if (edge.label) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 - 10;
        ctx.fillStyle = darkMode ? '#CBD5E1' : '#1E293B';
        ctx.font = '500 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(edge.label, mx, my);
      }
    }

    nodes.forEach((node, idx) => {
      const nx = pad.l + node.xNorm * plotW;
      const ny = pad.t + (1 - node.yNorm) * plotH;
      const isCurrent = !isPrintSnapshot && idx === cursorIndex;

      ctx.fillStyle = isCurrent ? curveAColor : darkMode ? '#162033' : '#F1F5F9';
      ctx.strokeStyle = isCurrent ? '#FFFFFF' : curveAColor;
      ctx.lineWidth = isCurrent ? 2.5 : 1.5;

      const boxW = 152;
      const boxH = 44;
      ctx.beginPath();
      ctx.roundRect(nx - boxW / 2, ny - boxH / 2, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCurrent ? '#0B0F17' : darkMode ? '#F8FAFC' : '#0F172A';
      ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.label, nx, ny);
    });

    ctx.restore();
    return;
  }

  if (config.kind === 'pie' && primarySeries) {
    const cx = pad.l + plotW / 2;
    const cy = pad.t + plotH / 2;
    const radius = Math.min(plotW, plotH) * 0.36;
    const total = Math.max(
      1,
      primarySeries.points.reduce((sum, p) => sum + Math.max(0, p.y), 0),
    );
    const sliceColors = ['#38BDF8', '#F59E0B', '#10B981', '#A78BFA', '#FB7185'];
    let angle = -Math.PI / 2;

    primarySeries.points.forEach((p, idx) => {
      const frac = Math.max(0, p.y) / total;
      const sweep = frac * Math.PI * 2;
      const isSel = !isPrintSnapshot && idx === cursorIndex;
      const offset = isSel ? 12 : 0;
      const midAngle = angle + sweep / 2;
      const ox = cx + Math.cos(midAngle) * offset;
      const oy = cy + Math.sin(midAngle) * offset;

      ctx.fillStyle = sliceColors[idx % sliceColors.length];
      ctx.globalAlpha = isSel ? 1 : 0.88;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, radius, angle, angle + sweep);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#FFFFFF' : bg;
      ctx.lineWidth = isSel ? 2.5 : 2;
      ctx.stroke();

      const lx = ox + Math.cos(midAngle) * (radius + 26);
      const ly = oy + Math.sin(midAngle) * (radius + 26);
      ctx.fillStyle = darkMode ? '#F8FAFC' : '#0F172A';
      ctx.font = isSel ? '600 12px "IBM Plex Mono", monospace' : '500 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.label || `${p.y}%`, lx, ly);

      angle += sweep;
    });

    ctx.restore();
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.l, pad.t, plotW, plotH);
  ctx.clip();

  const xSpan = Math.max(1e-6, windowBounds.xMax - windowBounds.xMin);
  const ySpan = Math.max(1e-6, windowBounds.yMax - windowBounds.yMin);

  const niceStep = (span: number) => {
    const rough = span / 6;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / pow10;
    const nice = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
    return nice * pow10;
  };

  const xStep = niceStep(xSpan);
  const yStep = niceStep(ySpan);

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;

  const firstX = Math.ceil(windowBounds.xMin / xStep) * xStep;
  for (let x = firstX; x <= windowBounds.xMax + 1e-9; x += xStep) {
    const { px } = toPx(x, windowBounds.yMin, pad);
    ctx.beginPath();
    ctx.moveTo(px, pad.t);
    ctx.lineTo(px, pad.t + plotH);
    ctx.stroke();
  }

  const firstY = Math.ceil(windowBounds.yMin / yStep) * yStep;
  for (let y = firstY; y <= windowBounds.yMax + 1e-9; y += yStep) {
    const { py } = toPx(windowBounds.xMin, y, pad);
    ctx.beginPath();
    ctx.moveTo(pad.l, py);
    ctx.lineTo(pad.l + plotW, py);
    ctx.stroke();
  }

  if (windowBounds.yMin <= 0 && windowBounds.yMax >= 0) {
    const { py } = toPx(windowBounds.xMin, 0, pad);
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pad.l, py);
    ctx.lineTo(pad.l + plotW, py);
    ctx.stroke();
  }
  if (windowBounds.xMin <= 0 && windowBounds.xMax >= 0) {
    const { px } = toPx(0, windowBounds.yMin, pad);
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, pad.t);
    ctx.lineTo(px, pad.t + plotH);
    ctx.stroke();
  }

  if (primarySeries) {
    if ((showArea || config.kind === 'inequality') && primarySeries.points.length >= 2) {
      ctx.fillStyle = darkMode ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.12)';
      const baselineY =
        config.kind === 'inequality' && config.inequalityMode === 'above'
          ? pad.t
          : toPx(0, Math.max(windowBounds.yMin, Math.min(windowBounds.yMax, 0)), pad).py;

      ctx.beginPath();
      let started = false;
      let lastPx = pad.l;
      for (const pt of primarySeries.points) {
        const { px, py } = toPx(pt.x, pt.y, pad);
        if (!started || pt.gapBefore) {
          if (started) {
            ctx.lineTo(lastPx, baselineY);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
          }
          ctx.moveTo(px, baselineY);
          ctx.lineTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        lastPx = px;
      }
      if (started) {
        ctx.lineTo(lastPx, baselineY);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (config.kind === 'bar') {
      const barCount = Math.max(1, primarySeries.points.length);
      const barW = Math.max(18, Math.min(54, (plotW / barCount) * 0.56));
      const zeroClamped = Math.max(windowBounds.yMin, Math.min(windowBounds.yMax, 0));
      const basePy = toPx(0, zeroClamped, pad).py;
      primarySeries.points.forEach((pt, idx) => {
        const { px, py } = toPx(pt.x, pt.y, pad);
        const isCur = !isPrintSnapshot && idx === cursorIndex;
        const barTop = Math.min(py, basePy);
        const barH = Math.max(2, Math.abs(basePy - py));
        ctx.fillStyle = isCur ? curveBColor : curveAColor;
        ctx.globalAlpha = isCur ? 1 : 0.88;
        ctx.beginPath();
        ctx.roundRect(
          px - barW / 2,
          barTop,
          barW,
          barH,
          pt.y >= 0 ? [5, 5, 0, 0] : [0, 0, 5, 5],
        );
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isCur ? (darkMode ? '#FEF3C7' : '#0F172A') : bg;
        ctx.lineWidth = isCur ? 2 : 1;
        ctx.stroke();

        // Crisp value label above/below bar
        const valText = fmtNum(pt.y);
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = pt.y >= 0 ? 'bottom' : 'top';
        const labelY =
          pt.y >= 0 ? Math.max(pad.t + 14, barTop - 4) : Math.min(pad.t + plotH - 14, barTop + barH + 4);
        ctx.fillStyle = darkMode ? '#F1F5F9' : '#0F172A';
        ctx.fillText(valText, px, labelY);
      });
    } else if (config.kind === 'scatter') {
      const reg = computeLinearRegression(primarySeries.points);
      if (reg) {
        const pStart = toPx(windowBounds.xMin, reg.slope * windowBounds.xMin + reg.intercept, pad);
        const pEnd = toPx(windowBounds.xMax, reg.slope * windowBounds.xMax + reg.intercept, pad);
        ctx.strokeStyle = curveBColor;
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pStart.px, pStart.py);
        ctx.lineTo(pEnd.px, pEnd.py);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      primarySeries.points.forEach((pt, idx) => {
        const { px, py } = toPx(pt.x, pt.y, pad);
        const isCur = !isPrintSnapshot && idx === cursorIndex;
        ctx.fillStyle = isCur ? curveBColor : curveAColor;
        ctx.beginPath();
        ctx.arc(px, py, isCur ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      seriesList.forEach((series, sIdx) => {
        ctx.strokeStyle = sIdx === 0 ? curveAColor : curveBColor;
        ctx.lineWidth = sIdx === 0 ? 3 : 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (sIdx === 1) ctx.setLineDash([7, 4]);
        else ctx.setLineDash([]);

        ctx.beginPath();
        let moved = false;
        for (const pt of series.points) {
          const { px, py } = toPx(pt.x, pt.y, pad);
          if (!moved || pt.gapBefore) {
            ctx.moveTo(px, py);
            moved = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // Subtle glowing trail behind the playhead when playing
      if (!isPrintSnapshot && isPlaying && activeSeries && cursorIndex > 1) {
        const trailStart = Math.max(0, cursorIndex - 14);
        ctx.strokeStyle = activeSeriesIdx === 1 ? '#F59E0B' : '#38BDF8';
        ctx.lineWidth = 6;
        ctx.globalAlpha = 0.28;
        ctx.lineCap = 'round';
        ctx.beginPath();
        let startedTrail = false;
        for (let i = trailStart; i <= cursorIndex; i++) {
          const pt = activeSeries.points[i];
          if (!pt) continue;
          const { px, py } = toPx(pt.x, pt.y, pad);
          if (!startedTrail || pt.gapBefore) {
            ctx.moveTo(px, py);
            startedTrail = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    if (
      showTangent &&
      activeSeries &&
      activeSeries.points.length > 2 &&
      config.kind !== 'bar' &&
      config.kind !== 'scatter' &&
      config.kind !== 'polar'
    ) {
      const i = Math.max(1, Math.min(activeSeries.points.length - 2, cursorIndex));
      const pPrev = activeSeries.points[i - 1];
      const pCurr = activeSeries.points[i];
      const pNext = activeSeries.points[i + 1];
      const dx = pNext.x - pPrev.x;
      if (!pCurr.gapBefore && !pNext.gapBefore && Math.abs(dx) > 1e-9) {
        const slope = (pNext.y - pPrev.y) / dx;
        if (Number.isFinite(slope)) {
          const dxSpan = xSpan * 0.14;
          const t1 = toPx(pCurr.x - dxSpan, pCurr.y - slope * dxSpan, pad);
          const t2 = toPx(pCurr.x + dxSpan, pCurr.y + slope * dxSpan, pad);
          ctx.strokeStyle = landmarkColor;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(t1.px, t1.py);
          ctx.lineTo(t2.px, t2.py);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    const curvePixels: Array<{ px: number; py: number }> = [];
    for (const s of seriesList) {
      const stride = Math.max(1, Math.floor(s.points.length / 80));
      for (let i = 0; i < s.points.length; i += stride) {
        curvePixels.push(toPx(s.points[i].x, s.points[i].y, pad));
      }
    }
    const zeroAxisPy =
      windowBounds.yMin <= 0 && windowBounds.yMax >= 0
        ? toPx(windowBounds.xMin, 0, pad).py
        : null;
    const zeroAxisPx =
      windowBounds.xMin <= 0 && windowBounds.xMax >= 0
        ? toPx(0, windowBounds.yMin, pad).px
        : null;

    const drawnLabelRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const priorityTypes = ['max', 'min', 'intersection', 'zero', 'steepest', 'plateau'];
    const orderedLandmarks = [...insights.landmarks].sort(
      (a, b) => priorityTypes.indexOf(a.type) - priorityTypes.indexOf(b.type),
    );

    for (const lm of orderedLandmarks.slice(0, 6)) {
      const { px, py } = toPx(lm.x, lm.y, pad);
      if (px < pad.l || px > pad.l + plotW || py < pad.t || py > pad.t + plotH) continue;

      ctx.fillStyle = lm.type === 'intersection' ? landmarkColor : curveBColor;
      ctx.strokeStyle = bg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const shortLabel = lm.label.split('(')[0].trim();
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      const padX = 7;
      const tw = ctx.measureText(shortLabel).width + padX * 2;
      const th = 22;
      const candidates = [
        { lx: px + 10, ly: py - 26 },
        { lx: px - tw - 10, ly: py - 26 },
        { lx: px + 10, ly: py + 10 },
        { lx: px - tw - 10, ly: py + 10 },
        { lx: px - tw / 2, ly: py - 32 },
        { lx: px - tw / 2, ly: py + 14 },
      ];

      let bestRect: { x1: number; y1: number; x2: number; y2: number } | null = null;
      let bestPenalty = Infinity;

      for (const c of candidates) {
        const rect = { x1: c.lx, y1: c.ly, x2: c.lx + tw, y2: c.ly + th };
        const fits =
          rect.x1 > pad.l + 6 &&
          rect.x2 < pad.l + plotW - 6 &&
          rect.y1 > pad.t + (isPrintSnapshot ? 12 : 24) &&
          rect.y2 < pad.t + plotH - 24;
        const overlapsLabel = drawnLabelRects.some(
          (r) => !(rect.x2 + 4 < r.x1 || rect.x1 - 4 > r.x2 || rect.y2 + 4 < r.y1 || rect.y1 - 4 > r.y2),
        );
        const hitsZoomBox = !isPrintSnapshot && rect.x2 > pad.l + plotW - 405 && rect.y1 < pad.t + 48;
        if (!fits || overlapsLabel || hitsZoomBox) continue;

        let penalty = 0;
        for (const cp of curvePixels) {
          if (cp.px >= rect.x1 - 3 && cp.px <= rect.x2 + 3 && cp.py >= rect.y1 - 3 && cp.py <= rect.y2 + 3) {
            penalty += 2;
          }
        }
        if (zeroAxisPy !== null && zeroAxisPy >= rect.y1 - 2 && zeroAxisPy <= rect.y2 + 2) {
          penalty += 3;
        }
        if (zeroAxisPx !== null && zeroAxisPx >= rect.x1 - 2 && zeroAxisPx <= rect.x2 + 2) {
          penalty += 3;
        }

        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestRect = rect;
          if (penalty === 0) break;
        }
      }

      if (bestRect) {
        drawnLabelRects.push(bestRect);
        ctx.fillStyle = darkMode ? 'rgba(11, 17, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.32)' : 'rgba(100, 116, 139, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bestRect.x1, bestRect.y1, tw, th, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = darkMode ? '#E2E8F0' : '#0F172A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shortLabel, bestRect.x1 + tw / 2, bestRect.y1 + th / 2);
      }
    }
  }

  if (!isPrintSnapshot && activePoint) {
    const { px, py } = toPx(activePoint.x, activePoint.y, pad);

    ctx.strokeStyle = darkMode ? 'rgba(56, 189, 248, 0.35)' : 'rgba(2, 132, 199, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(px, pad.t);
    ctx.lineTo(px, pad.t + plotH);
    ctx.stroke();

    ctx.fillStyle = darkMode ? 'rgba(56, 189, 248, 0.25)' : 'rgba(2, 132, 199, 0.2)';
    ctx.beginPath();
    ctx.arc(px, py, isPlaying ? 16 : 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = activeSeriesIdx === 1 ? curveBColor : curveAColor;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  ctx.fillStyle = textColor;
  ctx.font = '400 11px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const firstXVal = Math.ceil(windowBounds.xMin / niceStepForAxis(windowBounds.xMax - windowBounds.xMin)) *
    niceStepForAxis(windowBounds.xMax - windowBounds.xMin);
  const xStepVal = niceStepForAxis(windowBounds.xMax - windowBounds.xMin);
  const firstYVal = Math.ceil(windowBounds.yMin / niceStepForAxis(windowBounds.yMax - windowBounds.yMin)) *
    niceStepForAxis(windowBounds.yMax - windowBounds.yMin);
  const yStepVal = niceStepForAxis(windowBounds.yMax - windowBounds.yMin);

  const hasBarLabels =
    primarySeries && primarySeries.points.some((p) => Boolean(p.label));
  if (hasBarLabels && primarySeries) {
    for (const pt of primarySeries.points) {
      const { px } = toPx(pt.x, windowBounds.yMin, pad);
      if (px >= pad.l && px <= pad.l + plotW) {
        const catText = (pt.label || fmtNum(pt.x)).slice(0, 12);
        ctx.fillText(catText, px, pad.t + plotH + 8);
      }
    }
  } else {
    for (let x = firstXVal; x <= windowBounds.xMax + 1e-9; x += xStepVal) {
      const { px } = toPx(x, windowBounds.yMin, pad);
      if (px >= pad.l && px <= pad.l + plotW) {
        ctx.fillText(fmtNum(x), px, pad.t + plotH + 8);
      }
    }
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let y = firstYVal; y <= windowBounds.yMax + 1e-9; y += yStepVal) {
    const { py } = toPx(windowBounds.xMin, y, pad);
    if (py >= pad.t && py <= pad.t + plotH) {
      ctx.fillText(fmtNum(y), pad.l - 8, py);
    }
  }

  ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
  const xTitle = `${config.xLabel}${config.xUnit ? ` (${config.xUnit})` : ''} →`;
  const xTitleW = ctx.measureText(xTitle).width + 14;
  const xTitleH = 22;
  const xBoxX = pad.l + plotW - xTitleW;
  const xBoxY = pad.t + plotH - xTitleH - 4;
  ctx.fillStyle = darkMode ? 'rgba(11, 17, 32, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(xBoxX, xBoxY, xTitleW, xTitleH, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = darkMode ? '#CBD5E1' : '#1E293B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(xTitle, xBoxX + xTitleW / 2, xBoxY + xTitleH / 2);

  const yTitle = `↑ ${config.yLabel}${config.yUnit ? ` (${config.yUnit})` : ''}`;
  const yTitleW = ctx.measureText(yTitle).width + 14;
  const yTitleH = 22;
  const yBoxX = pad.l + 6;
  const yBoxY = pad.t + 6;
  ctx.fillStyle = darkMode ? 'rgba(11, 17, 32, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(yBoxX, yBoxY, yTitleW, yTitleH, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = darkMode ? '#CBD5E1' : '#1E293B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(yTitle, yBoxX + yTitleW / 2, yBoxY + yTitleH / 2);
}

function niceStepForAxis(span: number): number {
  const safeSpan = Math.max(1e-6, span);
  const rough = safeSpan / 6;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow10;
  const nice = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return nice * pow10;
}

export function GraphStage({
  config,
  seriesList,
  insights,
  windowBounds,
  onWindowChange,
  onResetWindow,
  cursorIndex,
  activeSeriesIdx,
  onSelectSeriesIdx,
  onSwitchSeries,
  dualSimultaneous,
  onToggleDualSimultaneous,
  onScrubIndex,
  onStepPoint,
  onNextLandmark,
  onPlayPhase,
  onTogglePlay,
  onToggleMute,
  loopEnabled,
  onToggleLoop,
  sweepSpeed,
  onSweepSpeedChange,
  isPlaying,
  isMuted,
  liveFreq,
  livePan,
  liveYValue,
  minY,
  maxY,
  pulseTick,
  darkMode,
  showTangent,
  onToggleTangent,
  showArea,
  onToggleArea,
  ariaAnnouncement,
  onSpeakSummary,
  onJumpToLandmark,
  onExportStudyPacket,
  onExportAudioWav,
  isExportingWav = false,
  isFullScreen,
  onToggleFullScreen,
  showTable,
  onToggleTable,
}: GraphStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const windowBoundsRef = useRef(windowBounds);
  windowBoundsRef.current = windowBounds;
  const [size, setSize] = useState({ width: 720, height: 380 });
  const [dpr, setDpr] = useState(() =>
    typeof window !== 'undefined' ? Math.max(1, window.devicePixelRatio || 1) : 1,
  );
  const [pdfDownloaded, setPdfDownloaded] = useState(false);
  const pdfTimerRef = useRef<number | null>(null);
  const [hoverPoint, setHoverPoint] = useState<{
    x: number;
    y: number;
    px: number;
    py: number;
    label?: string;
  } | null>(null);
  const [ripples, setRipples] = useState<Array<{ id: number; px: number; py: number }>>([]);
  const dragRef = useRef<{
    mode: 'pan' | 'scrub' | null;
    startX: number;
    startY: number;
    startBounds: typeof windowBounds;
  }>({ mode: null, startX: 0, startY: 0, startBounds: windowBounds });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || showTable) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 60 && rect.height > 60) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
      setDpr(Math.max(1, window.devicePixelRatio || 1));
    };
    measure();
    let rafId: number | null = null;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 60 || rect.height <= 60) return;
      const nextWidth = Math.floor(rect.width);
      const nextHeight = Math.floor(rect.height);
      const nextDpr = Math.max(1, window.devicePixelRatio || 1);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setSize((prev) =>
          prev.width === nextWidth && prev.height === nextHeight
            ? prev
            : { width: nextWidth, height: nextHeight },
        );
        setDpr((prev) => (prev === nextDpr ? prev : nextDpr));
      });
    });
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [showTable, isFullScreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || showTable) return;
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const rx = e.clientX - rect.left;
      const ry = e.clientY - rect.top;
      const pad = { l: 54, r: 22, t: 26, b: 36 };
      const plotW = Math.max(40, rect.width - pad.l - pad.r);
      const plotH = Math.max(40, rect.height - pad.t - pad.b);
      const u = Math.max(0, Math.min(1, (rx - pad.l) / plotW));
      const v = Math.max(0, Math.min(1, 1 - (ry - pad.t) / plotH));
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      const b = windowBoundsRef.current;
      const xSpan = b.xMax - b.xMin;
      const ySpan = b.yMax - b.yMin;
      const pivotX = b.xMin + u * xSpan;
      const pivotY = b.yMin + v * ySpan;
      const nextW = xSpan * factor;
      const nextH = ySpan * factor;
      onWindowChange({
        xMin: Number((pivotX - u * nextW).toFixed(3)),
        xMax: Number((pivotX + (1 - u) * nextW).toFixed(3)),
        yMin: Number((pivotY - v * nextH).toFixed(3)),
        yMax: Number((pivotY + (1 - v) * nextH).toFixed(3)),
      });
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [onWindowChange, showTable]);

  const primarySeries = seriesList[0];
  const activeSeries = seriesList[activeSeriesIdx] ?? primarySeries;
  const activePoint: GraphPoint | undefined = activeSeries?.points[cursorIndex];
  const totalPoints = activeSeries?.points.length ?? 0;

  const dataToPx = useCallback(
    (x: number, y: number, pad = { l: 54, r: 22, t: 26, b: 36 }) =>
      mapDataToPx(x, y, size.width, size.height, windowBounds, pad),
    [size.height, size.width, windowBounds],
  );

  useEffect(() => {
    if (pulseTick === 0 || !activePoint) return;
    const { px, py } = dataToPx(activePoint.x, activePoint.y);
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-3), { id, px, py }]);
    const t = window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 680);
    return () => window.clearTimeout(t);
  }, [pulseTick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (pdfTimerRef.current !== null) window.clearTimeout(pdfTimerRef.current);
    };
  }, []);

  const handleExportPdfClick = () => {
    let diagram: GraphDiagramSnapshot | undefined;
    try {
      if (!darkMode && !showTable && canvasRef.current && canvasRef.current.width > 0) {
        diagram = {
          dataUrl: canvasRef.current.toDataURL('image/png'),
          width: size.width,
          height: size.height,
        };
      } else {
        const snapWidth = Math.max(size.width, 860);
        const snapHeight = Math.max(size.height, 420);
        const offscreen = document.createElement('canvas');
        drawGraphCanvas({
          canvas: offscreen,
          width: snapWidth,
          height: snapHeight,
          dpr: 2,
          darkMode: false,
          config,
          seriesList,
          primarySeries,
          activeSeries,
          activeSeriesIdx,
          activePoint,
          cursorIndex,
          insights,
          windowBounds,
          isPlaying: false,
          showArea,
          showTangent,
          isPrintSnapshot: true,
        });
        diagram = {
          dataUrl: offscreen.toDataURL('image/png'),
          width: snapWidth,
          height: snapHeight,
        };
      }
    } catch {
      diagram = undefined;
    }
    onExportStudyPacket(diagram);
    setPdfDownloaded(true);
    if (pdfTimerRef.current !== null) window.clearTimeout(pdfTimerRef.current);
    pdfTimerRef.current = window.setTimeout(() => setPdfDownloaded(false), 2200);
  };

  // Draw Interactive Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawGraphCanvas({
      canvas,
      width: size.width,
      height: size.height,
      dpr,
      darkMode,
      config,
      seriesList,
      primarySeries,
      activeSeries,
      activeSeriesIdx,
      activePoint,
      cursorIndex,
      insights,
      windowBounds,
      isPlaying,
      showArea,
      showTangent,
      isPrintSnapshot: false,
    });
  }, [
    activePoint,
    activeSeries,
    activeSeriesIdx,
    config,
    cursorIndex,
    darkMode,
    dpr,
    insights,
    isPlaying,
    primarySeries,
    seriesList,
    showArea,
    showTangent,
    showTable,
    size,
    windowBounds,
  ]);

  const scrubFromClientX = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeSeries || activeSeries.points.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const rx = clientX - rect.left;
    const ry = clientY - rect.top;
    const pad = { l: 54, r: 22, t: 26, b: 36 };
    const plotW = Math.max(40, size.width - pad.l - pad.r);
    const plotH = Math.max(40, size.height - pad.t - pad.b);

    if (config.kind === 'flowchart' && config.flowNodes) {
      let bestIdx = 0;
      let bestDist = Infinity;
      config.flowNodes.forEach((n, idx) => {
        const nx = pad.l + n.xNorm * plotW;
        const ny = pad.t + (1 - n.yNorm) * plotH;
        const d = Math.hypot(rx - nx, ry - ny);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      onScrubIndex(bestIdx, true);
      return;
    }

    if (config.kind === 'pie' && primarySeries) {
      const cx = pad.l + plotW / 2;
      const cy = pad.t + plotH / 2;
      const dx = rx - cx;
      const dy = ry - cy;
      let theta = Math.atan2(dy, dx) + Math.PI / 2;
      if (theta < 0) theta += Math.PI * 2;
      const total = Math.max(
        1,
        primarySeries.points.reduce((sum, p) => sum + Math.max(0, p.y), 0),
      );
      let accAngle = 0;
      for (let i = 0; i < primarySeries.points.length; i++) {
        const sweep = (Math.max(0, primarySeries.points[i].y) / total) * Math.PI * 2;
        if (theta <= accAngle + sweep || i === primarySeries.points.length - 1) {
          onScrubIndex(i, true);
          return;
        }
        accAngle += sweep;
      }
      return;
    }

    const xFrac = Math.max(0, Math.min(1, (rx - pad.l) / plotW));
    const targetX = windowBounds.xMin + xFrac * (windowBounds.xMax - windowBounds.xMin);
    let bestIdx = 0;
    let bestDist = Infinity;
    activeSeries.points.forEach((pt, idx) => {
      const d =
        config.kind === 'polar' || config.kind === 'parametric'
          ? Math.hypot(dataToPx(pt.x, pt.y).px - rx, dataToPx(pt.x, pt.y).py - ry)
          : Math.abs(pt.x - targetX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    onScrubIndex(bestIdx, false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable for synthetic/cancelled events
    }
    const isPan = e.shiftKey || e.button === 1 || e.button === 2;
    dragRef.current = {
      mode: isPan ? 'pan' : 'scrub',
      startX: e.clientX,
      startY: e.clientY,
      startBounds: { ...windowBounds },
    };
    if (!isPan) {
      scrubFromClientX(e.clientX, e.clientY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (
      canvas &&
      activeSeries &&
      activeSeries.points.length > 0 &&
      config.kind !== 'pie' &&
      config.kind !== 'flowchart'
    ) {
      const rect = canvas.getBoundingClientRect();
      const rx = e.clientX - rect.left;
      const ry = e.clientY - rect.top;
      const pad = { l: 54, r: 22, t: 26, b: 36 };
      const plotW = Math.max(40, size.width - pad.l - pad.r);
      const xFrac = (rx - pad.l) / plotW;
      const tx = windowBounds.xMin + xFrac * (windowBounds.xMax - windowBounds.xMin);
      let nearest = activeSeries.points[0];
      let best = Infinity;
      for (const pt of activeSeries.points) {
        const d =
          config.kind === 'polar' || config.kind === 'parametric'
            ? Math.hypot(dataToPx(pt.x, pt.y).px - rx, dataToPx(pt.x, pt.y).py - ry)
            : Math.abs(pt.x - tx);
        if (d < best) {
          best = d;
          nearest = pt;
        }
      }
      if (nearest && rx >= pad.l && rx <= pad.l + plotW && ry >= pad.t && ry <= size.height - pad.b) {
        const pos = dataToPx(nearest.x, nearest.y);
        setHoverPoint({ x: nearest.x, y: nearest.y, px: pos.px, py: pos.py, label: nearest.label });
      } else {
        setHoverPoint(null);
      }
    }

    if (!dragRef.current.mode) return;
    if (dragRef.current.mode === 'scrub') {
      scrubFromClientX(e.clientX, e.clientY);
      return;
    }

    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    const sb = dragRef.current.startBounds;
    const plotW = Math.max(40, size.width - 76);
    const plotH = Math.max(40, size.height - 62);
    const dxData = (dxPx / plotW) * (sb.xMax - sb.xMin);
    const dyData = (dyPx / plotH) * (sb.yMax - sb.yMin);
    onWindowChange({
      xMin: Number((sb.xMin - dxData).toFixed(3)),
      xMax: Number((sb.xMax - dxData).toFixed(3)),
      yMin: Number((sb.yMin + dyData).toFixed(3)),
      yMax: Number((sb.yMax + dyData).toFixed(3)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.mode = null;
  };

  const zoomBy = (factor: number) => {
    const cx = (windowBounds.xMin + windowBounds.xMax) / 2;
    const cy = (windowBounds.yMin + windowBounds.yMax) / 2;
    const halfW = ((windowBounds.xMax - windowBounds.xMin) / 2) * factor;
    const halfH = ((windowBounds.yMax - windowBounds.yMin) / 2) * factor;
    onWindowChange({
      xMin: Number((cx - halfW).toFixed(3)),
      xMax: Number((cx + halfW).toFixed(3)),
      yMin: Number((cy - halfH).toFixed(3)),
      yMax: Number((cy + halfH).toFixed(3)),
    });
  };

  const currentFlowNode =
    config.kind === 'flowchart' ? config.flowNodes?.[cursorIndex] : undefined;
  const currentFlowBranches =
    config.kind === 'flowchart' && currentFlowNode
      ? (config.flowEdges ?? []).filter((e) => e.from === currentFlowNode.id)
      : [];

  const freqNorm = liveFreq > 0 ? Math.max(0.16, Math.min(1, (liveFreq - 200) / 800)) : 0.1;
  const barHeights = [0.42, 0.72, 1.0, 0.85, 0.65, 0.92, 0.48];
  const displayedY = liveYValue ?? activePoint?.y ?? null;
  const isNegativeNow = displayedY !== null && displayedY < 0;
  const ySpanVal = maxY - minY;
  const pitchZone =
    displayedY === null
      ? 'Ready'
      : !Number.isFinite(ySpanVal) || Math.abs(ySpanVal) < 1e-9
        ? 'Middle Pitch'
        : (displayedY - minY) / ySpanVal > 0.67
          ? 'High Pitch'
          : (displayedY - minY) / ySpanVal > 0.33
            ? 'Middle Pitch'
            : 'Low Pitch';

  const dividerCls = darkMode ? 'border-slate-800' : 'border-slate-200';
  const subtleBtnCls = darkMode
    ? 'bg-slate-800/80 text-slate-200 hover:bg-slate-800'
    : 'bg-slate-200/70 text-slate-800 hover:bg-slate-200';
  const segWrapCls = darkMode ? 'bg-slate-900' : 'bg-slate-200/80';

  return (
    <div className={isFullScreen ? 'flex flex-col h-screen w-full overflow-hidden' : 'flex flex-col'}>
      {/* Stage Title & Visual Overlays */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-6 ${
          isFullScreen ? 'py-2.5' : 'py-4'
        } ${dividerCls} ${darkMode ? 'bg-[#0F172A]' : 'bg-slate-50/70'}`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className={darkMode ? 'font-semibold text-sky-400' : 'font-semibold text-sky-700'}>
              {config.subject}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className={darkMode ? 'text-slate-400' : 'text-slate-600'}>
              {config.subtitle}
            </span>
          </div>
          <h1
            className={`mt-0.5 truncate text-xl font-bold tracking-tight ${
              darkMode ? 'text-slate-50' : 'text-slate-900'
            }`}
          >
            {config.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(config.kind === 'cartesian' || config.kind === 'dual') && (
            <>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={onToggleTangent}
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  showTangent
                    ? darkMode
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-emerald-100 text-emerald-900'
                    : subtleBtnCls
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Show Slope</span>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={onToggleArea}
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  showArea
                    ? darkMode
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'bg-sky-100 text-sky-900'
                    : subtleBtnCls
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Shade Area</span>
              </motion.button>
            </>
          )}
        </div>
      </div>

      {/* Interactive Canvas or Semantic Coordinate Table */}
      <div
        ref={containerRef}
        className={
          isFullScreen
            ? 'relative flex-1 min-h-[260px] overflow-hidden select-none'
            : 'relative h-[330px] sm:h-[370px] lg:h-[390px] overflow-hidden select-none'
        }
      >
        {showTable ? (
          <div
            className={`flex h-full w-full flex-col select-text ${
              darkMode ? 'bg-[#0B1120] text-slate-100' : 'bg-white text-slate-900'
            }`}
          >
            <div
              className={`flex items-center justify-between gap-2 border-b px-4 py-2 ${dividerCls} ${
                darkMode ? 'bg-[#0F172A]' : 'bg-slate-50'
              }`}
            >
              <span className="text-xs font-bold">
                Coordinates Table ({primarySeries?.points.length ?? 0} points · Click any row to hear)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleFullScreen}
                  aria-pressed={isFullScreen}
                  title={isFullScreen ? 'Exit Classroom Full Screen (F or Esc)' : 'Classroom Full Screen (F)'}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isFullScreen
                      ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      : darkMode
                        ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        : 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                  }`}
                >
                  {isFullScreen ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isFullScreen ? 'Exit Full Screen' : 'Full Screen [F]'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTable}
                  aria-pressed={showTable}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LineChart className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>View as Graph</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-left text-xs font-mono tabular-nums">
                <caption className="sr-only">
                  {config.subject}: {config.title} ({config.xLabel} vs {config.yLabel})
                </caption>
                <thead
                  className={`sticky top-0 z-10 border-b font-sans text-xs font-bold ${dividerCls} ${
                    darkMode ? 'bg-slate-900 text-slate-200' : 'bg-slate-100 text-slate-900'
                  }`}
                >
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      X ({config.xLabel}
                      {config.xUnit ? `, ${config.xUnit}` : ''})
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Y ({seriesList.length > 1 ? primarySeries?.name || config.yLabel : config.yLabel}
                      {config.yUnit ? `, ${config.yUnit}` : ''})
                    </th>
                    {seriesList.length > 1 && (
                      <th scope="col" className="px-4 py-2.5">
                        Second Line Y ({seriesList[1].name || 'Line B'})
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className={`divide-y ${dividerCls}`}>
                  {(primarySeries?.points ?? []).map((pt, idx) => {
                    const isActive = idx === cursorIndex;
                    const ptB = seriesList[1]?.points[idx];
                    return (
                      <tr
                        key={`${idx}-${pt.x}`}
                        tabIndex={0}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => onScrubIndex(idx, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onScrubIndex(idx, true);
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? darkMode
                              ? 'bg-sky-500/20 text-sky-200 font-bold'
                              : 'bg-sky-100 text-sky-950 font-bold'
                            : darkMode
                              ? 'hover:bg-slate-800/60 text-slate-200'
                              : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <td className="px-4 py-2">
                          {pt.label ? `${pt.label} (${fmtNum(pt.x)})` : fmtNum(pt.x)}
                        </td>
                        <td className="px-4 py-2">{fmtNum(pt.y)}</td>
                        {seriesList.length > 1 && (
                          <td className="px-4 py-2">{ptB ? fmtNum(ptB.y) : '—'}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <>
            <canvas
              id="graph-canvas"
              ref={canvasRef}
              tabIndex={0}
              role="application"
              aria-roledescription="interactive audio graph"
              aria-label={`Interactive graph for ${config.title}. Press Space to listen slowly, or left and right arrows to move step by step.`}
              aria-valuetext={ariaAnnouncement || `${config.title} ready`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                dragRef.current.mode = null;
                setHoverPoint(null);
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="h-full w-full cursor-crosshair touch-none block focus-visible:outline-2 focus-visible:outline-sky-700 dark:focus-visible:outline-sky-400"
            />

            {ripples.map((r) => (
              <motion.span
                key={r.id}
                initial={{ scale: 0.3, opacity: 0.95 }}
                animate={{ scale: 2.8, opacity: 0 }}
                transition={{ duration: 0.62, ease: 'easeOut' }}
                style={{ left: r.px - 18, top: r.py - 18 }}
                className="pointer-events-none absolute h-9 w-9 rounded-full border-2 border-sky-400"
              />
            ))}

            {hoverPoint && (
              <div
                style={{
                  left: Math.min(size.width - 180, Math.max(12, hoverPoint.px + 12)),
                  top: Math.max(12, hoverPoint.py - 36),
                }}
                className={`pointer-events-none absolute rounded-md px-2.5 py-1 font-mono text-[11px] shadow-sm tabular-nums ${
                  darkMode
                    ? 'bg-slate-900/95 text-slate-100'
                    : 'bg-slate-900 text-white'
                }`}
              >
                {hoverPoint.label
                  ? `${hoverPoint.label} · ${fmtNum(hoverPoint.y)}`
                  : `${config.xLabel}: ${fmtNum(hoverPoint.x)} | ${config.yLabel}: ${fmtNum(hoverPoint.y)}`}
              </div>
            )}

            {currentFlowBranches.length > 1 && config.flowNodes && (
              <div
                className={`absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 shadow-md ${
                  darkMode ? 'bg-slate-900/95' : 'bg-white/95'
                }`}
              >
                <span className={`inline-flex items-center gap-1 text-xs font-semibold ${darkMode ? 'text-amber-400' : 'text-amber-800'}`}>
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  Pick a Path:
                </span>
                {currentFlowBranches.map((edge) => {
                  const targetIdx = config.flowNodes!.findIndex((n) => n.id === edge.to);
                  if (targetIdx < 0) return null;
                  return (
                    <button
                      key={edge.to}
                      type="button"
                      onClick={() => onScrubIndex(targetIdx, true)}
                      className="h-9 rounded-md bg-sky-500 px-3 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                    >
                      {edge.label || config.flowNodes![targetIdx].label} →
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className={`absolute top-3 right-3 flex items-center gap-0.5 rounded-lg p-1 shadow-sm ${
                darkMode ? 'bg-slate-900/90' : 'bg-slate-100/95'
              }`}
            >
              <button
                type="button"
                onClick={() => zoomBy(1.3)}
                title="Zoom out"
                aria-label="Zoom out"
                className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  darkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.75)}
                title="Zoom in"
                aria-label="Zoom in"
                className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  darkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onResetWindow}
                title="Reset zoom"
                aria-label="Reset zoom"
                className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  darkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <span
                aria-hidden="true"
                className={`mx-1 h-5 w-px ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`}
              />
              <button
                type="button"
                onClick={onToggleFullScreen}
                aria-pressed={isFullScreen}
                title={isFullScreen ? 'Exit Classroom Full Screen (F or Esc)' : 'Classroom Full Screen (F)'}
                className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isFullScreen
                    ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                    : darkMode
                      ? 'text-slate-200 hover:bg-slate-800'
                      : 'text-slate-800 hover:bg-white'
                }`}
              >
                {isFullScreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isFullScreen ? 'Exit Full Screen' : 'Full Screen [F]'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleTable}
                aria-pressed={showTable}
                title="View plotted coordinates in an accessible table"
                className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  darkMode
                    ? 'text-slate-200 hover:bg-slate-800'
                    : 'text-slate-800 hover:bg-white'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>View as Table</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Smooth Playhead Scrubber Bar */}
      {totalPoints > 1 && (
        <div
          className={`flex items-center gap-3 border-t px-6 py-2 ${dividerCls} ${
            darkMode ? 'bg-[#0F172A]' : 'bg-slate-50'
          }`}
        >
          <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
            Slide
          </span>
          <input
            type="range"
            min={0}
            max={totalPoints - 1}
            value={Math.min(cursorIndex, totalPoints - 1)}
            onChange={(e) => onScrubIndex(Number(e.target.value), false)}
            aria-label="Slide across graph points"
            className="w-full accent-sky-500 cursor-pointer"
          />
          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
            {cursorIndex + 1}/{totalPoints}
          </span>
        </div>
      )}

      {/* Organized Button Control Deck (Clean Groups, Zero Box Clutter) */}
      <div
        className={`space-y-3 border-t px-6 ${isFullScreen ? 'py-3 shrink-0' : 'py-4'} ${dividerCls} ${
          darkMode ? 'bg-[#0F172A]' : 'bg-slate-50/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Group 1: Listen & Step */}
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-sky-500 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isPlaying ? 'Pause [Space]' : 'Listen Slowly [Space]'}</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => onStepPoint(-1)}
              aria-label="Step back one point (Left arrow)"
              className={`inline-flex h-11 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${subtleBtnCls}`}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back [←]</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => onStepPoint(1)}
              aria-label="Step forward one point (Right arrow)"
              className={`inline-flex h-11 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${subtleBtnCls}`}
            >
              <span>Forward [→]</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={onNextLandmark}
              className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                darkMode
                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  : 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
              }`}
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>Next Key Spot</span>
            </motion.button>

            {seriesList.length > 1 && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={onSwitchSeries}
                aria-label="Switch active line between Line A and Line B (Up or Down arrow)"
                className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeSeriesIdx === 1
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : darkMode
                      ? 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                      : 'bg-sky-100 text-sky-900 hover:bg-sky-200'
                }`}
              >
                <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                <span>Switch Line ({activeSeriesIdx === 0 ? 'A' : 'B'}) [↑/↓]</span>
              </motion.button>
            )}
          </div>

          {/* Group 2: Repeat, Mute & Live Coordinates in Full Screen */}
          <div className="flex flex-wrap items-center gap-2">
            {isFullScreen && (
              <div
                aria-live="polite"
                aria-atomic="true"
                className={`hidden md:flex items-center gap-3 px-2 font-mono text-xs tabular-nums ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <span>
                  {config.xLabel}:{' '}
                  <strong>
                    {activePoint ? fmtNum(activePoint.x) : '—'}
                    {config.xUnit ? ` ${config.xUnit}` : ''}
                  </strong>
                </span>
                <span>
                  {config.yLabel}:{' '}
                  <strong
                    className={
                      isNegativeNow
                        ? darkMode
                          ? 'text-amber-400'
                          : 'text-amber-800'
                        : darkMode
                          ? 'text-sky-400'
                          : 'text-sky-800'
                    }
                  >
                    {displayedY !== null
                      ? `${fmtNum(displayedY)}${config.yUnit ? ` ${config.yUnit}` : ''}`
                      : '—'}
                  </strong>
                </span>
              </div>
            )}

            {!isFullScreen && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={onToggleLoop}
                aria-pressed={loopEnabled}
                title="Repeat the graph sound over and over to memorize it"
                className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  loopEnabled
                    ? 'bg-amber-500 text-slate-950'
                    : subtleBtnCls
                }`}
              >
                <Repeat className="h-4 w-4" aria-hidden="true" />
                <span>{loopEnabled ? 'Repeat On' : 'Repeat'}</span>
              </motion.button>
            )}

            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Turn sound on (M)' : 'Mute sound (M)'}
              className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMuted
                  ? darkMode
                    ? 'bg-rose-500/25 text-rose-300'
                    : 'bg-rose-100 text-rose-900'
                  : subtleBtnCls
              }`}
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{isMuted ? 'Muted [M]' : 'Sound On [M]'}</span>
            </motion.button>

            {isFullScreen && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={onToggleFullScreen}
                className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${subtleBtnCls}`}
              >
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
                <span>Exit Full Screen [Esc]</span>
              </motion.button>
            )}
          </div>
        </div>

        {/* Group 3: Speed Track, Scale Check, and Line Selector */}
        {!isFullScreen && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`text-xs font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Speed:
            </span>
            <div
              role="group"
              aria-label="Listening speed"
              className={`inline-flex items-center gap-1 rounded-lg p-1 ${segWrapCls}`}
            >
              {(
                [
                  [0.5, 'Very Slow'],
                  [0.75, 'Easy'],
                  [1, 'Normal'],
                  [1.5, 'Fast'],
                ] as const
              ).map(([spd, lbl]) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onSweepSpeedChange(spd)}
                  className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    sweepSpeed === spd
                      ? darkMode
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white text-slate-900 shadow-xs'
                      : darkMode
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {seriesList.length > 1 && (
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Hear:
              </span>
              <div
                role="group"
                aria-label="Which line to hear"
                className={`inline-flex items-center gap-1 rounded-lg p-1 ${segWrapCls}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (dualSimultaneous) onToggleDualSimultaneous();
                    onSelectSeriesIdx(0);
                  }}
                  className={`h-8 rounded-md px-2.5 text-xs font-semibold cursor-pointer ${
                    !dualSimultaneous && activeSeriesIdx === 0
                      ? 'bg-sky-500 text-slate-950'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-slate-600'
                  }`}
                >
                  Line A
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (dualSimultaneous) onToggleDualSimultaneous();
                    onSelectSeriesIdx(1);
                  }}
                  className={`h-8 rounded-md px-2.5 text-xs font-semibold cursor-pointer ${
                    !dualSimultaneous && activeSeriesIdx === 1
                      ? 'bg-amber-500 text-slate-950'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-slate-600'
                  }`}
                >
                  Line B
                </button>
                <button
                  type="button"
                  onClick={onToggleDualSimultaneous}
                  className={`h-8 rounded-md px-2.5 text-xs font-semibold cursor-pointer ${
                    dualSimultaneous
                      ? 'bg-emerald-500 text-slate-950'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-slate-600'
                  }`}
                >
                  Both Together
                </button>
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Animated Live Stereo Ear & Musical Wave Strip */}
      {!isFullScreen && (
      <>
      <div
        className={`flex flex-wrap items-center justify-between gap-4 border-t px-6 py-2.5 text-xs ${dividerCls} ${
          darkMode ? 'bg-[#0B1120]' : 'bg-white'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className={`font-medium ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            Left Ear
          </span>
          <div
            className={`relative h-2.5 w-24 rounded-full ${
              darkMode ? 'bg-slate-800' : 'bg-slate-200'
            }`}
          >
            <motion.div
              animate={{ left: `${((livePan + 1) / 2) * 84}%` }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="absolute top-0 h-2.5 w-4 rounded-full bg-sky-500"
            />
          </div>
          <span className={`font-medium ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            Right Ear
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-end gap-1 h-5" aria-hidden="true">
            {barHeights.map((mult, idx) => (
              <motion.span
                key={idx}
                animate={{
                  scaleY:
                    !isMuted && (isPlaying || liveFreq > 0)
                      ? Math.max(0.25, freqNorm * mult)
                      : 0.25,
                }}
                transition={{ duration: 0.12 }}
                style={{ originY: 1 }}
                className={`h-4 w-1 rounded-sm ${
                  isMuted
                    ? 'bg-slate-500'
                    : isNegativeNow
                      ? 'bg-amber-500'
                      : isPlaying
                        ? 'bg-sky-500'
                        : 'bg-emerald-500'
                }`}
              />
            ))}
          </div>
          <span
            className={`font-semibold ${
              isNegativeNow
                ? darkMode
                  ? 'text-amber-400'
                  : 'text-amber-800'
                : darkMode
                  ? 'text-slate-300'
                  : 'text-slate-700'
            }`}
          >
            {isNegativeNow ? 'Below Zero (Warm Low Hum)' : pitchZone}
          </span>
        </div>

        <div
          aria-live="polite"
          aria-atomic="true"
          className={`flex flex-wrap items-center gap-4 font-mono tabular-nums ${
            darkMode ? 'text-slate-200' : 'text-slate-800'
          }`}
        >
          <span>
            {config.xLabel}:{' '}
            <strong>
              {activePoint ? fmtNum(activePoint.x) : '—'}
              {config.xUnit ? ` ${config.xUnit}` : ''}
            </strong>
          </span>
          <span>
            {config.yLabel}:{' '}
            <strong
              className={
                isNegativeNow
                  ? darkMode
                    ? 'text-amber-400'
                    : 'text-amber-800'
                  : darkMode
                    ? 'text-sky-400'
                    : 'text-sky-800'
              }
            >
              {displayedY !== null
                ? `${fmtNum(displayedY)}${config.yUnit ? ` ${config.yUnit}` : ''}`
                : '—'}
            </strong>
          </span>
        </div>
      </div>

      {/* Box-Free, Plain-English "Understand This Graph" Editorial Section */}
      <section
        id="easy-guide-section"
        aria-label="Simple explanation of axes, what is measured, and how and why the graph changes"
        className={`border-t px-6 py-6 ${dividerCls} ${
          darkMode ? 'bg-[#0B1120]' : 'bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-dashed border-slate-300/60 dark:border-slate-800">
          <div>
            <h2
              className={`text-lg font-bold tracking-tight ${
                darkMode ? 'text-slate-50' : 'text-slate-900'
              }`}
            >
              Understand This Graph
            </h2>
            <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              What each direction means, what this graph shows, and the story behind the shape
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onSpeakSummary}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-sky-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>Explain Out Loud</span>
            </motion.button>
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={handleExportPdfClick}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                pdfDownloaded
                  ? 'bg-emerald-500 text-slate-950'
                  : subtleBtnCls
              }`}
            >
              {pdfDownloaded ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{pdfDownloaded ? 'PDF downloaded!' : 'Export Study Packet (PDF)'}</span>
            </motion.button>
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              disabled={isExportingWav}
              onClick={onExportAudioWav}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer ${subtleBtnCls}`}
            >
              <FileAudio className="h-4 w-4" aria-hidden="true" />
              <span>{isExportingWav ? 'Saving Audio...' : 'Download Audio (.wav)'}</span>
            </motion.button>
          </div>
        </div>

        <>
            {/* Clean Open 3-Column Axis & Measurement Row (Zero Box Borders) */}
            <div
              className={`grid gap-6 py-5 border-b sm:grid-cols-3 ${dividerCls}`}
            >
              <div className="space-y-1">
                <p className={`text-xs font-bold ${darkMode ? 'text-sky-400' : 'text-sky-800'}`}>
                  → Left-to-Right (X-Axis): {config.xLabel}
                  {config.xUnit ? ` (${config.xUnit})` : ''}
                </p>
                <p className={`text-[13px] leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {config.xDefinition || `Counts ${config.xLabel} moving from left to right.`}
                </p>
              </div>

              <div className="space-y-1">
                <p className={`text-xs font-bold ${darkMode ? 'text-amber-400' : 'text-amber-800'}`}>
                  ↑ Up-and-Down (Y-Axis): {config.yLabel}
                  {config.yUnit ? ` (${config.yUnit})` : ''}
                </p>
                <p className={`text-[13px] leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {config.yDefinition || `Shows how high or low ${config.yLabel} goes.`}
                </p>
              </div>

              <div className="space-y-1">
                <p className={`text-xs font-bold ${darkMode ? 'text-emerald-400' : 'text-emerald-800'}`}>
                  ◎ What This Graph Shows:
                </p>
                <p className={`text-[13px] leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {config.measuresSummary || config.subtitle}
                </p>
              </div>
            </div>

            {/* Open Story of This Graph + Clickable Interactive Phase Chips */}
            {insights.domainInterpretation && insights.domainInterpretation.trim().length > 0 && (
              <div className={`pt-5 space-y-3 ${insights.landmarks.length > 0 ? `pb-5 border-b ${dividerCls}` : ''}`}>
                <p className={`text-xs font-bold ${darkMode ? 'text-sky-400' : 'text-sky-800'}`}>
                  The Story of This Graph:
                </p>
                <p
                  className={`max-w-3xl text-sm leading-relaxed ${
                    darkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  {insights.domainInterpretation}
                </p>

                {insights.phases.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {insights.phases.map((phase, idx) => {
                      const arrow =
                        phase.direction === 'rising' ? '↗' : phase.direction === 'falling' ? '↘' : '→';
                      const labelWord =
                        phase.direction === 'rising'
                          ? 'Goes up'
                          : phase.direction === 'falling'
                            ? 'Goes down'
                            : 'Stays flat';
                      return (
                        <motion.button
                          key={`${phase.startX}-${idx}`}
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          onClick={() => onPlayPhase(phase)}
                          title={`Click to hear ${phase.summary}`}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                            darkMode
                              ? 'bg-slate-800/80 text-slate-200 hover:bg-sky-500/20 hover:text-sky-300'
                              : 'bg-slate-100 text-slate-800 hover:bg-sky-100 hover:text-sky-900'
                          }`}
                        >
                          <span aria-hidden="true">{arrow}</span>
                          <span>
                            {labelWord} ({fmtNum(phase.startX)}–{fmtNum(phase.endX)}
                            {config.xUnit ? ` ${config.xUnit}` : ''})
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Key Spots Click-to-Jump Strip */}
            {insights.landmarks.length > 0 && (
              <div className="pt-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <p className={`font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                    Key Spots (Click Any Spot to Hear It)
                  </p>
                  <span className={`font-mono tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {insights.landmarks.length} spots
                  </span>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {insights.landmarks.map((lm) => (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => onJumpToLandmark(lm)}
                      className={`group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                        darkMode
                          ? 'bg-slate-900/70 hover:bg-slate-800'
                          : 'bg-slate-100/80 hover:bg-sky-50'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`mt-0.5 text-xs font-bold shrink-0 ${
                            lm.type === 'max' || lm.type === 'intersection'
                              ? darkMode
                                ? 'text-emerald-300'
                                : 'text-emerald-800'
                              : lm.type === 'min' || lm.type === 'asymptote'
                                ? darkMode
                                  ? 'text-amber-300'
                                  : 'text-amber-800'
                                : darkMode
                                  ? 'text-sky-300'
                                  : 'text-sky-800'
                          }`}
                          aria-hidden="true"
                        >
                          {lm.symbol}
                        </span>
                        <div className="min-w-0">
                          <p className={`truncate text-xs font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                            {lm.label}
                          </p>
                          <p className={`truncate text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                            {lm.detail}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          darkMode ? 'text-sky-300' : 'text-sky-800'
                        }`}
                      >
                        Hear →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
      </section>
      </>
      )}
    </div>
  );
}

import type {
  GraphInsights,
  GraphLandmark,
  GraphPoint,
  GraphSeries,
  StemGraphConfig,
  VariationPhase,
} from '../types/graph';
import { computeLinearRegression } from './mathParser';

function cleanZero(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Object.is(n, -0) || Math.abs(n) < 0.01 ? 0 : n;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const cz = cleanZero(n);
  const rounded = cleanZero(Number(cz.toFixed(2)));
  return rounded.toString();
}

function unitStr(unit: string): string {
  return unit ? ` ${unit}` : '';
}

export function formatSpokenUnit(unit: string): string {
  const clean = unit.trim();
  if (!clean) return '';
  const map: Record<string, string> = {
    'm/s': 'meters per second',
    s: 'seconds',
    ms: 'milliseconds',
    m: 'meters',
    cm: 'centimeters',
    '°C': 'degrees Celsius',
    'kJ/mol': 'energy units',
    kJ: 'heat units',
    mV: 'millivolts',
    mL: 'milliliters',
    L: 'liters',
    atm: 'pressure units',
    rad: 'steps',
    steps: 'steps',
    '%': 'percent',
    $: 'dollars',
    hrs: 'hours',
    pts: 'points',
    ops: 'computer steps',
    units: 'units',
    u: 'units',
    val: 'units',
    pH: 'pH',
    ATP: 'energy packs',
    step: 'step',
    count: 'students',
    sector: 'slice',
  };
  return map[clean] ?? clean;
}

export function analyzeGraph(
  config: StemGraphConfig,
  seriesList: GraphSeries[],
): GraphInsights {
  if (config.kind === 'flowchart' && config.flowNodes && config.flowNodes.length > 0) {
    const edges = config.flowEdges ?? [];
    const landmarks: GraphLandmark[] = config.flowNodes.map((n, idx) => {
      const outgoing = edges.filter((e) => e.from === n.id);
      const branchNote =
        outgoing.length > 1
          ? ` Picks between ${outgoing.map((o) => o.label || o.to).join(' or ')}.`
          : '';
      return {
        id: `flow-${n.id}`,
        type:
          idx === 0
            ? 'yIntercept'
            : outgoing.length > 1
              ? 'intersection'
              : idx === config.flowNodes!.length - 1
                ? 'max'
                : 'plateau',
        label: n.label,
        detail: `${n.description}${branchNote}`,
        x: Number((n.xNorm * 10).toFixed(2)),
        y: Number((n.yNorm * 10).toFixed(2)),
        seriesId: 'flow',
        pointIndex: idx,
        symbol: outgoing.length > 1 ? '⑂' : '◆',
      };
    });

    return {
      phases: [],
      variationHeadline: `A ${config.flowNodes.length}-step picture trail moving from left to right.`,
      domainInterpretation:
        config.whyItVaries ||
        'Follow the trail from left to right like stepping stones across a stream. At the signpost fork, one path leads to big power while the other takes a quick backup route!',
      landmarks,
    };
  }

  const primary = seriesList[0];
  const secondary = seriesList[1];
  if (!primary || primary.points.length < 2) {
    return {
      phases: [],
      variationHeadline: '',
      domainInterpretation: '',
      landmarks: [],
    };
  }

  const pts = primary.points;
  const xU = unitStr(config.xUnit);
  const yU = unitStr(config.yUnit);
  const landmarks: GraphLandmark[] = [];

  // Pie chart analysis
  if (config.kind === 'pie') {
    const total = pts.reduce((acc, p) => acc + Math.max(0, p.y), 0);
    let maxIdx = 0;
    let minIdx = 0;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].y > pts[maxIdx].y) maxIdx = i;
      if (pts[i].y < pts[minIdx].y) minIdx = i;
    }

    pts.forEach((p, idx) => {
      const pct = total > 0 ? Math.round((Math.max(0, p.y) / total) * 100) : p.y;
      landmarks.push({
        id: `pie-${idx}`,
        type: idx === maxIdx ? 'max' : idx === minIdx ? 'min' : 'plateau',
        label: p.label || `Slice ${idx + 1} (${pct}%)`,
        detail: `Takes up ${pct}% of the whole circle!`,
        x: p.x,
        y: p.y,
        seriesId: primary.id,
        pointIndex: idx,
        symbol: idx === maxIdx ? '▲' : idx === minIdx ? '▼' : '●',
      });
    });

    const sliceSummary = pts
      .map((p) => {
        const pct = total > 0 ? Math.round((Math.max(0, p.y) / total) * 100) : p.y;
        return `${p.label || `Slice ${p.x}`} (${pct}%)`;
      })
      .join(', ');

    return {
      phases: [],
      variationHeadline: `Biggest slice: ${pts[maxIdx].label || fmt(pts[maxIdx].y)} · Smallest slice: ${pts[minIdx].label || fmt(pts[minIdx].y)}.`,
      domainInterpretation:
        config.whyItVaries ||
        `Picture cutting a whole pizza into ${pts.length} slices: ${sliceSummary}. Bigger slices play higher, brighter musical notes!`,
      landmarks,
    };
  }

  // 1. Highest & Lowest spots
  let maxIdx = 0;
  let minIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].y > pts[maxIdx].y) maxIdx = i;
    if (pts[i].y < pts[minIdx].y) minIdx = i;
  }

  landmarks.push({
    id: 'global-max',
    type: 'max',
    label: `Highest Peak (${fmt(pts[maxIdx].y)}${yU})`,
    detail: 'The curve reaches its very top peak here.',
    x: cleanZero(pts[maxIdx].x),
    y: cleanZero(pts[maxIdx].y),
    seriesId: primary.id,
    pointIndex: maxIdx,
    symbol: '▲',
  });

  landmarks.push({
    id: 'global-min',
    type: 'min',
    label: `Lowest Spot (${fmt(pts[minIdx].y)}${yU})`,
    detail: 'The line drops down to its lowest spot right here.',
    x: cleanZero(pts[minIdx].x),
    y: cleanZero(pts[minIdx].y),
    seriesId: primary.id,
    pointIndex: minIdx,
    symbol: '▼',
  });

  // 2. Starting point
  let yIntIdx = 0;
  let bestZeroDist = Math.abs(pts[0].x);
  for (let i = 1; i < pts.length; i++) {
    const d = Math.abs(pts[i].x);
    if (d < bestZeroDist) {
      bestZeroDist = d;
      yIntIdx = i;
    }
  }
  const hasOrigin =
    config.kind !== 'polar' &&
    config.kind !== 'parametric' &&
    bestZeroDist <= Math.max(0.5, Math.abs(pts[pts.length - 1].x - pts[0].x) * 0.06);
  const startIdx = hasOrigin ? yIntIdx : 0;
  landmarks.push({
    id: 'y-intercept',
    type: 'yIntercept',
    label: hasOrigin
      ? `Starts at Zero (${fmt(pts[startIdx].y)}${yU})`
      : `Starting Spot (${fmt(pts[0].y)}${yU})`,
    detail: 'The path begins right here on the starting line.',
    x: cleanZero(pts[startIdx].x),
    y: cleanZero(pts[startIdx].y),
    seriesId: primary.id,
    pointIndex: startIdx,
    symbol: '◆',
  });

  // 3. Crosses zero, big jumps, flat rests
  let maxSlopeAbs = 0;
  let steepStartIdx = 0;
  let steepEndIdx = 1;
  const xSpan = Math.max(1e-6, Math.abs(pts[pts.length - 1].x - pts[0].x));
  const ySpan = Math.max(1e-6, pts[maxIdx].y - pts[minIdx].y);
  const flatThreshold = (ySpan / xSpan) * 0.04;

  let plateauStart: number | null = null;
  let lastZeroX: number | null = null;
  let gapCount = 0;
  const isLoop = config.kind === 'polar' || config.kind === 'parametric';

  for (let i = 1; i < pts.length; i++) {
    const p1 = pts[i - 1];
    const p2 = pts[i];

    if (p2.gapBefore) {
      if (gapCount < 2) {
        gapCount++;
        landmarks.push({
          id: `gap-${i}`,
          type: 'asymptote',
          label: `Big Break near ${fmt((p1.x + p2.x) / 2)}${xU}`,
          detail: 'The path splits and jumps across a gap here.',
          x: cleanZero(p2.x),
          y: cleanZero(p2.y),
          seriesId: primary.id,
          pointIndex: i,
          symbol: '⊘',
        });
      }
      plateauStart = null;
      continue;
    }

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const trueDx = Math.abs(dx);
    const hasDistinctX = trueDx > 1e-9 && trueDx > xSpan * 1e-4;
    const slope = !isLoop && hasDistinctX ? dy / dx : 0;
    const absSlope = Number.isFinite(slope) ? Math.abs(slope) : 0;

    if (!isLoop && hasDistinctX && Number.isFinite(absSlope) && absSlope > maxSlopeAbs) {
      maxSlopeAbs = absSlope;
      steepStartIdx = i - 1;
      steepEndIdx = i;
    }

    if (
      !isLoop &&
      ((p1.y < 0 && p2.y > 0) ||
        (p1.y > 0 && p2.y < 0) ||
        (cleanZero(p2.y) === 0 && i > 0 && cleanZero(p1.y) !== 0))
    ) {
      const frac = Math.abs(p2.y - p1.y) > 1e-7 ? Math.abs(p1.y) / Math.abs(p2.y - p1.y) : 0.5;
      const zx = cleanZero(Number((p1.x + dx * frac).toFixed(2)));
      const alreadyRecorded =
        lastZeroX !== null && Math.abs(zx - lastZeroX) < xSpan * 0.015;
      if (!alreadyRecorded) {
        lastZeroX = zx;
        landmarks.push({
          id: `zero-${i}`,
          type: 'zero',
          label: `Crosses Zero (${fmt(zx)}${xU})`,
          detail: 'The line crosses the zero line right here.',
          x: zx,
          y: 0,
          seriesId: primary.id,
          pointIndex: i,
          symbol: '●',
        });
      }
    }

    if (!isLoop) {
      const isFlat = absSlope <= flatThreshold && Math.abs(dy) <= ySpan * 0.015;
      if (isFlat) {
        if (plateauStart === null) plateauStart = i - 1;
      } else if (plateauStart !== null) {
        if (i - 1 - plateauStart >= 1 && Math.abs(pts[i - 1].x - pts[plateauStart].x) >= xSpan * 0.05) {
          const midIdx = Math.floor((plateauStart + i - 1) / 2);
          landmarks.push({
            id: `plateau-${plateauStart}`,
            type: 'plateau',
            label: `Flat Pause (${fmt(pts[midIdx].y)}${yU})`,
            detail: 'Stays completely flat and steady along this stretch.',
            x: cleanZero(pts[midIdx].x),
            y: cleanZero(pts[midIdx].y),
            seriesId: primary.id,
            pointIndex: midIdx,
            symbol: '▬',
          });
        }
        plateauStart = null;
      }
    }
  }

  if (!isLoop && plateauStart !== null && pts.length - 1 - plateauStart >= 1) {
    const midIdx = Math.floor((plateauStart + pts.length - 1) / 2);
    if (Math.abs(pts[pts.length - 1].x - pts[plateauStart].x) >= xSpan * 0.05) {
      landmarks.push({
        id: 'plateau-end',
        type: 'plateau',
        label: `Flat Pause (${fmt(pts[midIdx].y)}${yU})`,
        detail: 'Stays completely flat and steady along this stretch.',
        x: cleanZero(pts[midIdx].x),
        y: cleanZero(pts[midIdx].y),
        seriesId: primary.id,
        pointIndex: midIdx,
        symbol: '▬',
      });
    }
  }

  if (maxSlopeAbs > flatThreshold && !isLoop) {
    const pStart = pts[steepStartIdx];
    const pEnd = pts[steepEndIdx];
    const midX = cleanZero(Number(((pStart.x + pEnd.x) / 2).toFixed(2)));
    const midY = cleanZero(Number(((pStart.y + pEnd.y) / 2).toFixed(2)));
    landmarks.push({
      id: 'steepest-slope',
      type: 'steepest',
      label: `Fastest Jump (${fmt(pStart.x)}–${fmt(pEnd.x)}${xU})`,
      detail: 'The line climbs or drops its fastest right here!',
      x: midX,
      y: midY,
      seriesId: primary.id,
      pointIndex: steepEndIdx,
      symbol: '⚡',
    });
  }

  // 4. Crossing points between Line A & Line B
  if (secondary && secondary.points.length >= 2) {
    let crossCount = 0;
    const minLen = Math.min(pts.length, secondary.points.length);
    for (let i = 1; i < minLen; i++) {
      const a1 = pts[i - 1];
      const a2 = pts[i];
      const b1 = secondary.points[i - 1];
      const b2 = secondary.points[i];
      if (a2.gapBefore || b2.gapBefore) continue;
      const d1 = a1.y - b1.y;
      const d2 = a2.y - b2.y;
      if ((d1 < 0 && d2 > 0) || (d1 > 0 && d2 < 0) || (d2 === 0 && d1 !== 0)) {
        if (crossCount < 5) {
          crossCount++;
          const frac = Math.abs(d2 - d1) > 1e-7 ? Math.abs(d1) / Math.abs(d2 - d1) : 0.5;
          const ix = cleanZero(Number((a1.x + (a2.x - a1.x) * frac).toFixed(2)));
          const iy = cleanZero(Number((a1.y + (a2.y - a1.y) * frac).toFixed(2)));
          landmarks.push({
            id: `cross-${i}`,
            type: 'intersection',
            label: `Both Lines Meet (${fmt(ix)}${xU}, ${fmt(iy)}${yU})`,
            detail: 'Both lines cross at the exact same spot!',
            x: ix,
            y: iy,
            seriesId: primary.id,
            pointIndex: i,
            symbol: '✕',
          });
        }
      }
    }
  }

  // 5. Simple Trend Steps ("How It Moves")
  const phases: VariationPhase[] = [];
  if (!isLoop) {
    const step = Math.max(1, Math.floor(pts.length / 24));
    const sampledIndices: number[] = [];
    for (let i = 0; i < pts.length; i += step) sampledIndices.push(i);
    if (sampledIndices[sampledIndices.length - 1] !== pts.length - 1) {
      sampledIndices.push(pts.length - 1);
    }

    let currentDir: 'rising' | 'falling' | 'flat' | null = null;
    let phaseStartIdx = sampledIndices[0];

    for (let i = 1; i < sampledIndices.length; i++) {
      const prevIdx = sampledIndices[i - 1];
      const currIdx = sampledIndices[i];
      const prev = pts[prevIdx];
      const curr = pts[currIdx];

      if (curr.gapBefore) {
        if (currentDir) {
          phases.push(
            makePhase(currentDir, pts[phaseStartIdx], prev, phaseStartIdx, prevIdx, xU, yU),
          );
          currentDir = null;
        }
        phaseStartIdx = currIdx;
        continue;
      }

      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const slope = Math.abs(dx) > 1e-9 ? dy / dx : 0;
      const dir: 'rising' | 'falling' | 'flat' =
        Math.abs(slope) <= flatThreshold && Math.abs(dy) <= ySpan * 0.02
          ? 'flat'
          : dy > 0
            ? 'rising'
            : 'falling';

      if (currentDir === null) {
        currentDir = dir;
        phaseStartIdx = prevIdx;
      } else if (dir !== currentDir) {
        phases.push(makePhase(currentDir, pts[phaseStartIdx], prev, phaseStartIdx, prevIdx, xU, yU));
        currentDir = dir;
        phaseStartIdx = prevIdx;
      }
    }
    if (currentDir) {
      const lastIdx = sampledIndices[sampledIndices.length - 1];
      phases.push(
        makePhase(currentDir, pts[phaseStartIdx], pts[lastIdx], phaseStartIdx, lastIdx, xU, yU),
      );
    }
  }

  const cleanPhases = phases.slice(0, 5);
  let variationHeadline: string;
  if (cleanPhases.length > 0) {
    variationHeadline = cleanPhases
      .map((p) => {
        const word = p.direction === 'rising' ? 'Goes up' : p.direction === 'falling' ? 'Goes down' : 'Stays flat';
        return `${word} (${fmt(p.startX)}–${fmt(p.endX)}${xU})`;
      })
      .join(' → ');
  } else if (config.kind === 'polar') {
    const maxR = pts.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y)), 0);
    variationHeadline = `Spins all the way around in a circle, reaching ${fmt(maxR)}${yU} out from the center.`;
  } else {
    variationHeadline = `Curves smoothly from ${fmt(pts[0].x)}${xU} to ${fmt(pts[pts.length - 1].x)}${xU}, reaching ${fmt(pts[maxIdx].y)}${yU} high.`;
  }

  // 6. Total area & trend fit
  let integralEstimate = 0;
  for (let i = 1; i < pts.length; i++) {
    if (!pts[i].gapBefore) {
      integralEstimate += ((pts[i - 1].y + pts[i].y) / 2) * (pts[i].x - pts[i - 1].x);
    }
  }

  const regression = config.kind === 'scatter' ? computeLinearRegression(pts) ?? undefined : undefined;
  const allZeros = landmarks.filter((l) => l.type === 'zero');
  const zeroSummaryNote =
    allZeros.length > 1 && config.whyItVaries && !config.whyItVaries.toLowerCase().includes('crosses zero at')
      ? ` Along the way, it crosses zero at ${formatList(allZeros.map((z) => `${fmt(z.x)}${xU}`))}.`
      : '';
  const domainInterpretation = config.whyItVaries
    ? `${config.whyItVaries}${zeroSummaryNote}`
    : buildDynamicStory(config, pts, cleanPhases, landmarks, regression, Boolean(secondary));

  return {
    phases: cleanPhases,
    variationHeadline,
    domainInterpretation,
    landmarks,
    regression,
    integralEstimate: cleanZero(Number(integralEstimate.toFixed(2))),
  };
}

function formatList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function makePhase(
  direction: 'rising' | 'falling' | 'flat',
  start: GraphPoint,
  end: GraphPoint,
  startIndex: number,
  endIndex: number,
  xU: string,
  yU: string,
): VariationPhase {
  const verb =
    direction === 'rising'
      ? 'Goes up'
      : direction === 'falling'
        ? 'Goes down'
        : 'Stays flat';
  return {
    direction,
    startX: cleanZero(start.x),
    endX: cleanZero(end.x),
    startY: cleanZero(start.y),
    endY: cleanZero(end.y),
    startIndex,
    endIndex,
    summary: `${verb} from ${fmt(start.x)}${xU} (${fmt(start.y)}${yU}) to ${fmt(end.x)}${xU} (${fmt(end.y)}${yU})`,
  };
}

function buildDynamicStory(
  config: StemGraphConfig,
  pts: GraphPoint[],
  phases: VariationPhase[],
  landmarks: GraphLandmark[],
  regression: { slope: number; intercept: number; rSquared: number } | undefined,
  hasSecondSeries: boolean,
): string {
  const xU = unitStr(config.xUnit);
  const yU = unitStr(config.yUnit);
  const first = pts[0];
  const last = pts[pts.length - 1];
  const mid = pts[Math.floor(pts.length / 2)];
  const peak = landmarks.find((l) => l.type === 'max');
  const low = landmarks.find((l) => l.type === 'min');
  const intersections = landmarks.filter((l) => l.type === 'intersection');
  const allZeros = landmarks.filter((l) => l.type === 'zero');
  const asymptotes = landmarks.filter((l) => l.type === 'asymptote');
  const plateaus = landmarks.filter((l) => l.type === 'plateau');

  const yLo = low ? low.y : Math.min(first.y, last.y);
  const yHi = peak ? peak.y : Math.max(first.y, last.y);
  const yRange = Math.max(0, yHi - yLo);

  const dualNote =
    intersections.length > 0
      ? ` Right at ${formatList(intersections.map((c) => `${fmt(c.x)}${xU}`))}, both lines cross at the exact same height (${formatList(intersections.map((c) => `${fmt(c.y)}${yU}`))})!`
      : hasSecondSeries
        ? ' Listen as the dashed second line moves higher or lower beside the first line so you can compare them side by side.'
        : '';

  const zeroNote =
    allZeros.length > 0
      ? ` Along the way, it crosses the zero line at ${formatList(allZeros.map((z) => `${fmt(z.x)}${xU}`))}.`
      : '';

  if (config.kind === 'bar') {
    return `Imagine comparing stacks of colorful building blocks lined up side by side—tall stacks play high bright notes and shorter stacks play lower notes. The tallest bar reaches ${fmt(yHi)}${yU}, while the shortest sits at ${fmt(yLo)}${yU}.`;
  }

  if (regression) {
    const dirStory =
      regression.slope >= 0
        ? 'climb steadily upward like stepping up stairs from left to right'
        : 'drift smoothly downward like walking down a gentle grassy hill';
    return `Picture chalk dots scattered across a board with a straight helper line showing the main pattern—overall, the dots ${dirStory}. They move from around ${fmt(first.y)}${yU} at the start to ${fmt(last.y)}${yU} at the end.`;
  }

  if (config.kind === 'polar') {
    return 'Imagine walking around a merry-go-round while stretching a ribbon out and pulling it back in smooth loops. As the path spins around the middle, the musical notes rise high at each outer tip and soften back near the center.';
  }

  if (config.kind === 'parametric') {
    return `Picture tossing a ball through the air and tracing its whole trip from start to finish—it begins at ${fmt(first.y)}${yU}, reaches up to ${peak ? fmt(peak.y) + yU : fmt(yHi) + yU}, and ends at ${fmt(last.y)}${yU}.`;
  }

  if (asymptotes.length > 0) {
    return `Picture a path that splits across ${asymptotes.length === 1 ? 'an invisible canyon wall' : 'invisible canyon walls'}, zooming steeply toward the edge and leaping safely to the other side. The audio briefly pauses at each split so you can clearly hear where one piece ends and the next piece begins.${dualNote}`;
  }

  if (yRange < 0.01) {
    return `Picture walking across a completely flat wooden bridge—no matter how far left or right you go, the height stays steady at ${fmt(first.y)}${yU}. You will hear one calm, unchanging musical note the whole way across.${dualNote}`;
  }

  // Oscillating playground swing / ocean waves
  const upDownCount = phases.filter((p) => p.direction === 'rising' || p.direction === 'falling').length;
  if (upDownCount >= 3) {
    return `Picture riding ocean waves or swinging back and forth on a playground swing—the line rises up to ${fmt(yHi)}${yU} and dips down to ${fmt(yLo)}${yU} over and over!${zeroNote || ' Follow the gentle up-and-down rhythm as the pitch rises and falls.'}${dualNote}`;
  }

  // Single hill (thrown ball parabola) or single bowl (skate park U)
  if (phases.length === 2 && phases[0].direction === 'rising' && phases[1].direction === 'falling') {
    return `Picture throwing a ball up high into the sky and watching it fall back down—the line climbs smoothly to a top peak of ${fmt(yHi)}${yU} around ${peak ? fmt(peak.x) + xU : fmt(mid.x) + xU} and curves back down.${zeroNote || ' Listen as the musical pitch rises up to the peak and glides softly down the other side.'}${dualNote}`;
  }

  if (phases.length === 2 && phases[0].direction === 'falling' && phases[1].direction === 'rising') {
    return `Picture rolling down into a smooth U-shaped skateboard bowl and zooming right back up the far wall! The curve dips to its lowest spot of ${fmt(yLo)}${yU} near ${low ? fmt(low.x) + xU : fmt(mid.x) + xU} before climbing upward again.${zeroNote}${dualNote}`;
  }

  // Step shelves / flat pauses
  if (plateaus.length >= 1) {
    return `Picture climbing a staircase with flat landings to catch your breath—the line moves between ${fmt(first.y)}${yU} and ${fmt(last.y)}${yU} and holds completely flat along the way. Each flat shelf plays one steady musical note before climbing or dropping again.${dualNote}`;
  }

  // Monotonic straight ramp vs accelerating rocket curve vs leveling curve
  const straightMid = (first.y + last.y) / 2;
  const straightDeviation = Math.abs(mid.y - straightMid) / Math.max(1e-6, yRange);
  const dx1 = Math.max(1e-6, Math.abs(mid.x - first.x));
  const dx2 = Math.max(1e-6, Math.abs(last.x - mid.x));
  const slope1 = Math.abs(mid.y - first.y) / dx1;
  const slope2 = Math.abs(last.y - mid.y) / dx2;
  const isRisingOverall = last.y >= first.y;

  if (straightDeviation < 0.045) {
    if (isRisingOverall) {
      return `Picture walking steadily up a straight playground ramp—every single step forward lifts the line at the exact same even pace from ${fmt(first.y)}${yU} up to ${fmt(last.y)}${yU}.${zeroNote || ' Notice how the musical notes climb evenly from left to right!'}${dualNote}`;
    }
    return `Picture coasting down a smooth straight playground slide—every step forward lowers the line at the exact same steady pace from ${fmt(first.y)}${yU} down to ${fmt(last.y)}${yU}.${zeroNote || ' Notice how the musical pitch glides smoothly downward!'}${dualNote}`;
  }

  if (slope2 > slope1 * 1.32) {
    if (isRisingOverall) {
      return `Picture a rocket car pressing the gas pedal harder every second—it starts gently near ${fmt(first.y)}${yU}, then bends steeper and blasts upward to ${fmt(last.y)}${yU}!${zeroNote || ' Listen as the pitch climbs slowly at first and then races upward.'}${dualNote}`;
    }
    return `Picture water rushing faster as it spills over the edge of a waterfall—it starts gently near ${fmt(first.y)}${yU}, then drops steeply down to ${fmt(last.y)}${yU}.${zeroNote || ' The sound drifts down softly at first, then tumbles quickly lower.'}${dualNote}`;
  }

  if (slope1 > slope2 * 1.32) {
    return `Picture riding a bike uphill and gently coasting toward a flat hilltop—the line starts changing quickly from ${fmt(first.y)}${yU} and gradually levels off near ${fmt(last.y)}${yU}.${zeroNote || ' Listen as the sound shifts quickly at first and then calms down.'}${dualNote}`;
  }

  return `Moving across from left to right, this curve travels smoothly from ${fmt(first.y)}${yU} to ${fmt(last.y)}${yU}, reaching as high as ${fmt(yHi)}${yU} and as low as ${fmt(yLo)}${yU}.${zeroNote}${dualNote}`;
}

export function buildAccessibleStudyPacketTxt(
  config: StemGraphConfig,
  insights: GraphInsights,
): string {
  const divider = '------------------------------------------------------------';
  const lines: string[] = [
    `SONIFYLAB ACCESSIBLE STUDY PACKET`,
    divider,
    `Graph Title: ${config.title}`,
    `Subject: ${config.subject}`,
    `Summary: ${config.subtitle}`,
    '',
    'WHAT EACH DIRECTION MEANS',
    divider,
    `Left-to-Right (X-Axis): ${config.xLabel}${config.xUnit ? ` (${config.xUnit})` : ''}`,
    `  Meaning: ${config.xDefinition || `Moves from left to right along ${config.xLabel}.`}`,
    `Up-and-Down (Y-Axis): ${config.yLabel}${config.yUnit ? ` (${config.yUnit})` : ''}`,
    `  Meaning: ${config.yDefinition || `Shows how high or low ${config.yLabel} goes.`}`,
    `What This Graph Shows: ${config.measuresSummary || config.subtitle}`,
    '',
    'THE STORY OF THIS GRAPH',
    divider,
    insights.domainInterpretation || config.whyItVaries || 'Follow the curve step by step from left to right.',
  ];

  if (insights.variationHeadline) {
    lines.push('', 'STEP-BY-STEP MOVEMENT', divider, insights.variationHeadline);
  }
  if (insights.phases.length > 0) {
    lines.push(...insights.phases.map((p, i) => `  ${i + 1}. ${p.summary}`));
  }

  lines.push('', 'KEY SPOTS AND COORDINATES', divider);
  if (insights.landmarks.length > 0) {
    for (const lm of insights.landmarks) {
      lines.push(
        `- ${lm.label} at (${fmt(lm.x)}${unitStr(config.xUnit)}, ${fmt(lm.y)}${unitStr(config.yUnit)}) — ${lm.detail}`,
      );
    }
  } else {
    lines.push('- No special key spots detected.');
  }

  lines.push('', divider, 'Generated offline by SonifyLab');
  return lines.join('\n');
}

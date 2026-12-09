import type { GraphPoint, GraphSeries } from '../types/graph';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'cosec',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'abs',
  'log',
  'ln',
  'exp',
  'floor',
  'ceil',
  'round',
  'sign',
  'step',
  'min',
  'max',
]);

export function normalizeMathFormula(input: string): string {
  return input
    .trim()
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/(\d)\s*([a-zA-Zθπ(])/g, '$1*$2')
    .replace(/\)\s*\(/g, ')*(')
    .replace(/\)\s*([a-zA-Z0-9θπ])/g, ')*$1');
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = normalizeMathFormula(input);

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === 'π') {
      tokens.push({ type: 'ident', value: 'pi' });
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') {
          dotCount++;
          if (dotCount > 1) throw new Error(`Invalid number near "${numStr}."`);
        }
        numStr += s[i];
        i++;
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'number', value: val });
      continue;
    }

    if (/[a-zA-Z_θ]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_θ]/.test(s[i])) {
        ident += s[i];
        i++;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected symbol "${ch}"`);
  }

  // Insert implicit multiplication tokens (e.g. 2x, 3(x+1), x(y), (a)(b))
  const expanded: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevIsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !FUNCTIONS.has(prev.value));
      const currStartsValue =
        curr.type === 'number' || curr.type === 'ident' || curr.type === 'lparen';
      if (prevIsValue && currStartsValue) {
        expanded.push({ type: 'op', value: '*' });
      }
    }
    expanded.push(curr);
  }

  return expanded;
}

function applyFunc(name: string, args: number[]): number {
  const a = args[0] ?? 0;
  const b = args[1] ?? 0;
  switch (name) {
    case 'sin':
      return Math.sin(a);
    case 'cos':
      return Math.cos(a);
    case 'tan': {
      const c = Math.cos(a);
      if (Math.abs(c) < 1e-4) return Number.NaN;
      return Math.tan(a);
    }
    case 'cot': {
      const s = Math.sin(a);
      if (Math.abs(s) < 1e-4) return Number.NaN;
      const t = Math.tan(a);
      return Math.abs(t) < 1e-9 ? 0 : 1 / t;
    }
    case 'sec': {
      const c = Math.cos(a);
      if (Math.abs(c) < 1e-4) return Number.NaN;
      return 1 / c;
    }
    case 'csc':
    case 'cosec': {
      const s = Math.sin(a);
      if (Math.abs(s) < 1e-4) return Number.NaN;
      return 1 / s;
    }
    case 'asin':
      return Math.abs(a) > 1 ? Number.NaN : Math.asin(a);
    case 'acos':
      return Math.abs(a) > 1 ? Number.NaN : Math.acos(a);
    case 'atan':
      return Math.atan(a);
    case 'sinh':
      return Math.sinh(a);
    case 'cosh':
      return Math.cosh(a);
    case 'tanh':
      return Math.tanh(a);
    case 'sqrt':
      return a < 0 ? Number.NaN : Math.sqrt(a);
    case 'abs':
      return Math.abs(a);
    case 'log':
      return a <= 0 ? Number.NaN : Math.log10(a);
    case 'ln':
      return a <= 0 ? Number.NaN : Math.log(a);
    case 'exp':
      return Math.exp(a);
    case 'floor':
      return Math.floor(a);
    case 'ceil':
      return Math.ceil(a);
    case 'round':
      return Math.round(a);
    case 'sign':
      return Math.sign(a);
    case 'step':
      return a >= 0 ? 1 : 0;
    case 'min':
      return Math.min(a, b);
    case 'max':
      return Math.max(a, b);
    default:
      throw new Error(`Unknown function "${name}"`);
  }
}

export type CompiledMathFn = (vars: Record<string, number>) => number;

export function compileMathExpression(
  expression: string,
  allowedVars: string[] = ['x', 't', 'theta', 'θ'],
): { fn?: CompiledMathFn; error?: string } {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { error: 'Please enter a math formula (for example: sin(x) or x^2 - 4).' };
  }

  let tokens: Token[];
  try {
    tokens = tokenize(trimmed);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid formula syntax.' };
  }

  if (tokens.length === 0) {
    return { error: 'Please enter a math formula.' };
  }

  // Validate syntax by doing one dry run at x=1
  const evaluate = (vars: Record<string, number>): number => {
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseExpr = (): number => {
      let left = parseTerm();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseTerm = (): number => {
      let left = parseUnary();
      while (peek()?.type === 'op' && '*/%'.includes((peek() as { type: 'op'; value: string }).value)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseUnary();
        if (op === '*') left *= right;
        else if (op === '/') left = Math.abs(right) < 1e-9 ? Number.NaN : left / right;
        else left = Math.abs(right) < 1e-9 ? Number.NaN : left % right;
      }
      return left;
    };

    const parseUnary = (): number => {
      const t = peek();
      if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const val = parseUnary();
        return t.value === '-' ? -val : val;
      }
      return parsePower();
    };

    const parsePower = (): number => {
      const base = parsePrimary();
      const t = peek();
      if (t?.type === 'op' && t.value === '^') {
        consume();
        const exp = parseUnary();
        return Math.pow(base, exp);
      }
      return base;
    };

    const parsePrimary = (): number => {
      const t = peek();
      if (!t) throw new Error('Formula ends unexpectedly.');
      if (t.type === 'rparen') {
        throw new Error('Put a variable or number inside the parentheses, like sin(x).');
      }

      if (t.type === 'number') {
        consume();
        return t.value;
      }

      if (t.type === 'lparen') {
        consume();
        const val = parseExpr();
        if (peek()?.type !== 'rparen') {
          throw new Error('Missing closing ")" parenthesis.');
        }
        consume();
        return val;
      }

      if (t.type === 'ident') {
        consume();
        if (t.value === 'pi') return Math.PI;
        if (t.value === 'e') return Math.E;

        if (FUNCTIONS.has(t.value)) {
          if (peek()?.type !== 'lparen') {
            throw new Error(`Put parentheses after "${t.value}", like ${t.value}(x).`);
          }
          consume();
          const args: number[] = [parseExpr()];
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpr());
          }
          if (peek()?.type !== 'rparen') {
            throw new Error(`Missing closing ")" after ${t.value}(...).`);
          }
          consume();
          return applyFunc(t.value, args);
        }

        if (allowedVars.includes(t.value)) {
          if (t.value === 'θ') return vars.theta ?? vars.x ?? 0;
          return vars[t.value] ?? vars.x ?? vars.t ?? vars.theta ?? 0;
        }

        throw new Error(`Unknown name "${t.value}". Try x, t, sin(x), cos(x), sqrt(x), or pi.`);
      }

      throw new Error('Invalid formula structure.');
    };

    const result = parseExpr();
    if (pos < tokens.length) {
      throw new Error('Unexpected extra characters in formula.');
    }
    return result;
  };

  try {
    evaluate({ x: 1, t: 1, theta: 1 });
    return { fn: evaluate };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid formula.' };
  }
}

export function sampleCartesian(
  expr: string,
  xMin: number,
  xMax: number,
  count = 320,
): { points: GraphPoint[]; error?: string } {
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMin >= xMax) {
    return { points: [], error: 'X Min must be smaller than X Max.' };
  }
  const compiled = compileMathExpression(expr, ['x', 't']);
  if (!compiled.fn) return { points: [], error: compiled.error };

  const rawSamples: Array<{ x: number; y: number | null }> = [];
  const span = Math.max(1e-6, xMax - xMin);

  for (let i = 0; i <= count; i++) {
    const x = xMin + (span * i) / count;
    const rawY = compiled.fn({ x, t: x });
    if (!Number.isFinite(rawY) || Math.abs(rawY) > 1e5) {
      rawSamples.push({ x, y: null });
    } else {
      rawSamples.push({ x, y: rawY });
    }
  }

  const absVals = rawSamples
    .map((s) => (s.y === null ? null : Math.abs(s.y)))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const typicalScale =
    absVals.length > 0 ? Math.max(1, absVals[Math.floor(absVals.length * 0.75)]) : 1;
  // Treat asymptote blow-ups (|y| > 50 when typical curve values are modest) as discontinuous
  const asymptoteClamp = Math.max(50, typicalScale * 10);

  const points: GraphPoint[] = [];
  let prevFiniteY: number | null = null;
  let hadGap = false;

  for (const s of rawSamples) {
    if (s.y === null || Math.abs(s.y) > asymptoteClamp) {
      hadGap = true;
      continue;
    }

    // Detect asymptote sign flip jump across adjacent x-steps (e.g. cot(x), tan(x), sec(x), csc(x), 1/x)
    const isAsymptoteJump =
      prevFiniteY !== null &&
      Math.sign(prevFiniteY) !== Math.sign(s.y) &&
      Math.abs(prevFiniteY) > 2.5 &&
      Math.abs(s.y) > 2.5 &&
      Math.abs(s.y - prevFiniteY) > Math.max(12, typicalScale * 4);

    points.push({
      x: Number(s.x.toFixed(4)),
      y: Number(s.y.toFixed(4)),
      gapBefore: hadGap || isAsymptoteJump,
    });
    prevFiniteY = s.y;
    hadGap = false;
  }

  if (points.length < 2) {
    return {
      points: [],
      error: 'No real curve points exist in this X range. Try widening X Min / Max.',
    };
  }

  return { points };
}

export function sampleParametric(
  exprX: string,
  exprY: string,
  tMin: number,
  tMax: number,
  count = 160,
): { points: GraphPoint[]; error?: string } {
  const cx = compileMathExpression(exprX, ['t', 'x']);
  if (!cx.fn) return { points: [], error: `X(t): ${cx.error}` };
  const cy = compileMathExpression(exprY, ['t', 'x']);
  if (!cy.fn) return { points: [], error: `Y(t): ${cy.error}` };

  const points: GraphPoint[] = [];
  const span = Math.max(1e-6, tMax - tMin);
  let hadGap = false;

  for (let i = 0; i <= count; i++) {
    const t = tMin + (span * i) / count;
    const x = cx.fn({ t, x: t });
    const y = cy.fn({ t, x: t });
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      hadGap = true;
      continue;
    }
    points.push({
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      t: Number(t.toFixed(3)),
      gapBefore: hadGap,
    });
    hadGap = false;
  }

  return { points };
}

export function samplePolar(
  exprR: string,
  thetaMax = Math.PI * 2,
  count = 180,
): { points: GraphPoint[]; error?: string } {
  const cr = compileMathExpression(exprR, ['theta', 'θ', 't', 'x']);
  if (!cr.fn) return { points: [], error: cr.error };

  const points: GraphPoint[] = [];
  let hadGap = false;

  for (let i = 0; i <= count; i++) {
    const theta = (thetaMax * i) / count;
    const r = cr.fn({ theta, t: theta, x: theta });
    if (!Number.isFinite(r)) {
      hadGap = true;
      continue;
    }
    const x = r * Math.cos(theta);
    const y = r * Math.sin(theta);
    points.push({
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      t: Number(theta.toFixed(3)),
      gapBefore: hadGap,
    });
    hadGap = false;
  }

  return { points };
}

export function parseCsvData(
  raw: string,
  sortNumericAscending = false,
): {
  series: GraphSeries[];
  xLabel: string;
  yLabel: string;
  hasTextLabels: boolean;
  error?: string;
} {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      series: [],
      xLabel: 'X',
      yLabel: 'Y',
      hasTextLabels: false,
      error: 'Enter at least 2 data rows (for example: "0, 0" and "2, 8" or "Jan, 40" and "Feb, 75").',
    };
  }

  let xLabel = 'X';
  let yLabel = 'Y';
  let seriesAName = 'Series A';
  let seriesBName = 'Series B';
  let startIndex = 0;

  const firstCells = lines[0].split(/[,\t;]+/).map((c) => c.trim());
  const firstIsHeader = firstCells.length >= 2 && Number.isNaN(Number(firstCells[1]));
  if (firstIsHeader) {
    xLabel = firstCells[0] || 'X';
    yLabel = firstCells[1] || 'Y';
    seriesAName = firstCells[1] || 'Series A';
    if (firstCells[2]) seriesBName = firstCells[2];
    startIndex = 1;
  }

  const ptsA: GraphPoint[] = [];
  const ptsB: GraphPoint[] = [];
  let textLabelCount = 0;

  for (let i = startIndex; i < lines.length; i++) {
    const cells = lines[i].split(/[,\t;]+/).map((c) => c.trim());
    if (cells.length < 2) continue;

    const rawX = Number(cells[0]);
    const yA = Number(cells[1]);
    if (!Number.isFinite(yA)) continue;

    const isTextX = cells[0].length > 0 && !Number.isFinite(rawX);
    if (isTextX) textLabelCount++;

    const xVal = isTextX ? ptsA.length + 1 : rawX;
    const label = isTextX ? cells[0] : undefined;

    ptsA.push({ x: xVal, y: yA, label });

    if (cells.length >= 3) {
      const yB = Number(cells[2]);
      if (Number.isFinite(yB)) {
        ptsB.push({ x: xVal, y: yB, label });
      }
    }
  }

  if (ptsA.length < 2) {
    return {
      series: [],
      xLabel,
      yLabel,
      hasTextLabels: false,
      error: 'Could not find at least 2 valid rows. Check comma-separated values.',
    };
  }

  if (sortNumericAscending && textLabelCount === 0) {
    const paired = ptsA.map((p, idx) => ({ a: p, b: ptsB[idx] }));
    paired.sort((u, v) => u.a.x - v.a.x);
    ptsA.splice(0, ptsA.length, ...paired.map((item) => item.a));
    if (ptsB.length === paired.length) {
      ptsB.splice(
        0,
        ptsB.length,
        ...paired.map((item) => item.b).filter((b): b is GraphPoint => Boolean(b)),
      );
    }
  }

  const series: GraphSeries[] = [
    { id: 'series-a', name: seriesAName, points: ptsA, colorKey: 'primary' },
  ];
  if (ptsB.length >= 2) {
    series.push({ id: 'series-b', name: seriesBName, points: ptsB, colorKey: 'secondary' });
  }

  return { series, xLabel, yLabel, hasTextLabels: textLabelCount > 0 };
}

export function computeLinearRegression(points: GraphPoint[]): {
  slope: number;
  intercept: number;
  rSquared: number;
} | null {
  if (points.length < 2) return null;
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;

  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumX2 += p.x * p.x;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return null;

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (const p of points) {
    const pred = slope * p.x + intercept;
    ssTot += (p.y - meanY) ** 2;
    ssRes += (p.y - pred) ** 2;
  }

  const rSquared = ssTot < 1e-9 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  return {
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(4)),
    rSquared: Number(rSquared.toFixed(4)),
  };
}

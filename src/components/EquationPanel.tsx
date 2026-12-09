import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bookmark, Check, ChevronDown, Play } from 'lucide-react';
import {
  SUBJECT_OPTIONS,
  type EquationFormState,
  type GraphPoint,
  type SavePresetResult,
  type StemGraphConfig,
  type SubjectCategory,
} from '../types/graph';
import { sampleCartesian } from '../utils/mathParser';

interface EquationPanelProps {
  form: EquationFormState;
  onFormChange: (next: EquationFormState) => void;
  darkMode: boolean;
  onApplyEquation: (cfg: StemGraphConfig) => void;
  onSaveConfig: (cfg: StemGraphConfig) => SavePresetResult;
}

const MATH_HELPERS: Array<{ label: string; insert: string; ariaLabel: string }> = [
  { label: 'sin', insert: 'sin(', ariaLabel: 'Insert sine function' },
  { label: 'cos', insert: 'cos(', ariaLabel: 'Insert cosine function' },
  { label: 'tan', insert: 'tan(', ariaLabel: 'Insert tangent function' },
  { label: 'cot', insert: 'cot(', ariaLabel: 'Insert cotangent function' },
  { label: 'sec', insert: 'sec(', ariaLabel: 'Insert secant function' },
  { label: 'csc', insert: 'csc(', ariaLabel: 'Insert cosecant function' },
  { label: 'sqrt', insert: 'sqrt(', ariaLabel: 'Insert square root function' },
  { label: '^', insert: '^', ariaLabel: 'Insert power symbol' },
  { label: 'π', insert: 'π', ariaLabel: 'Insert pi constant' },
];

function computeAutoWindow(
  xMin: number,
  xMax: number,
  ptsA: GraphPoint[],
  ptsB?: GraphPoint[],
): { xMin: number; xMax: number; yMin: number; yMax: number } {
  const allPts = ptsB ? [...ptsA, ...ptsB] : ptsA;
  const ys = allPts.map((p) => p.y).filter((y) => Number.isFinite(y)).sort((a, b) => a - b);
  if (ys.length === 0) return { xMin, xMax, yMin: -10, yMax: 10 };

  const hasAsymptote = allPts.some((p) => p.gapBefore);
  let yLo = ys[0];
  let yHi = ys[ys.length - 1];

  if (hasAsymptote && ys.length >= 10) {
    const p05 = ys[Math.floor(ys.length * 0.05)];
    const p95 = ys[Math.floor(ys.length * 0.95)];
    yLo = Math.min(p05, -2);
    yHi = Math.max(p95, 2);
    const maxAbs = Math.max(Math.abs(yLo), Math.abs(yHi), 6);
    if (yLo < 0 && yHi > 0) {
      const sym = Math.ceil(Math.min(18, maxAbs * 1.25));
      return { xMin, xMax, yMin: -sym, yMax: sym };
    }
  }

  const span = Math.max(1, yHi - yLo);
  const pad = span * 0.14;
  return {
    xMin,
    xMax,
    yMin: Number((yLo - pad).toFixed(2)),
    yMax: Number((yHi + pad).toFixed(2)),
  };
}

export function EquationPanel({
  form,
  onFormChange,
  darkMode,
  onApplyEquation,
  onSaveConfig,
}: EquationPanelProps) {
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<'idle' | SavePresetResult>('idle');

  const inputARef = useRef<HTMLInputElement | null>(null);
  const inputBRef = useRef<HTMLInputElement | null>(null);
  const lastFocusedTarget = useRef<'a' | 'b'>('a');
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const buildConfig = (nextForm: EquationFormState): StemGraphConfig | null => {
    const xMin = Number(nextForm.xMinStr);
    const xMax = Number(nextForm.xMaxStr);
    if (
      nextForm.xMinStr.trim() === '' ||
      nextForm.xMaxStr.trim() === '' ||
      !Number.isFinite(xMin) ||
      !Number.isFinite(xMax) ||
      xMin >= xMax
    ) {
      setInlineError('X Min must be smaller than X Max');
      return null;
    }

    if (nextForm.formulaA.includes('=') || (nextForm.hasSecondLine && nextForm.formulaB.includes('='))) {
      setInlineError(
        'Tip: Enter functions in y = f(x) form (such as sqrt(25 - x^2)) or paste (x, y) points in the CSV tab.',
      );
      return null;
    }

    const resA = sampleCartesian(nextForm.formulaA, xMin, xMax, 320);
    if (resA.error || resA.points.length < 2) {
      setInlineError(resA.error || 'Enter a valid formula using x.');
      return null;
    }

    let ptsB: GraphPoint[] | undefined;
    if (nextForm.hasSecondLine) {
      const resB = sampleCartesian(nextForm.formulaB, xMin, xMax, 320);
      if (resB.error || resB.points.length < 2) {
        setInlineError(`Line g(x): ${resB.error || 'Enter a valid second formula.'}`);
        return null;
      }
      ptsB = resB.points;
    }

    setInlineError(null);
    const autoWin = computeAutoWindow(xMin, xMax, resA.points, ptsB);
    const cleanA = nextForm.formulaA.trim();
    const cleanB = nextForm.formulaB.trim();
    const cleanTitle =
      nextForm.customTitle.trim() ||
      (nextForm.hasSecondLine ? `${cleanA} vs. ${cleanB}` : `y = ${cleanA}`);
    const cleanX = nextForm.xLabel.trim() || 'x';
    const cleanY = nextForm.yLabel.trim() || 'y';
    const cleanXUnit = nextForm.xUnit.trim();
    const cleanYUnit = nextForm.yUnit.trim();

    return {
      id: `eq-${Date.now()}`,
      title: cleanTitle,
      subtitle: nextForm.hasSecondLine
        ? 'Compare two curves side by side from left to right'
        : 'Follow the sound to hear the shape of this custom curve',
      subject: nextForm.subject,
      kind: nextForm.hasSecondLine ? 'dual' : 'cartesian',
      xLabel: cleanX,
      xUnit: cleanXUnit,
      xDefinition: `Moves from ${xMin} on the left to ${xMax} on the right${cleanXUnit ? ` (${cleanXUnit})` : ''}.`,
      yLabel: cleanY,
      yUnit: cleanYUnit,
      yDefinition: `Shows how high or low ${cleanY} goes${cleanYUnit ? ` (${cleanYUnit})` : ''}—higher notes mean higher up, and a warm low hum means below zero.`,
      measuresSummary: nextForm.hasSecondLine
        ? 'Places two paths side by side so you can hear which rises higher and where they cross.'
        : `Tracks how ${cleanY} rises and falls as ${cleanX} moves from left to right.`,
      formulaA: cleanA,
      formulaB: nextForm.hasSecondLine ? cleanB : undefined,
      defaultWindow: autoWin,
      staticSeries: undefined,
    };
  };

  const tryPlot = (nextForm: EquationFormState): StemGraphConfig | null => {
    const cfg = buildConfig(nextForm);
    if (!cfg) return null;
    onApplyEquation(cfg);
    return cfg;
  };

  const updateAndPlot = (patch: Partial<EquationFormState>) => {
    const nextForm = { ...form, ...patch };
    onFormChange(nextForm);
    tryPlot(nextForm);
  };

  const insertHelper = (snippet: string) => {
    const isB = form.hasSecondLine && lastFocusedTarget.current === 'b';
    const targetEl = isB ? inputBRef.current : inputARef.current;
    const current = isB ? form.formulaB : form.formulaA;

    let nextText: string;
    let caretPos: number;
    if (targetEl && typeof targetEl.selectionStart === 'number' && typeof targetEl.selectionEnd === 'number') {
      const start = targetEl.selectionStart;
      const end = targetEl.selectionEnd;
      nextText = current.slice(0, start) + snippet + current.slice(end);
      caretPos = start + snippet.length;
    } else {
      nextText = current + snippet;
      caretPos = nextText.length;
    }

    updateAndPlot(isB ? { formulaB: nextText } : { formulaA: nextText });

    window.requestAnimationFrame(() => {
      if (targetEl) {
        targetEl.focus();
        targetEl.setSelectionRange(caretPos, caretPos);
      }
    });
  };

  const handleSave = () => {
    const cfg = tryPlot(form);
    if (!cfg) return;
    const result = onSaveConfig({
      ...cfg,
      id: `saved-${Date.now()}`,
    });
    setSaveFeedback(result);
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setSaveFeedback('idle'), 2200);
  };

  const dividerCls = darkMode ? 'border-slate-800' : 'border-slate-200';
  const headingCls = darkMode ? 'text-slate-100' : 'text-slate-900';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const inputCls = `w-full rounded-lg border px-3 py-2.5 text-sm font-mono transition-colors ${
    darkMode
      ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-sky-400'
      : 'border-slate-300 bg-white text-slate-900 focus:border-sky-700'
  }`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        tryPlot(form);
      }}
      className="space-y-5"
    >
      {/* Primary Equation Input + Plot Graph Button */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="equation-f-input" className={`text-sm font-bold ${headingCls}`}>
            Formula f(x) =
          </label>
          <button
            type="button"
            onClick={handleSave}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              saveFeedback !== 'idle'
                ? darkMode
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-emerald-100 text-emerald-950'
                : darkMode
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-200/80 text-slate-800 hover:bg-slate-200'
            }`}
          >
            {saveFeedback !== 'idle' ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {saveFeedback === 'saved'
                ? 'Saved to Presets!'
                : saveFeedback === 'updated'
                  ? 'Updated in Presets!'
                  : 'Save to Presets'}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="equation-f-input"
            ref={inputARef}
            type="text"
            value={form.formulaA}
            onFocus={() => {
              lastFocusedTarget.current = 'a';
            }}
            onChange={(e) => updateAndPlot({ formulaA: e.target.value })}
            placeholder="sin(x), x^2 - 4, cot(x)"
            aria-describedby={inlineError ? 'equation-inline-error' : undefined}
            className={`h-12 flex-1 rounded-lg border px-3.5 text-base font-mono font-semibold transition-colors ${
              darkMode
                ? 'border-slate-700 bg-slate-900 text-slate-50 placeholder:text-slate-500 focus:border-sky-400'
                : 'border-slate-300 bg-white text-slate-950 placeholder:text-slate-400 focus:border-sky-700'
            }`}
          />
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="submit"
            className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap cursor-pointer"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Plot Graph</span>
          </motion.button>
        </div>

        {inlineError && (
          <p
            id="equation-inline-error"
            role="status"
            aria-live="polite"
            className={`rounded-lg px-3 py-2 text-xs font-medium ${
              darkMode ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-950 border border-amber-200'
            }`}
          >
            {inlineError}
          </p>
        )}

        {/* Clickable Math Helper Buttons */}
        <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Math function helpers">
          {MATH_HELPERS.map((btn) => (
            <button
              key={btn.label}
              type="button"
              aria-label={btn.ariaLabel}
              onClick={() => insertHelper(btn.insert)}
              className={`h-9 min-w-[40px] rounded-md px-2.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-slate-800 text-sky-300 hover:bg-slate-700'
                  : 'bg-slate-200/80 text-slate-900 hover:bg-sky-100 hover:text-sky-900'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* X Range Row */}
      <div className={`border-t pt-4 ${dividerCls}`}>
        <p className={`mb-2 text-xs font-bold ${headingCls}`}>X Range</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="x-range-min" className={`text-xs font-semibold shrink-0 ${mutedCls}`}>
              Min:
            </label>
            <input
              id="x-range-min"
              type="number"
              step="any"
              value={form.xMinStr}
              onChange={(e) => updateAndPlot({ xMinStr: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="x-range-max" className={`text-xs font-semibold shrink-0 ${mutedCls}`}>
              Max:
            </label>
            <input
              id="x-range-max"
              type="number"
              step="any"
              value={form.xMaxStr}
              onChange={(e) => updateAndPlot({ xMaxStr: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      </div>

      {/* Add Second Line g(x) Toggle & Input */}
      <div className={`border-t pt-4 space-y-3 ${dividerCls}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs font-bold ${headingCls}`}>Compare Two Equations</span>
          <button
            type="button"
            aria-pressed={form.hasSecondLine}
            onClick={() => updateAndPlot({ hasSecondLine: !form.hasSecondLine })}
            className={`h-9 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              form.hasSecondLine
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : darkMode
                  ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-200/80 text-slate-900 hover:bg-slate-200'
            }`}
          >
            {form.hasSecondLine ? 'Second Line g(x) On' : '+ Add Second Line g(x)'}
          </button>
        </div>

        <AnimatePresence>
          {form.hasSecondLine && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="space-y-1.5"
            >
              <label
                htmlFor="equation-g-input"
                className={`block text-xs font-bold ${darkMode ? 'text-amber-300' : 'text-amber-900'}`}
              >
                Line g(x) = (Dashed Amber Line)
              </label>
              <input
                id="equation-g-input"
                ref={inputBRef}
                type="text"
                value={form.formulaB}
                onFocus={() => {
                  lastFocusedTarget.current = 'b';
                }}
                onChange={(e) => updateAndPlot({ formulaB: e.target.value, hasSecondLine: true })}
                placeholder="0.5*x or cos(x)"
                className={inputCls}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Collapsed-by-Default Accordion: Customize Title & Units */}
      <div className={`border-t pt-4 ${dividerCls}`}>
        <button
          type="button"
          aria-expanded={form.showMetaAccordion}
          onClick={() => onFormChange({ ...form, showMetaAccordion: !form.showMetaAccordion })}
          className={`flex w-full items-center justify-between gap-2 rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            darkMode ? 'text-slate-300 hover:text-white' : 'text-slate-800 hover:text-slate-950'
          }`}
        >
          <span>Customize Title &amp; Units</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${form.showMetaAccordion ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        <AnimatePresence>
          {form.showMetaAccordion && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="mt-3 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="equation-subject-select"
                    className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}
                  >
                    Subject
                  </label>
                  <select
                    id="equation-subject-select"
                    value={form.subject}
                    onChange={(e) =>
                      updateAndPlot({ subject: e.target.value as SubjectCategory })
                    }
                    className={`w-full rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${
                      darkMode
                        ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-sky-400'
                        : 'border-slate-300 bg-white text-slate-900 focus:border-sky-700'
                    }`}
                  >
                    {SUBJECT_OPTIONS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="equation-custom-title"
                    className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}
                  >
                    Graph Title
                  </label>
                  <input
                    id="equation-custom-title"
                    value={form.customTitle}
                    onChange={(e) => updateAndPlot({ customTitle: e.target.value })}
                    placeholder={`y = ${form.formulaA}`}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}>X Name</label>
                  <input
                    value={form.xLabel}
                    onChange={(e) => updateAndPlot({ xLabel: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}>X Unit</label>
                  <input
                    value={form.xUnit}
                    onChange={(e) => updateAndPlot({ xUnit: e.target.value })}
                    placeholder="rad, s, m"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}>Y Name</label>
                  <input
                    value={form.yLabel}
                    onChange={(e) => updateAndPlot({ yLabel: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}>Y Unit</label>
                  <input
                    value={form.yUnit}
                    onChange={(e) => updateAndPlot({ yUnit: e.target.value })}
                    placeholder="m, °C, $"
                    className={inputCls}
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}

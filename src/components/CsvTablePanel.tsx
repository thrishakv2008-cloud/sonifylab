import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, Bookmark, Check, FileText, Plus, Table2, X } from 'lucide-react';
import {
  SUBJECT_OPTIONS,
  type CsvFormState,
  type CsvGridRow,
  type SavePresetResult,
  type StemGraphConfig,
  type SubjectCategory,
} from '../types/graph';

interface CsvTablePanelProps {
  activeConfig: StemGraphConfig;
  form: CsvFormState;
  onFormChange: (next: CsvFormState) => void;
  darkMode: boolean;
  csvError: string | null;
  onApplyCsv: (
    rawCsv: string,
    kind: 'cartesian' | 'bar' | 'scatter',
    subject: SubjectCategory,
    respectExplicitKind?: boolean,
  ) => StemGraphConfig | null;
  onSaveConfig: (cfg: StemGraphConfig) => SavePresetResult;
}

const SAMPLE_BAR_ROWS: CsvGridRow[] = [
  { id: 'bar-1', x: 'Q1', y: '35' },
  { id: 'bar-2', x: 'Q2', y: '80' },
  { id: 'bar-3', x: 'Q3', y: '55' },
  { id: 'bar-4', x: 'Q4', y: '95' },
];

export const DEFAULT_CSV_ROWS: CsvGridRow[] = [
  { id: 'def-1', x: '0', y: '0' },
  { id: 'def-2', x: '2', y: '5' },
  { id: 'def-3', x: '4', y: '9' },
  { id: 'def-4', x: '6', y: '9' },
  { id: 'def-5', x: '8', y: '3' },
  { id: 'def-6', x: '10', y: '-2' },
];

export function gridToCsvText(xHeader: string, yHeader: string, rows: CsvGridRow[]): string {
  const cleanX = xHeader.trim() || 'X';
  const cleanY = yHeader.trim() || 'Y';
  const validRows = rows.filter((r) => r.x.trim() !== '' || r.y.trim() !== '');
  const rowLines = validRows.map((r) => `${r.x.trim()}, ${r.y.trim()}`);
  return [`${cleanX}, ${cleanY}`, ...rowLines].join('\n');
}

export function configToCsvFormState(cfg: StemGraphConfig, preserveRawView = false): CsvFormState {
  const sA = cfg.staticSeries?.[0];
  if (!sA || sA.points.length === 0) {
    const xHeader = 'Time (s)';
    const yHeader = 'Speed (m/s)';
    const rows = DEFAULT_CSV_ROWS.map((r, idx) => ({ ...r, id: `row-init-${idx}` }));
    return {
      subject: 'Mathematics',
      xHeader,
      yHeader,
      rows,
      showRawCsv: preserveRawView,
      rawCsvText: gridToCsvText(xHeader, yHeader, rows),
      csvKind: 'cartesian',
    };
  }
  const xHeader = `${cfg.xLabel}${cfg.xUnit ? ` (${cfg.xUnit})` : ''}`;
  const yHeader = `${cfg.yLabel}${cfg.yUnit ? ` (${cfg.yUnit})` : ''}`;
  const rows: CsvGridRow[] = sA.points.map((pt, idx) => ({
    id: `row-cfg-${idx}-${pt.x}`,
    x:
      pt.label && (cfg.kind === 'pie' || cfg.kind === 'bar')
        ? pt.label
        : String(pt.x),
    y: String(pt.y),
  }));
  const csvKind: 'cartesian' | 'bar' | 'scatter' =
    cfg.kind === 'bar' || cfg.kind === 'scatter'
      ? cfg.kind
      : cfg.kind === 'pie'
        ? 'bar'
        : 'cartesian';
  return {
    subject: cfg.subject || 'Mathematics',
    xHeader,
    yHeader,
    rows,
    showRawCsv: preserveRawView,
    rawCsvText: gridToCsvText(xHeader, yHeader, rows),
    csvKind,
  };
}

function parseRawCsvToGrid(raw: string): {
  xHeader: string;
  yHeader: string;
  rows: CsvGridRow[];
} {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { xHeader: 'X', yHeader: 'Y', rows: [{ id: `row-${Date.now()}`, x: '', y: '' }] };
  }

  const firstCells = lines[0].split(/[,\t;]+/).map((c) => c.trim());
  const firstIsHeader = firstCells.length >= 2 && Number.isNaN(Number(firstCells[1]));
  const xHeader = firstIsHeader ? firstCells[0] || 'X' : 'X';
  const yHeader = firstIsHeader ? firstCells[1] || 'Y' : 'Y';
  const startIdx = firstIsHeader ? 1 : 0;

  const rows: GridRowAlias[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cells = lines[i].split(/[,\t;]+/).map((c) => c.trim());
    if (cells.length >= 2) {
      rows.push({
        id: `raw-${i}-${Date.now()}`,
        x: cells[0],
        y: cells[1],
      });
    }
  }

  if (rows.length === 0) {
    rows.push({ id: `raw-empty-${Date.now()}`, x: '', y: '' });
  }

  return { xHeader, yHeader, rows };
}

type GridRowAlias = CsvGridRow;

function hasCategoricalRows(rows: CsvGridRow[]): boolean {
  for (const r of rows) {
    const xTrim = r.x.trim();
    const yTrim = r.y.trim();
    if (!xTrim || !yTrim) continue;
    const yNum = Number(yTrim);
    if (!Number.isFinite(yNum)) continue;
    if (!Number.isFinite(Number(xTrim))) {
      return true;
    }
  }
  return false;
}

export function CsvTablePanel({
  activeConfig,
  form,
  onFormChange,
  darkMode,
  csvError,
  onApplyCsv,
  onSaveConfig,
}: CsvTablePanelProps) {
  const [saveFeedback, setSaveFeedback] = useState<'idle' | SavePresetResult>('idle');
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const categoricalDetected = hasCategoricalRows(form.rows);

  const prepareNormalizedGrid = (
    sourceForm: CsvFormState = form,
    overrideKind?: 'cartesian' | 'bar' | 'scatter',
  ) => {
    const isCat = hasCategoricalRows(sourceForm.rows);
    const kindResolved = overrideKind ?? sourceForm.csvKind;
    let workingRows = [...sourceForm.rows];
    if (kindResolved === 'cartesian' && !isCat) {
      workingRows = [...workingRows].sort((a, b) => {
        const na = Number(a.x);
        const nb = Number(b.x);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        if (Number.isFinite(na)) return -1;
        if (Number.isFinite(nb)) return 1;
        return 0;
      });
    }
    const nextRaw = gridToCsvText(sourceForm.xHeader, sourceForm.yHeader, workingRows);
    return { workingRows, nextRaw, kindResolved };
  };

  const handleRowChange = (id: string, field: 'x' | 'y', value: string) => {
    const wasCategorical = hasCategoricalRows(form.rows);
    const nextRows = form.rows.map((r) => (r.id === id ? { ...r, [field]: value } : r));
    const isNowCategorical = hasCategoricalRows(nextRows);
    const nextKind = !wasCategorical && isNowCategorical ? 'bar' : form.csvKind;
    onFormChange({
      ...form,
      rows: nextRows,
      csvKind: nextKind,
      rawCsvText: gridToCsvText(form.xHeader, form.yHeader, nextRows),
    });
  };

  const handleAddRow = () => {
    const nextRows = [
      ...form.rows,
      { id: `row-${Date.now()}-${Math.random()}`, x: '', y: '' },
    ];
    onFormChange({
      ...form,
      rows: nextRows,
      rawCsvText: gridToCsvText(form.xHeader, form.yHeader, nextRows),
    });
  };

  const handleDeleteRow = (id: string) => {
    if (form.rows.length <= 2) return;
    const nextRows = form.rows.filter((r) => r.id !== id);
    onFormChange({
      ...form,
      rows: nextRows,
      rawCsvText: gridToCsvText(form.xHeader, form.yHeader, nextRows),
    });
  };

  const handleApplyGrid = () => {
    const { workingRows, nextRaw, kindResolved } = prepareNormalizedGrid();
    onFormChange({
      ...form,
      rows: workingRows,
      rawCsvText: nextRaw,
      csvKind: kindResolved,
    });
    onApplyCsv(nextRaw, kindResolved, form.subject, true);
  };

  const handleSave = () => {
    const { workingRows, nextRaw, kindResolved } = prepareNormalizedGrid();
    onFormChange({
      ...form,
      rows: workingRows,
      rawCsvText: nextRaw,
      csvKind: kindResolved,
    });
    const builtCfg = onApplyCsv(nextRaw, kindResolved, form.subject, true);
    if (!builtCfg) return;
    const result = onSaveConfig({
      ...builtCfg,
      id: `saved-${Date.now()}`,
    });
    setSaveFeedback(result);
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setSaveFeedback('idle'), 2200);
  };

  const handleLoadBarExample = () => {
    const nextX = 'Quarter';
    const nextY = 'Score';
    const nextRows = SAMPLE_BAR_ROWS.map((r, i) => ({ ...r, id: `bar-${Date.now()}-${i}` }));
    const nextRaw = gridToCsvText(nextX, nextY, nextRows);
    onFormChange({
      ...form,
      xHeader: nextX,
      yHeader: nextY,
      rows: nextRows,
      rawCsvText: nextRaw,
      csvKind: 'bar',
    });
    onApplyCsv(nextRaw, 'bar', form.subject, true);
  };

  const headingCls = darkMode ? 'text-slate-100' : 'text-slate-900';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const borderCls = darkMode ? 'border-slate-700' : 'border-slate-300';
  const selectCls = `w-full rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
    darkMode
      ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-sky-400'
      : 'border-slate-300 bg-white text-slate-900 focus:border-sky-700'
  }`;
  const cellInputCls = `w-full rounded-md border px-2.5 py-2 text-xs font-mono transition-colors ${
    darkMode
      ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-sky-400'
      : 'border-slate-300 bg-white text-slate-900 focus:border-sky-700'
  }`;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className={`text-sm font-bold ${headingCls}`}>Table &amp; CSV Data</h2>
          <p className={`mt-0.5 text-xs ${mutedCls}`}>
            Edit cells directly or paste CSV text. Supports numbers or category names.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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

      {/* Subject & Chart Style */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="csv-subject-select" className={`mb-1.5 block text-xs font-semibold ${mutedCls}`}>
            Subject
          </label>
          <select
            id="csv-subject-select"
            value={form.subject}
            onChange={(e) => {
              const nextSubject = e.target.value as SubjectCategory;
              const nextForm = { ...form, subject: nextSubject };
              onFormChange(nextForm);
              if (activeConfig.id.startsWith('csv-')) {
                const { nextRaw, kindResolved } = prepareNormalizedGrid(nextForm);
                onApplyCsv(nextRaw, kindResolved, nextSubject, true);
              }
            }}
            className={selectCls}
          >
            {SUBJECT_OPTIONS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="csv-chart-style" className={`mb-1.5 block text-xs font-semibold ${mutedCls}`}>
            Chart Style
          </label>
          <select
            id="csv-chart-style"
            value={form.csvKind}
            onChange={(e) => {
              const nextKind = e.target.value as 'cartesian' | 'bar' | 'scatter';
              const nextForm: CsvFormState = { ...form, csvKind: nextKind };
              const { workingRows, nextRaw } = prepareNormalizedGrid(nextForm, nextKind);
              onFormChange({ ...nextForm, rows: workingRows, rawCsvText: nextRaw });
              onApplyCsv(nextRaw, nextKind, form.subject, true);
            }}
            className={selectCls}
          >
            <option value="cartesian">Line Graph</option>
            <option value="bar">Bar Chart</option>
            <option value="scatter">Dots + Trend Line</option>
          </select>
        </div>
      </div>

      {/* Action links above table: Load Bar Chart Example + Paste Raw CSV toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleLoadBarExample}
          className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline cursor-pointer ${
            darkMode ? 'text-sky-400' : 'text-sky-700'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Load Bar Chart Example</span>
        </button>

        <button
          type="button"
          onClick={() => onFormChange({ ...form, showRawCsv: !form.showRawCsv })}
          className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline cursor-pointer ${
            darkMode ? 'text-amber-300' : 'text-amber-800'
          }`}
        >
          {form.showRawCsv ? (
            <>
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Table Grid</span>
            </>
          ) : (
            <>
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Paste Raw CSV</span>
            </>
          )}
        </button>
      </div>

      {form.showRawCsv ? (
        <div>
          <label htmlFor="csv-raw-textarea" className={`mb-1.5 block text-xs font-semibold ${mutedCls}`}>
            Paste Comma-Separated Text (syncs into the grid)
          </label>
          <textarea
            id="csv-raw-textarea"
            rows={8}
            value={form.rawCsvText}
            onChange={(e) => {
              const val = e.target.value;
              const wasCategorical = hasCategoricalRows(form.rows);
              const parsed = parseRawCsvToGrid(val);
              const isNowCategorical = hasCategoricalRows(parsed.rows);
              const nextKind =
                !wasCategorical && isNowCategorical ? 'bar' : form.csvKind;
              onFormChange({
                ...form,
                rawCsvText: val,
                xHeader: parsed.xHeader,
                yHeader: parsed.yHeader,
                rows: parsed.rows,
                csvKind: nextKind,
              });
            }}
            placeholder={'Time (s), Speed (m/s)\n0, 0\n2, 5\n4, 9'}
            className={cellInputCls}
          />
        </div>
      ) : (
        <div className="space-y-2">
          {/* Editable Column Headers */}
          <div className="grid grid-cols-[1fr_1fr_36px] gap-1.5 items-end">
            <div>
              <label
                htmlFor="csv-col-x-header"
                className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}
              >
                Column 1: X or Label
              </label>
              <input
                id="csv-col-x-header"
                type="text"
                value={form.xHeader}
                onChange={(e) => {
                  const val = e.target.value;
                  onFormChange({
                    ...form,
                    xHeader: val,
                    rawCsvText: gridToCsvText(val, form.yHeader, form.rows),
                  });
                }}
                placeholder="Time (s)"
                className={`${cellInputCls} font-sans font-semibold`}
              />
            </div>
            <div>
              <label
                htmlFor="csv-col-y-header"
                className={`mb-1 block text-[11px] font-semibold ${mutedCls}`}
              >
                Column 2: Y or Value
              </label>
              <input
                id="csv-col-y-header"
                type="text"
                value={form.yHeader}
                onChange={(e) => {
                  const val = e.target.value;
                  onFormChange({
                    ...form,
                    yHeader: val,
                    rawCsvText: gridToCsvText(form.xHeader, val, form.rows),
                  });
                }}
                placeholder="Speed (m/s)"
                className={`${cellInputCls} font-sans font-semibold`}
              />
            </div>
            <span className="sr-only">Delete row</span>
          </div>

          {/* Structured Editable Rows */}
          <div className={`max-h-[260px] space-y-1.5 overflow-y-auto pr-0.5 rounded-lg border p-2 ${borderCls}`}>
            {form.rows.map((row, idx) => (
              <div key={row.id} className="grid grid-cols-[1fr_1fr_36px] gap-1.5 items-center">
                <input
                  type="text"
                  value={row.x}
                  aria-label={`Row ${idx + 1} ${form.xHeader || 'X or Label'}`}
                  onChange={(e) => handleRowChange(row.id, 'x', e.target.value)}
                  placeholder="0 or Jan"
                  className={cellInputCls}
                />
                <input
                  type="text"
                  value={row.y}
                  aria-label={`Row ${idx + 1} ${form.yHeader || 'Y or Value'}`}
                  onChange={(e) => handleRowChange(row.id, 'y', e.target.value)}
                  placeholder="0"
                  className={cellInputCls}
                />
                <button
                  type="button"
                  onClick={() => handleDeleteRow(row.id)}
                  disabled={form.rows.length <= 2}
                  aria-label={`Delete row ${idx + 1}`}
                  title={form.rows.length <= 2 ? 'Keep at least 2 rows' : `Delete row ${idx + 1}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-md border text-sm font-bold transition-colors disabled:opacity-35 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAddRow}
            className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed text-xs font-semibold transition-colors cursor-pointer ${
              darkMode
                ? 'border-slate-700 text-sky-300 hover:bg-slate-800/60'
                : 'border-slate-300 text-sky-800 hover:bg-sky-50'
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Row</span>
          </button>
        </div>
      )}

      {categoricalDetected && (
        <p className={`text-xs font-medium ${darkMode ? 'text-sky-300' : 'text-sky-800'}`}>
          Text labels found — ready to draw vertical bars with distinct piano notes.
        </p>
      )}

      {csvError && (
        <p
          role="status"
          aria-live="polite"
          className={`rounded-lg px-3 py-2 text-xs font-semibold ${
            darkMode
              ? 'bg-amber-500/15 text-amber-300'
              : 'bg-amber-50 text-amber-950 border border-amber-200'
          }`}
        >
          {csvError}
        </p>
      )}

      <motion.button
        whileTap={{ scale: 0.98 }}
        type="button"
        onClick={handleApplyGrid}
        className="h-11 w-full rounded-lg bg-sky-500 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 cursor-pointer"
      >
        Load Numbers Into Graph
      </motion.button>
    </div>
  );
}

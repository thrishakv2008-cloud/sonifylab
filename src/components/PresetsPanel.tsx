import { useState } from 'react';
import { motion } from 'motion/react';
import { Trash2 } from 'lucide-react';
import type { StemGraphConfig, SubjectCategory } from '../types/graph';
import { STEM_PRESETS } from '../data/stemPresets';

const SUBJECTS: Array<'All' | SubjectCategory> = [
  'All',
  'Physics',
  'Chemistry',
  'Biology',
  'Economics',
  'Computer Science',
  'Mathematics',
];

interface PresetsPanelProps {
  activeConfig: StemGraphConfig;
  savedConfigs: StemGraphConfig[];
  darkMode: boolean;
  onSelectConfig: (cfg: StemGraphConfig, source: 'preset' | 'saved') => void;
  onDeleteSaved: (id: string) => void;
}

export function PresetsPanel({
  activeConfig,
  savedConfigs,
  darkMode,
  onSelectConfig,
  onDeleteSaved,
}: PresetsPanelProps) {
  const [subjectFilter, setSubjectFilter] = useState<'All' | SubjectCategory>('All');

  const filteredPresets =
    subjectFilter === 'All'
      ? STEM_PRESETS
      : STEM_PRESETS.filter((p) => p.subject === subjectFilter);

  const dividerCls = darkMode ? 'border-slate-800' : 'border-slate-200';

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-sm font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
          Pick a STEM Example
        </h2>
      </div>

      {/* STEM Subject Filter Chips */}
      <div
        role="group"
        aria-label="Filter graphs by school subject"
        className={`flex flex-wrap gap-1 rounded-lg p-1 ${
          darkMode ? 'bg-slate-900' : 'bg-slate-200/75'
        }`}
      >
        {SUBJECTS.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => setSubjectFilter(subj)}
            className={`h-8 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subjectFilter === subj
                ? darkMode
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-white text-slate-900 shadow-xs'
                : darkMode
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            {subj}
          </button>
        ))}
      </div>

      {/* Saved User Graphs */}
      {savedConfigs.length > 0 && (
        <div className="space-y-1.5">
          <p className={`text-xs font-bold ${darkMode ? 'text-amber-300' : 'text-amber-900'}`}>
            Your Saved Graphs
          </p>
          <div className={`divide-y ${dividerCls}`}>
            {savedConfigs.map((cfg) => (
              <div
                key={cfg.id}
                className={`flex items-center justify-between gap-2 py-2.5 px-2 -mx-2 rounded-lg ${
                  activeConfig.id === cfg.id
                    ? darkMode
                      ? 'bg-sky-500/12'
                      : 'bg-sky-50'
                    : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConfig(cfg, 'saved')}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p
                    className={`truncate text-xs font-bold ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {cfg.title}
                  </p>
                  <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {cfg.subject}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSaved(cfg.id)}
                  aria-label={`Delete ${cfg.title}`}
                  className="p-2 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Curated Presets */}
      <div className={`divide-y ${dividerCls}`}>
        {filteredPresets.map((preset) => {
          const isSelected = activeConfig.id === preset.id;
          return (
            <motion.button
              key={preset.id}
              type="button"
              whileHover={{ x: 2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => onSelectConfig(preset, 'preset')}
              className={`w-full py-3 px-2.5 -mx-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? darkMode
                    ? 'bg-sky-500/15'
                    : 'bg-sky-50'
                  : darkMode
                    ? 'hover:bg-slate-800/40'
                    : 'hover:bg-slate-100/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`truncate text-[13px] font-bold ${
                    isSelected
                      ? darkMode
                        ? 'text-sky-300'
                        : 'text-sky-900'
                      : darkMode
                        ? 'text-slate-100'
                        : 'text-slate-900'
                  }`}
                >
                  {preset.title}
                </span>
                <span
                  className={`shrink-0 text-[11px] font-semibold ${
                    darkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {preset.subject}
                </span>
              </div>
              <p
                className={`mt-1 text-xs leading-relaxed ${
                  darkMode ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {preset.subtitle}
              </p>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

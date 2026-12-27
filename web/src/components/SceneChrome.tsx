import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { ACADEMIC_CITATIONS } from '../lib/citations';
import { useTheme } from '../lib/theme';

interface SceneChromeProps {
  citationKey: string;
}

/**
 * Documentary Academic Chrome (inspired by 《智能的形状》):
 * Displays historical year stamp, wide-tracked Latin subtitle, authentic original
 * cryptography paper citation, vermilion square chapter seal, and a concise
 * intuition note for learners and defense audiences.
 */
export const SceneChrome: React.FC<SceneChromeProps> = ({ citationKey }) => {
  const { palette } = useTheme();
  const cite = ACADEMIC_CITATIONS[citationKey];
  const [showNote, setShowNote] = useState(true);

  if (!cite) return null;

  return (
    <div
      className={`rounded-2xl border px-4 py-2.5 transition ${
        palette.isDoc
          ? 'border-[#d4b06a]/25 bg-[#090910]/90'
          : 'border-slate-800/80 bg-slate-950/75'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Year Stamp + Serif Title + Wide-Tracked Latin Subtitle */}
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-center justify-center rounded-lg border border-[#d4b06a]/30 bg-[#d4b06a]/5 px-2.5 py-1">
            <span className="font-mono-num text-[11px] font-bold tracking-widest text-[#d4b06a]">
              {cite.year}
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2
                className={`text-sm font-bold tracking-wide ${
                  palette.isDoc ? 'font-doc-serif text-[#f2dda6]' : 'text-slate-100'
                }`}
              >
                {cite.titleZh}
              </h2>
              <span className="font-latin-serif hidden text-[10px] tracking-[0.22em] text-[#8a7440] uppercase sm:inline">
                {cite.latinTitle}
              </span>
            </div>
            {showNote && (
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                {cite.intuition}
              </p>
            )}
          </div>
        </div>

        {/* Right: Original Literature Citation + Vermilion Square Seal */}
        <div className="flex items-center gap-3">
          <div className="hidden text-right lg:block">
            <div className="font-latin-serif text-[11px] italic text-[#d4b06a]/90">
              “{cite.paper}”
            </div>
            <div className="font-mono-num text-[10px] tracking-wider text-slate-500">
              {cite.author} · {cite.venue}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowNote((v) => !v)}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1 text-[10px] text-slate-400 transition hover:text-[#f2dda6]"
            title="折叠/展开原理直觉"
          >
            <BookOpen className="h-3 w-3" />
            {showNote ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {/* Slightly rotated Vermilion Square Chapter Seal (朱红印章) */}
          <div
            className="vermilion-seal font-doc-serif flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-xs font-bold select-none"
            title={`章节落款 · ${cite.year}`}
          >
            {cite.sealChar}
          </div>
        </div>
      </div>
    </div>
  );
};

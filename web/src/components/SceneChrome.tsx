import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { ACADEMIC_CITATIONS } from '../lib/citations';
import { useTheme } from '../lib/theme';

interface SceneChromeProps {
  citationKey: string;
}

/**
 * Compact Academic Chrome:
 * Keeps vertical footprint minimal (~38px collapsed) so the main visualization
 * remains high in the viewport. In Projector Mode, automatically collapses
 * secondary intuition paragraphs unless explicitly expanded.
 */
export const SceneChrome: React.FC<SceneChromeProps> = ({ citationKey }) => {
  const { palette, projector } = useTheme();
  const cite = ACADEMIC_CITATIONS[citationKey];
  const [expanded, setExpanded] = useState(false);

  if (!cite) return null;

  const isExpanded = expanded;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2 transition ${
        palette.isDoc
          ? 'border-[#d4b06a]/25 bg-[#090910]/90'
          : 'border-slate-800/80 bg-slate-950/75'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Year Stamp + Title + Inline Intuition Preview (hidden once expanded to avoid duplicate text) */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`font-mono-num shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wider ${
              palette.isDoc
                ? 'border-[#d4b06a]/35 bg-[#d4b06a]/8 text-[#e3c37f]'
                : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300'
            }`}
          >
            {cite.year}
          </span>
          <h2
            className={`shrink-0 text-xs font-bold tracking-wide sm:text-sm ${
              palette.isDoc ? 'font-doc-serif text-[#f4e2b3]' : 'text-slate-100'
            }`}
          >
            {cite.titleZh}
          </h2>
          {!isExpanded && !projector && (
            <span className="hidden truncate text-[11px] text-slate-400 xl:inline">
              — {cite.intuition.replace(/^核心直觉：/, '')}
            </span>
          )}
        </div>

        {/* Right: Citation + Expand Note + Vermilion Seal */}
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="font-latin-serif hidden text-[11px] italic text-[#b5a37a] lg:inline">
            {cite.author} · {cite.venue}
          </span>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex cursor-pointer items-center gap-1 rounded-md border border-slate-700/70 bg-slate-900/70 px-2 py-0.5 text-[10px] text-slate-300 transition hover:text-[#f4e2b3]"
            title="展开/收起原理与论文出处"
          >
            <BookOpen className="h-3 w-3" />
            <span>原理</span>
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          <div
            className="vermilion-seal font-doc-serif flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[11px] font-bold select-none"
            title={`章节落款 · ${cite.year}`}
          >
            {cite.sealChar}
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-1.5 text-[11px] leading-relaxed text-slate-300 [text-wrap:pretty]">
          <span>{cite.intuition}</span>
          <span className="font-latin-serif italic text-[#b5a37a]">
            {cite.isFormalPaper ? `“${cite.paper}”` : cite.paper}
          </span>
        </div>
      )}
    </div>
  );
};

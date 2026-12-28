import React, { useEffect } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { useTheme } from '../lib/theme';

interface TimelineBarProps {
  total: number;
  index: number;
  playing: boolean;
  speedMs?: number;
  onIndexChange: (next: number) => void;
  onPlayingChange: (next: boolean) => void;
  onSpeedChange?: (nextMs: number) => void;
  label?: string;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  total,
  index,
  playing,
  speedMs = 110,
  onIndexChange,
  onPlayingChange,
  onSpeedChange,
  label,
}) => {
  const { palette } = useTheme();
  const maxIdx = Math.max(0, total - 1);

  useEffect(() => {
    if (!playing || total <= 1) return;
    const timer = window.setInterval(() => {
      onIndexChange(index >= maxIdx ? maxIdx : index + 1);
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [playing, index, maxIdx, total, speedMs, onIndexChange]);

  useEffect(() => {
    if (playing && (total <= 1 || index >= maxIdx)) {
      onPlayingChange(false);
    }
  }, [playing, index, maxIdx, total, onPlayingChange]);

  const activePill = palette.isDoc
    ? 'bg-[#d4b06a]/22 text-[#f4e2b3] ring-1 ring-[#d4b06a]/50 hover:bg-[#d4b06a]/32'
    : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30';

  const speedActive = palette.isDoc ? 'bg-[#d4b06a]/25 text-[#f4e2b3]' : 'bg-cyan-500/25 text-cyan-200';

  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-xl border px-3.5 py-2 ${
        palette.isDoc ? 'border-[#d4b06a]/22 bg-[#090910]/92' : 'border-slate-800/80 bg-slate-950/85'
      }`}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            onPlayingChange(false);
            onIndexChange(0);
          }}
          className="cursor-pointer rounded-lg border border-slate-700/70 bg-slate-900/90 p-1.5 text-slate-300 transition hover:border-[#d4b06a]/60 hover:text-[#f4e2b3]"
          title="回到起点"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            onPlayingChange(false);
            onIndexChange(Math.max(0, index - 1));
          }}
          className="cursor-pointer rounded-lg border border-slate-700/70 bg-slate-900/90 p-1.5 text-slate-300 transition hover:border-[#d4b06a]/60 hover:text-[#f4e2b3]"
          title="上一步"
        >
          <SkipBack className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={total <= 1}
          onClick={() => {
            if (total <= 1) return;
            if (!playing && index >= maxIdx) onIndexChange(0);
            onPlayingChange(!playing);
          }}
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${activePill}`}
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{playing ? '暂停' : '播放'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onPlayingChange(false);
            onIndexChange(Math.min(maxIdx, index + 1));
          }}
          className="cursor-pointer rounded-lg border border-slate-700/70 bg-slate-900/90 p-1.5 text-slate-300 transition hover:border-[#d4b06a]/60 hover:text-[#f4e2b3]"
          title="下一步"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex min-w-[160px] flex-1 items-center gap-2.5">
        <input
          type="range"
          min={0}
          max={maxIdx}
          value={Math.min(index, maxIdx)}
          onChange={(e) => {
            onPlayingChange(false);
            onIndexChange(Number(e.target.value));
          }}
          className="h-1.5 w-full cursor-pointer"
        />
        <span className="font-mono-num whitespace-nowrap text-xs text-slate-200">
          {total > 0 ? `${Math.min(index + 1, total)} / ${total}` : '0 / 0'}
        </span>
      </div>

      {onSpeedChange && (
        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/70 p-0.5 text-[11px]">
          {[
            { label: '0.5×', ms: 260 },
            { label: '1×', ms: 110 },
            { label: '3×', ms: 35 },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => onSpeedChange(opt.ms)}
              className={`font-mono-num cursor-pointer rounded-md px-2 py-0.5 transition ${
                speedMs === opt.ms ? speedActive : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {label && <span className="text-xs text-slate-300">{label}</span>}
    </div>
  );
};

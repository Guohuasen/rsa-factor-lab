import React, { useEffect, useRef, useState } from 'react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';

interface TrialTheaterProps {
  result: FactorResult;
}

export const TrialTheater: React.FC<TrialTheaterProps> = ({ result }) => {
  const steps: any[] = result.viz?.steps ?? [];
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(70);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setIdx(0);
    setPlaying(steps.length > 1);
  }, [result.n, steps.length]);

  const current = steps[Math.min(idx, Math.max(0, steps.length - 1))];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width);
    const H = Math.max(260, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (steps.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(
        result.status === 'prime'
          ? '输入整数为素数，无需执行试除。'
          : '暂无可绘制的试除余数采样点。',
        W * 0.5,
        H * 0.5
      );
      ctx.textAlign = 'left';
      return;
    }

    const padL = 46;
    const padR = 20;
    const padT = 34;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    // Zero remainder line
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    const upto = Math.min(idx, steps.length - 1);
    const denom = Math.max(1, steps.length - 1);

    ctx.beginPath();
    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      const px = padL + (i / denom) * plotW;
      const py = padT + (1 - (s.norm_rem ?? 0)) * plotH;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      const px = padL + (i / denom) * plotW;
      const py = padT + (1 - (s.norm_rem ?? 0)) * plotH;
      const isLast = i === upto;
      if (s.hit || isLast) {
        ctx.beginPath();
        ctx.arc(px, py, s.hit ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = s.hit ? '#f43f5e' : '#f59e0b';
        ctx.fill();
      }
      if (s.hit) {
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`整除零点 d = ${s.divisor}`, Math.max(padL, px - 135), py - 18);
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText('1.0', 12, padT + 6);
    ctx.fillText('0.0', 12, padT + plotH + 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px system-ui';
    ctx.fillText('试除归一化余数谱 (N mod d) / d —— 呈现锯齿谐波，命中素因子时垂直归零', padL, 18);
  }, [steps, idx, result.status]);

  return (
    <div className="flex flex-col gap-3">
      <div className="stage-surface flex h-[360px] flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
          <span className="font-bold text-slate-200">试除法 · 模余数谐波谱</span>
          <MathTex
            tex={`d \\le \\lfloor\\sqrt{N}\\rfloor = ${truncateBigInt(result.viz?.sqrt_n, 14)}`}
            className="text-cyan-200"
          />
        </div>
        <div className="flex-1">
          <canvas ref={canvasRef} className="h-full w-full" />
        </div>
      </div>

      <TimelineBar
        total={steps.length}
        index={idx}
        playing={playing}
        speedMs={speedMs}
        onIndexChange={setIdx}
        onPlayingChange={setPlaying}
        onSpeedChange={setSpeedMs}
        label={current ? `当前除数 d = ${current.divisor} · 余数 = ${current.remainder}` : undefined}
      />
    </div>
  );
};

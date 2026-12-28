import React, { useEffect, useRef, useState } from 'react';
import { Orbit, Sparkles } from 'lucide-react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';
import { useTheme } from '../lib/theme';

interface SmoothGroupTheaterProps {
  result: FactorResult;
  xrayMode: boolean;
}

export const SmoothGroupTheater: React.FC<SmoothGroupTheaterProps> = ({ result, xrayMode }) => {
  const { palette } = useTheme();
  const isPlus = result.algorithm === 'pplus1';
  const steps: any[] = result.viz?.steps ?? [];
  const crtInfo = isPlus ? result.viz?.crt_lucas : result.viz?.crt_group;
  const canXray = xrayMode && result.crt_available && steps.some((s) => s.crt);

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(110);

  const leftRef = useRef<HTMLCanvasElement | null>(null);
  const rightRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setIdx(0);
    setPlaying(steps.length > 1);
  }, [result.n, result.algorithm, result.seed, steps.length]);

  const current = steps[Math.min(idx, Math.max(0, steps.length - 1))];

  const drawPolarScope = (canvas: HTMLCanvasElement | null, mode: 'p' | 'q' | 'n') => {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(250, rect.width);
    const H = Math.max(250, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (steps.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      const emptyMsg =
        result.status === 'prime'
          ? '输入整数为素数，无需进行群阶坍缩搜索。'
          : result.viz?.trivial_reason === 'even'
          ? '预处理已直接分离偶数因子 2，无需迭代。'
          : '暂无可绘制的群轨道步骤。';
      ctx.fillText(emptyMsg, W * 0.5, H * 0.5);
      ctx.textAlign = 'left';
      return;
    }

    const cx = W * 0.5;
    const cy = H * 0.52;
    const maxR = Math.min(W, H) * 0.39;
    const accent = mode === 'p' ? palette.pColor : mode === 'q' ? palette.qColor : '#94a3b8';

    // Concentric group-order entropy rings
    for (let rIdx = 1; rIdx <= 4; rIdx++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (rIdx / 4) * maxR, 0, Math.PI * 2);
      ctx.strokeStyle = rIdx === 4 ? 'rgba(148, 163, 184, 0.25)' : 'rgba(56, 189, 248, 0.10)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Center identity target (1 mod p for p-1, or 2 mod p for Lucas V_k)
    const upto = Math.min(idx, steps.length - 1);
    const cur = steps[upto];
    const collapsed =
      mode === 'p'
        ? Boolean(cur?.crt?.collapsed_p)
        : mode === 'q'
        ? Boolean(cur?.crt?.collapsed_q)
        : cur?.g !== '1' && cur?.g !== result.n;

    ctx.beginPath();
    ctx.arc(cx, cy, collapsed ? 22 : 14, 0, Math.PI * 2);
    ctx.fillStyle = collapsed ? 'rgba(244, 63, 94, 0.28)' : 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = collapsed ? '#f43f5e' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = collapsed ? 2.4 : 1.2;
    ctx.stroke();

    ctx.fillStyle = collapsed ? '#fda4af' : '#cbd5e1';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isPlus ? 'V≡2' : 'a≡1', cx, cy + 4);
    ctx.textAlign = 'left';

    // Plot orbital collapse spiral
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      let angle = (s.val_norm ?? 0) * Math.PI * 2;
      let radFrac = 0.85;
      if (mode === 'p' && s.crt) {
        angle = s.crt.angle_p * Math.PI * 2;
        radFrac = 0.14 + 0.84 * s.crt.radius_p;
        if (s.crt.collapsed_p) radFrac = 0;
      } else if (mode === 'q' && s.crt) {
        angle = s.crt.angle_q * Math.PI * 2;
        radFrac = 0.14 + 0.84 * s.crt.radius_q;
        if (s.crt.collapsed_q) radFrac = 0;
      } else {
        radFrac = 0.35 + 0.6 * ((i * 0.37) % 1);
      }
      pts.push({
        x: cx + Math.cos(angle) * radFrac * maxR,
        y: cy + Math.sin(angle) * radFrac * maxR,
      });
    }

    if (pts.length >= 2) {
      ctx.beginPath();
      pts.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = mode === 'p' ? palette.pColor : mode === 'q' ? palette.qColor : 'rgba(148, 163, 184, 0.38)';
      ctx.lineWidth = 1.6 * palette.strokeScale;
      ctx.stroke();
    }

    pts.forEach((pt, i) => {
      const isLast = i === pts.length - 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isLast ? 6.5 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle = isLast && collapsed ? '#f43f5e' : isLast ? accent : 'rgba(226, 232, 240, 0.45)';
      ctx.fill();
    });

    if (collapsed) {
      ctx.fillStyle = palette.alertColor;
      ctx.font = 'bold 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(
        mode === 'p'
          ? `群阶已坍缩至单位元 · gcd = p`
          : `已捕获非平凡因子 ${truncateBigInt(cur?.g, 12)}`,
        cx,
        24
      );
      ctx.textAlign = 'left';
    } else if (mode === 'q' && cur?.crt?.collapsed_p) {
      ctx.fillStyle = palette.qColor;
      ctx.font = 'bold 11px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('存在大素因子，轨道停留在外圈 → 因子成功分离', cx, 24);
      ctx.textAlign = 'left';
    }
  };

  useEffect(() => {
    if (canXray) {
      drawPolarScope(leftRef.current, 'p');
      drawPolarScope(rightRef.current, 'q');
    } else {
      drawPolarScope(leftRef.current, 'n');
    }
  }, [canXray, steps, idx, isPlus, result.n, result.status, result.viz?.trivial_reason, palette]);

  const pFactors: [number, number][] = isPlus ? crtInfo?.order_p_factors ?? [] : crtInfo?.p_minus_1_factors ?? [];
  const currentPrime = current?.prime ?? 1;

  return (
    <div className="flex flex-col gap-3">
      {/* Factor Knockout Ribbon */}
      {canXray && pFactors.length > 0 && (
        <div className="glass-panel flex flex-wrap items-center gap-2 rounded-2xl px-4 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-cyan-200">
            <Orbit className="h-3.5 w-3.5 text-cyan-400" />
            {isPlus ? `目标群阶 (${crtInfo?.branch_p}) 素因子消除进度:` : 'p − 1 素因子消除进度:'}
          </span>
          <div className="flex flex-wrap items-center gap-1.5 font-mono-num">
            {pFactors.map(([pr, ex]) => {
              const knocked = currentPrime >= pr;
              return (
                <span
                  key={pr}
                  className={`rounded-md px-2 py-0.5 text-[11px] transition ${
                    knocked
                      ? 'bg-emerald-500/25 font-bold text-emerald-200 ring-1 ring-emerald-400/50'
                      : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800'
                  }`}
                >
                  {pr}
                  {ex > 1 && <sup>{ex}</sup>} {knocked ? '✓' : ''}
                </span>
              );
            })}
          </div>
          {isPlus && crtInfo && (
            <span className="ml-auto font-mono-num text-[11px] text-amber-300">
              Legendre ((P²−4)/p) = {crtInfo.legendre_p}
            </span>
          )}
        </div>
      )}

      {/* Dual Polar Orbital Scopes */}
      <div className={`grid grid-cols-1 gap-3 ${canXray ? 'lg:grid-cols-2' : ''}`}>
        <div className="stage-surface flex flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300">
              {canXray ? (
                isPlus ? (
                  <>
                    <span>Lucas 轨道 mod p ({truncateBigInt(result.crt_p, 12)})</span>
                  </>
                ) : (
                  <>
                    <span>乘法群轨道</span>
                    <MathTex tex="(\mathbb{Z}/p\mathbb{Z})^*" />
                    <span>· p = {truncateBigInt(result.crt_p, 12)}</span>
                  </>
                )
              ) : (
                '模 N 视角 · 幂次演化'
              )}
            </span>
            <MathTex
              tex={isPlus ? `V_k(P,1) \\bmod p` : `a^{\\mathrm{lcm}(1..p_i)} \\bmod p`}
              className="text-slate-300"
            />
          </div>
          <div className="h-[340px] w-full">
            <canvas ref={leftRef} className="h-full w-full" />
          </div>
        </div>

        {canXray && (
          <div className="stage-surface flex flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                {isPlus ? (
                  <span>对照轨道 mod q ({truncateBigInt(result.crt_q, 12)})</span>
                ) : (
                  <>
                    <span>对照乘法群</span>
                    <MathTex tex="(\mathbb{Z}/q\mathbb{Z})^*" />
                    <span>· q = {truncateBigInt(result.crt_q, 12)}</span>
                  </>
                )}
              </span>
              <span className="font-mono-num text-[11px] text-amber-200/80">
                未坍缩半径 = {Math.round((current?.crt?.radius_q ?? 1) * 100)}%
              </span>
            </div>
            <div className="h-[340px] w-full">
              <canvas ref={rightRef} className="h-full w-full" />
            </div>
          </div>
        )}
      </div>

      <TimelineBar
        total={steps.length}
        index={idx}
        playing={playing}
        speedMs={speedMs}
        onIndexChange={setIdx}
        onPlayingChange={setPlaying}
        onSpeedChange={setSpeedMs}
        label={
          current
            ? `素数幂 ${current.prime} → ${current.power} · gcd = ${truncateBigInt(current.g, 12)}`
            : undefined
        }
      />
    </div>
  );
};

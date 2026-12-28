import React, { useEffect, useRef, useState } from 'react';
import { Layers, Sparkles } from 'lucide-react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';

interface FermatTheaterProps {
  result: FactorResult;
}

export const FermatTheater: React.FC<FermatTheaterProps> = ({ result }) => {
  const steps: any[] = result.viz?.steps ?? [];
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(110);
  const [morph, setMorph] = useState(0);

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const geomCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setIdx(0);
    setPlaying(steps.length > 1);
    setMorph(0);
  }, [result.n, result.seed, result.status, steps.length]);

  const current = steps[Math.min(idx, Math.max(0, steps.length - 1))];
  const isFinalHit = Boolean(current?.is_square);

  // Smoothly morph the L-shape (a^2 - b^2) into the p x q rectangle when a perfect square hits!
  useEffect(() => {
    if (!isFinalHit) {
      setMorph(0);
      return;
    }
    let raf = 0;
    let start: number | null = null;
    const tick = (ts: number) => {
      if (start === null) start = ts;
      const t = Math.min(1, (ts - start) / 1100);
      // easeInOutCubic
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setMorph(eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isFinalHit]);

  // Left Canvas: Hyperbola & Perfect-Square Residual Proximity Wave
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(260, rect.width);
    const H = Math.max(260, rect.height);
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
          ? '输入整数为素数，无需执行 Fermat 平方差搜索。'
          : result.viz?.trivial_even || result.viz?.trivial_reason === 'even'
          ? '预处理已直接分离偶数因子 2，无需构造奇合数平方差。'
          : '暂无可绘制的 Fermat 迭代步骤。';
      ctx.fillText(emptyMsg, W * 0.5, H * 0.5);
      ctx.textAlign = 'left';
      return;
    }

    const padL = 44;
    const padR = 20;
    const padT = 32;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    // Background grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padT + (g / 4) * plotH;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
    }

    // Zero residual target line (Perfect Square Lattice Hit!)
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    const upto = Math.min(idx, steps.length - 1);
    const denomX = Math.max(1, steps.length - 1);

    // Draw residual curve frac(sqrt(a^2 - N))
    ctx.beginPath();
    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      const px = padL + (i / denomX) * plotW;
      const py = padT + (1 - (s.sqrt_frac ?? 0)) * plotH;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Points
    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      const px = padL + (i / denomX) * plotW;
      const py = padT + (1 - (s.sqrt_frac ?? 0)) * plotH;
      const isLast = i === upto;
      if (isLast || s.is_square || steps.length <= 60) {
        ctx.beginPath();
        ctx.arc(px, py, s.is_square ? 7 : isLast ? 5 : 2.5, 0, Math.PI * 2);
        ctx.fillStyle = s.is_square ? '#f43f5e' : isLast ? '#f59e0b' : '#38bdf8';
        ctx.fill();
      }
      if (s.is_square) {
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText(`命中完全平方 b² (a − ⌈√N⌉ = ${s.a_offset})`, Math.max(padL, px - 190), py - 18);
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText('1.0', 12, padT + 4);
    ctx.fillText('0.0', 12, padT + plotH + 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px system-ui';
    ctx.fillText('双曲线 y = √(a² − N) 距整点的小数残差（触底 0.0 即命中完全平方）', padL, 18);
  }, [steps, idx, result.status, result.viz?.trivial_even, result.viz?.trivial_reason]);

  // Right Canvas: Live Geometric Area Morph a² - b² -> (a - b) × (a + b)
  useEffect(() => {
    const canvas = geomCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(260, rect.width);
    const H = Math.max(260, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (!current) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(
        result.status === 'prime'
          ? '素数无非平凡因子矩形表示。'
          : '偶数因子 2 已在预处理阶段分离。',
        W * 0.5,
        H * 0.5
      );
      ctx.textAlign = 'left';
      return;
    }

    // Visual ratio b/a clamped to [0.18, 0.42] using dynamic BigInt bit-shift (overflow-proof up to 512-bit!)
    let ratio = 0.28;
    const aVal = BigInt(current.a);
    const bVal = BigInt(current.b);
    const shift = BigInt(Math.max(0, aVal.toString(2).length - 44));
    const aNum = Number(aVal >> shift);
    const bNum = Number(bVal >> shift);
    const raw = aNum > 0 ? bNum / aNum : 0.25;
    ratio = Math.max(0.18, Math.min(0.42, raw > 0.01 ? raw : 0.22));

    const sizeA = Math.min(W * 0.50, H * 0.62, 200);
    const sizeB = sizeA * ratio;
    const sizeP = sizeA - sizeB; // a - b

    const originX = (W - (sizeA + sizeB * morph)) * 0.5;
    const originY = (H - sizeA) * 0.5 + 10;

    // 1. Main top/left rectangle: width = a, height = a - b (stays fixed!)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.8;
    ctx.fillRect(originX, originY, sizeA, sizeP);
    ctx.strokeRect(originX, originY, sizeA, sizeP);

    // 2. Cutout b × b square (fades out during morph!)
    if (morph < 0.98) {
      ctx.save();
      ctx.globalAlpha = 1 - morph;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
      ctx.setLineDash([4, 4]);
      ctx.fillRect(originX + sizeP, originY + sizeP, sizeB, sizeB);
      ctx.strokeRect(originX + sizeP, originY + sizeP, sizeB, sizeB);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fcd34d';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('− b²', originX + sizeP + sizeB * 0.5, originY + sizeP + sizeB * 0.5 + 4);
      ctx.restore();
    }

    // 3. Movable lower-left wing: width = a - b, height = b -> rotates 90° and docks on the right!
    // At morph = 0: rect at (originX, originY + sizeP) with w = sizeP, h = sizeB
    // At morph = 1: rect at (originX + sizeA, originY) with w = sizeB, h = sizeP
    const startCx = originX + sizeP * 0.5;
    const startCy = originY + sizeP + sizeB * 0.5;
    const endCx = originX + sizeA + sizeB * 0.5;
    const endCy = originY + sizeP * 0.5;
    const cx = startCx + (endCx - startCx) * morph;
    const cy = startCy + (endCy - startCy) * morph;
    const angle = (-Math.PI / 2) * morph;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = isFinalHit ? 'rgba(16, 185, 129, 0.30)' : 'rgba(56, 189, 248, 0.24)';
    ctx.strokeStyle = isFinalHit ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-sizeP * 0.5, -sizeB * 0.5, sizeP, sizeB);
    ctx.strokeRect(-sizeP * 0.5, -sizeB * 0.5, sizeP, sizeB);
    ctx.restore();

    // Dimension labels
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    if (morph > 0.7) {
      ctx.fillStyle = '#34d399';
      ctx.fillText(`q = a + b = ${truncateBigInt(result.factors[1], 12)}`, originX + (sizeA + sizeB) * 0.5, originY - 10);
      ctx.save();
      ctx.translate(originX - 14, originY + sizeP * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#22d3ee';
      ctx.fillText(`p = a − b = ${truncateBigInt(result.factors[0], 10)}`, 0, 0);
      ctx.restore();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('面积 = N = p × q ✓', originX + (sizeA + sizeB) * 0.5, originY + sizeP * 0.5 + 5);
    } else {
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(`a = ${truncateBigInt(current?.a, 14)}`, originX + sizeA * 0.5, originY - 10);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px system-ui';
      ctx.fillText('L 形面积 = a² − b² ≈ N（命中完全平方时重组为 p × q 矩形）', W * 0.5, H - 14);
    }
    ctx.textAlign = 'left';
  }, [current, morph, isFinalHit, result.factors, result.status]);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="stage-surface flex h-[370px] flex-col overflow-hidden rounded-2xl lg:col-span-7">
          <canvas ref={waveCanvasRef} className="h-full w-full" />
        </div>

        <div className="stage-surface flex h-[370px] flex-col overflow-hidden rounded-2xl lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-slate-200">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              几何重构：平方差 → 因子矩形
            </span>
            <MathTex tex="N = a^2 - b^2 = (a-b)(a+b)" className="text-cyan-200" />
          </div>
          <div className="flex-1">
            <canvas ref={geomCanvasRef} className="h-full w-full" />
          </div>
          {isFinalHit && (
            <div className="flex items-center gap-2 border-t border-slate-800/80 px-4 py-2 text-[11px] text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span>拖拽体验几何拼接</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(morph * 100)}
                onChange={(e) => setMorph(Number(e.target.value) / 100)}
                className="h-1 flex-1"
              />
              <span className="font-mono-num text-emerald-300">{Math.round(morph * 100)}%</span>
            </div>
          )}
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
        label={current ? `当前 a = ⌈√N⌉ + ${current.a_offset} · Δ = ${truncateBigInt(current.delta, 14)}` : undefined}
      />
    </div>
  );
};

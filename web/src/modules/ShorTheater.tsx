import React, { useEffect, useRef, useState } from 'react';
import { Atom, CheckCircle2, Sparkles, Waves } from 'lucide-react';
import type { ShorResponse } from '../lib/types';
import { runShor } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { SceneChrome } from '../components/SceneChrome';
import { useTheme } from '../lib/theme';

const PRESET_NS = [15, 21, 33, 35, 55, 77, 91, 143];
const PRESET_DEFAULT_A: Record<number, number> = {
  15: 7,
  21: 2,
  33: 5,
  35: 2,
  55: 2,
  77: 2,
  91: 2,
  143: 5,
};

interface ShorTheaterProps {
  externalParams?: { nonce: number; n: number; a: number } | null;
}

export const ShorTheater: React.FC<ShorTheaterProps> = ({ externalParams }) => {
  const { palette } = useTheme();
  const [nVal, setNVal] = useState(21);
  const [aVal, setAVal] = useState(2);
  const [x0, setX0] = useState(0);
  const [data, setData] = useState<ShorResponse | null>(null);
  const [probeK, setProbeK] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phasorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const reqIdRef = useRef(0);

  const execute = async (n = nVal, a = aVal, offset = x0) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await runShor({ n, a, x0: offset });
      if (reqId !== reqIdRef.current) return;
      setData(res);
      if (res.top_peaks && res.top_peaks.length > 0) {
        setProbeK(res.top_peaks[0].k);
      } else {
        setProbeK(0);
      }
    } catch (err: any) {
      if (reqId !== reqIdRef.current) return;
      setError(err?.message || '量子模拟计算失败');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (externalParams) return;
    execute(21, 2, 0);
  }, []);

  useEffect(() => {
    if (!externalParams) return;
    setNVal(externalParams.n);
    setAVal(externalParams.a);
    execute(externalParams.n, externalParams.a, 0);
  }, [externalParams]);

  // 1. Draw Periodic Modular Exponentiation f(x) = a^x mod N
  useEffect(() => {
    const canvas = modCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(280, rect.width);
    const H = Math.max(200, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!data?.fx_preview?.length) return;

    const preview = data.fx_preview.slice(0, 48);
    const collapsedSet = new Set(data.collapsed_xs ?? []);
    const padL = 34;
    const padR = 14;
    const padT = 26;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxY = Math.max(data.n, 1);

    // Highlight horizontal measured value y_measured
    if (data.y_measured !== undefined) {
      const yLine = padT + (1 - data.y_measured / maxY) * plotH;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, yLine);
      ctx.lineTo(padL + plotW, yLine);
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Wave line
    ctx.beginPath();
    preview.forEach((v, i) => {
      const x = padL + (i / Math.max(1, preview.length - 1)) * plotW;
      const y = padT + (1 - v / maxY) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Points & periodic collapse pillars
    preview.forEach((v, i) => {
      const x = padL + (i / Math.max(1, preview.length - 1)) * plotW;
      const y = padT + (1 - v / maxY) * plotH;
      const isCollapsed = collapsedSet.has(i);
      if (isCollapsed) {
        ctx.beginPath();
        ctx.moveTo(x, padT + plotH);
        ctx.lineTo(x, y);
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, isCollapsed ? 5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isCollapsed ? '#c084fc' : '#38bdf8';
      ctx.fill();
    });

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText(`模幂周期函数 f(x) = ${data.a}^x mod ${data.n}（真实周期 r = ${data.period_r}，紫柱为坍缩叠加态 |x₀ + j·r⟩）`, padL, 15);
  }, [data]);

  // 2. Draw Geometric Tip-to-Tail Complex Phasor Walk at Selected Frequency k
  useEffect(() => {
    const canvas = phasorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(240, rect.width);
    const H = Math.max(200, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!data?.collapsed_xs?.length || !data.q_size) return;

    const cx = W * 0.5;
    const cy = H * 0.54;
    const R = Math.min(W, H) * 0.36;

    // Reference unit circle & axes
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = palette.gridColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx - R - 12, cy); ctx.lineTo(cx + R + 12, cy);
    ctx.moveTo(cx, cy - R - 12); ctx.lineTo(cx, cy + R + 12);
    ctx.stroke();

    const xs = data.collapsed_xs;
    const Q = data.q_size;
    const stepLen = R / Math.max(1, xs.length);

    // Draw tip-to-tail complex walk: (1/M) * sum exp(2*pi*i * x * k / Q)
    // At destructive k, the path curls cleanly around the origin returning to (cx, cy);
    // at constructive k, every arrow stacks end-to-end straight out to the unit circle rim!
    let curX = cx;
    let curY = cy;
    ctx.beginPath();
    ctx.moveTo(curX, curY);
    const walkPts: Array<{ x: number; y: number }> = [{ x: curX, y: curY }];

    // Also draw faint radial spokes for the first 16 phasors when destructive so symmetry is visible
    let sumRe = 0;
    let sumIm = 0;
    xs.forEach((x) => {
      const ang = (2 * Math.PI * x * probeK) / Q;
      const re = Math.cos(ang);
      const im = Math.sin(ang);
      sumRe += re;
      sumIm += im;
      curX += re * stepLen;
      curY -= im * stepLen;
      walkPts.push({ x: curX, y: curY });
    });

    const avgRe = sumRe / xs.length;
    const avgIm = sumIm / xs.length;
    const mag = Math.hypot(avgRe, avgIm);
    const isConstructive = mag > 0.45;

    if (!isConstructive) {
      // Show subtle radial unit vectors when destructive to illustrate balanced phase cancellation
      xs.slice(0, 24).forEach((x) => {
        const ang = (2 * Math.PI * x * probeK) / Q;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * R * 0.78, cy - Math.sin(ang) * R * 0.78);
        ctx.strokeStyle = palette.isDoc ? 'rgba(115, 189, 242, 0.25)' : 'rgba(167, 139, 250, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      });
    }

    // Draw the tip-to-tail cumulative vector segments with joint ticks!
    for (let i = 1; i < walkPts.length; i++) {
      const a = walkPts[i - 1];
      const b = walkPts[i];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = isConstructive ? palette.pColor : palette.qColor;
      ctx.lineWidth = isConstructive ? 2.8 * palette.strokeScale : 1.8 * palette.strokeScale;
      ctx.stroke();

      if (isConstructive && (i % Math.max(1, Math.floor(walkPts.length / 10)) === 0)) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = palette.textMain;
        ctx.fill();
      }
    }

    // Draw clean resultant vector endpoint & arrow head
    const endX = cx + avgRe * R;
    const endY = cy - avgIm * R;
    ctx.beginPath();
    ctx.arc(endX, endY, isConstructive ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isConstructive ? palette.pColor : palette.alertColor;
    ctx.fill();

    // Origin marker
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = palette.textMuted;
    ctx.fill();

    ctx.fillStyle = isConstructive ? palette.pColor : palette.textMuted;
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(
      isConstructive
        ? `k=${probeK} 相长叠加：${xs.length} 根相量首尾同向（|Σ|/M = ${mag.toFixed(2)}）`
        : `k=${probeK} 相消干涉：首尾折线回绕原点（|Σ|/M = ${mag.toFixed(2)}）`,
      cx,
      18
    );
    ctx.textAlign = 'left';
  }, [data, probeK, palette]);

  // 3. Draw Full-Width QFT Measurement Probability Spectrum P(k) = |alpha_k|^2
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width);
    const H = Math.max(190, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!data?.spectrum?.length) return;

    const spec = data.spectrum;
    const padL = 44;
    const padR = 16;
    const padT = 22;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxP = Math.max(...spec.map((s) => s.prob), 0.05);
    const barW = Math.max(1.5, plotW / spec.length - 0.6);

    const peakLabelCandidates: Array<{ k: number; cx: number; y: number; text: string; priority: boolean }> = [];

    spec.forEach((s, i) => {
      const bx = padL + (i / spec.length) * plotW;
      const bh = (s.prob / maxP) * plotH;
      const isProbed = s.k === probeK;

      if (isProbed) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.fillRect(bx - 3, padT, barW + 6, plotH);
      }

      ctx.fillStyle = isProbed
        ? palette.pColor
        : s.is_peak
        ? palette.qColor
        : 'rgba(100, 116, 139, 0.45)';
      ctx.fillRect(bx, padT + plotH - bh, barW, bh);

      if (s.is_peak && s.k > 0) {
        peakLabelCandidates.push({
          k: s.k,
          cx: bx + barW * 0.5,
          y: Math.max(12, padT + plotH - bh - 6),
          text: `k=${s.k}`,
          priority: isProbed,
        });
      }
    });

    // Draw peak labels with horizontal collision guard (probed frequency always gets priority)
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    const placed: Array<{ l: number; r: number }> = [];
    const orderedCandidates = [
      ...peakLabelCandidates.filter((c) => c.priority),
      ...peakLabelCandidates.filter((c) => !c.priority),
    ];
    orderedCandidates.forEach((c) => {
      const tw = ctx.measureText(c.text).width;
      const half = tw * 0.5 + 3;
      const clampedCx = Math.max(padL + half, Math.min(W - padR - half, c.cx));
      const l = clampedCx - half;
      const r = clampedCx + half;
      if (!c.priority && placed.some((p) => l < p.r && r > p.l)) return;
      placed.push({ l, r });
      ctx.fillStyle = c.priority ? palette.pColor : palette.textMain;
      ctx.fillText(c.text, clampedCx, c.y);
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.textMuted;
    ctx.font = '10px monospace';
    ctx.fillText(`P(k)`, 8, padT + 10);
    ctx.fillText(`0`, padL, H - 8);
    ctx.fillText(`Q=${data.q_size}`, padL + plotW - 36, H - 8);
  }, [data, probeK, palette]);

  const handleSpecClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!data?.q_size || !specCanvasRef.current) return;
    const rect = specCanvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padL = 44;
    const padR = 16;
    const plotW = Math.max(1, rect.width - padL - padR);
    const frac = Math.max(0, Math.min(1, (x - padL) / plotW));
    setProbeK(Math.min(data.q_size - 1, Math.round(frac * (data.q_size - 1))));
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Control Header */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-bold text-[#f4e2b3]">
            <Atom className="h-4 w-4" />
            Shor 算法 · QFT 周期发现示例
          </span>
          <div className="flex flex-wrap gap-1">
            {PRESET_NS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  const defaultA = PRESET_DEFAULT_A[val] ?? 2;
                  setNVal(val);
                  setAVal(defaultA);
                  execute(val, defaultA, 0);
                }}
                className={`font-mono-num cursor-pointer rounded-lg px-2.5 py-1 transition ${
                  nVal === val
                    ? palette.isDoc
                      ? 'bg-[#d4b06a]/22 font-bold text-[#f4e2b3] ring-1 ring-[#d4b06a]/60'
                      : 'bg-violet-500/25 font-bold text-violet-100 ring-1 ring-violet-400/60'
                    : 'bg-slate-900/80 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                N={val}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400">互素底数 a:</span>
          <div className="flex flex-wrap gap-1">
            {(data?.good_bases ?? [2, 4, 5, 8]).slice(0, 7).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => {
                  setAVal(b);
                  execute(nVal, b, 0);
                }}
                className={`font-mono-num rounded-md px-2 py-0.5 transition ${
                  aVal === b
                    ? 'bg-cyan-500/25 font-bold text-cyan-200 ring-1 ring-cyan-400/60'
                    : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <SceneChrome citationKey="shor" />

      {/* Top Split: Modular Periodicity + Interactive Complex Phasor Wheel */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="stage-surface h-[250px] overflow-hidden rounded-2xl p-2 lg:col-span-7">
          <canvas ref={modCanvasRef} className="h-full w-full" />
        </div>
        <div className="stage-surface h-[250px] overflow-hidden rounded-2xl p-2 lg:col-span-5">
          <canvas ref={phasorCanvasRef} className="h-full w-full" />
        </div>
      </div>

      {/* Bottom Full-Width QFT Spectrum + Dedicated In-Flow Header + Interactive Frequency Scrubber */}
      <div className="stage-surface flex flex-col gap-2 rounded-2xl p-3">
        <div
          id="shor-spectrum-header"
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1 text-xs leading-snug"
        >
          <span className="inline-flex flex-wrap items-baseline gap-1.5 font-semibold text-slate-100">
            <span>量子傅里叶变换测量概率谱</span>
            <MathTex tex="P(k) = |\alpha_k|^2" className="text-cyan-200" />
          </span>
          <span className="text-[11px] text-slate-400">
            （点击柱状图或拖动下方滑块探测任意频率 k）
          </span>
        </div>
        <div className="h-[185px] w-full cursor-crosshair">
          <canvas ref={specCanvasRef} onClick={handleSpecClick} className="h-full w-full" />
        </div>

        {data?.q_size && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-cyan-300">
              <Waves className="h-3.5 w-3.5" />
              频率探针 k =
              <strong className="font-mono-num text-sm">{probeK}</strong>
              <span className="text-slate-500">/ {data.q_size}</span>
            </span>
            <input
              type="range"
              min={0}
              max={data.q_size - 1}
              value={probeK}
              onChange={(e) => setProbeK(Number(e.target.value))}
              className="h-1.5 flex-1"
            />
            <div className="flex flex-wrap gap-1.5">
              {(data.top_peaks ?? []).slice(0, 4).map((pk) => (
                <button
                  key={pk.k}
                  type="button"
                  onClick={() => setProbeK(pk.k)}
                  className={`font-mono-num rounded-lg px-2 py-0.5 text-[11px] transition ${
                    probeK === pk.k
                      ? 'bg-violet-500/30 font-bold text-violet-100 ring-1 ring-violet-400'
                      : 'bg-slate-900 text-violet-300 ring-1 ring-violet-500/30 hover:bg-violet-950/60'
                  }`}
                >
                  锁定峰 k={pk.k}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Classical Post-Processing & Period Extraction Verdict */}
      {data && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
                data.success
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
              }`}
            >
              {data.success ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              {data.success
                ? `Shor 量子分解成功：${data.n} = ${data.factors[0]} × ${data.factors[1]}`
                : data.message || `周期 r=${data.period_r} 为奇数或平凡根，请切换上方互素底数 a`}
            </span>
            {data.period_r && (
              <MathTex
                tex={`r = ${data.period_r},\\quad a^{r/2}\\bmod N = ${data.a_half_mod_n ?? '\\text{N/A}'},\\quad \\gcd(a^{r/2}\\pm 1, N) = \\{${data.factors.join(', ')}\\}`}
                className="text-violet-200"
              />
            )}
          </div>
          <span className="text-[11px] text-slate-400">
            经典 GNFS 亚指数 <MathTex tex="L_N[1/3, c]" /> → 量子 Shor 多项式时间 <MathTex tex="O((\log N)^3)" />
          </span>
        </div>
      )}
    </div>
  );
};

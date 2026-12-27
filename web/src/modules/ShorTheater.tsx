import React, { useEffect, useRef, useState } from 'react';
import { Atom, CheckCircle2, Sparkles, Waves } from 'lucide-react';
import type { ShorResponse } from '../lib/types';
import { runShor } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { SceneChrome } from '../components/SceneChrome';
import { useTheme } from '../lib/theme';

const PRESET_NS = [15, 21, 33, 35, 55, 77, 91, 143];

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

  const execute = async (n = nVal, a = aVal, offset = x0) => {
    setLoading(true);
    setError(null);
    try {
      const res = await runShor({ n, a, x0: offset });
      setData(res);
      if (res.top_peaks && res.top_peaks.length > 0) {
        setProbeK(res.top_peaks[0].k);
      } else {
        setProbeK(0);
      }
    } catch (err: any) {
      setError(err?.message || '量子模拟计算失败');
    } finally {
      setLoading(false);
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
    if (!canvas || !data?.fx_preview?.length) return;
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

  // 2. Draw Interactive Complex Phasor Interference Wheel at Selected Frequency k!
  useEffect(() => {
    const canvas = phasorCanvasRef.current;
    if (!canvas || !data?.collapsed_xs?.length || !data.q_size) return;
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

    const cx = W * 0.5;
    const cy = H * 0.54;
    const R = Math.min(W, H) * 0.36;

    // Unit circle & axes
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.beginPath();
    ctx.moveTo(cx - R - 10, cy); ctx.lineTo(cx + R + 10, cy);
    ctx.moveTo(cx, cy - R - 10); ctx.lineTo(cx, cy + R + 10);
    ctx.stroke();

    const xs = data.collapsed_xs;
    const Q = data.q_size;
    let sumRe = 0;
    let sumIm = 0;

    // Draw each individual unit phasor exp(2*pi*i * x * k / Q)
    const sampleXs = xs.slice(0, 32);
    sampleXs.forEach((x) => {
      const ang = (2 * Math.PI * x * probeK) / Q;
      const re = Math.cos(ang);
      const im = Math.sin(ang);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + re * R * 0.88, cy - im * R * 0.88);
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + re * R * 0.88, cy - im * R * 0.88, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#c084fc';
      ctx.fill();
    });

    xs.forEach((x) => {
      const ang = (2 * Math.PI * x * probeK) / Q;
      sumRe += Math.cos(ang);
      sumIm += Math.sin(ang);
    });
    const avgRe = sumRe / xs.length;
    const avgIm = sumIm / xs.length;
    const mag = Math.hypot(avgRe, avgIm);

    // Draw resultant constructive/destructive interference vector!
    const isConstructive = mag > 0.45;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + avgRe * R, cy - avgIm * R);
    ctx.strokeStyle = isConstructive ? '#22d3ee' : '#f43f5e';
    ctx.lineWidth = isConstructive ? 3.5 : 2.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + avgRe * R, cy - avgIm * R, isConstructive ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isConstructive ? '#67e8f9' : '#fb7185';
    ctx.fill();

    ctx.fillStyle = isConstructive ? '#67e8f9' : '#94a3b8';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(
      isConstructive
        ? `⚡ k=${probeK} 相长干涉！同向叠加 |Σ|/M = ${mag.toFixed(2)}`
        : `k=${probeK} 相消干涉（矢量抵消 |Σ|/M = ${mag.toFixed(2)}）`,
      cx,
      18
    );
    ctx.textAlign = 'left';
  }, [data, probeK]);

  // 3. Draw Full-Width QFT Measurement Probability Spectrum P(k) = |alpha_k|^2
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas || !data?.spectrum?.length) return;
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

    const spec = data.spectrum;
    const padL = 44;
    const padR = 16;
    const padT = 26;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxP = Math.max(...spec.map((s) => s.prob), 0.05);
    const barW = Math.max(1.5, plotW / spec.length - 0.6);

    spec.forEach((s, i) => {
      const bx = padL + (i / spec.length) * plotW;
      const bh = (s.prob / maxP) * plotH;
      const isProbed = s.k === probeK;

      if (isProbed) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.fillRect(bx - 3, padT, barW + 6, plotH);
      }

      ctx.fillStyle = isProbed
        ? '#22d3ee'
        : s.is_peak
        ? '#a78bfa'
        : 'rgba(100, 116, 139, 0.45)';
      ctx.fillRect(bx, padT + plotH - bh, barW, bh);

      if (s.is_peak && s.k > 0) {
        ctx.fillStyle = '#ddd6fe';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`k=${s.k}`, bx + barW * 0.5, padT + plotH - bh - 5);
      }
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`P(k)`, 8, padT + 10);
    ctx.fillText(`0`, padL, H - 8);
    ctx.fillText(`Q=${data.q_size}`, padL + plotW - 36, H - 8);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px system-ui';
    ctx.fillText('量子傅里叶变换测量概率谱 P(k) = |α_k|²（点击或拖动下方滑块探测任意频率 k 的相量叠加）', padL, 15);
  }, [data, probeK]);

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
          <span className="flex items-center gap-1.5 font-bold text-violet-300">
            <Atom className="h-4 w-4" />
            量子终章 · Shor 算法 QFT 周期发现
          </span>
          <div className="flex flex-wrap gap-1">
            {PRESET_NS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  const defaultA = val === 15 ? 7 : val === 21 ? 2 : 2;
                  setNVal(val);
                  setAVal(defaultA);
                  execute(val, defaultA, 0);
                }}
                className={`font-mono-num rounded-lg px-2.5 py-1 transition ${
                  nVal === val
                    ? 'bg-violet-500/25 font-bold text-violet-100 ring-1 ring-violet-400/60'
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

      {/* Bottom Full-Width QFT Spectrum + Interactive Frequency Scrubber */}
      <div className="stage-surface flex flex-col gap-2 rounded-2xl p-3">
        <div className="h-[195px] w-full cursor-crosshair">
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

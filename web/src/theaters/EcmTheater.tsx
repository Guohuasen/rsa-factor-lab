import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Zap } from 'lucide-react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';
import { useTheme } from '../lib/theme';

interface EcmTheaterProps {
  result: FactorResult;
  xrayMode: boolean;
}

function formatFactors(facs: [number, number][] | undefined): string {
  if (!facs || facs.length === 0) return '—';
  return facs.map(([p, e]) => (e > 1 ? `${p}^{${e}}` : `${p}`)).join('\\cdot ');
}

export const EcmTheater: React.FC<EcmTheaterProps> = ({ result, xrayMode }) => {
  const { palette } = useTheme();
  const curves: any[] = result.viz?.curves ?? [];
  const defaultCurveIdx = useMemo(() => {
    const winIdx = curves.findIndex((c) => c.status === 'factor_found' || c.status === 'factor_discriminant');
    return winIdx >= 0 ? winIdx : Math.max(0, curves.length - 1);
  }, [curves]);

  const [curveIdx, setCurveIdx] = useState(defaultCurveIdx);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(140);

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setCurveIdx(defaultCurveIdx);
    setStepIdx(0);
    setPlaying((curves[defaultCurveIdx]?.steps?.length ?? 0) > 1);
  }, [result.n, result.seed, result.status, defaultCurveIdx, curves.length]);

  const curve = curves[Math.min(curveIdx, Math.max(0, curves.length - 1))];
  const steps: any[] = curve?.steps ?? [];
  const curStep = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))];
  const canXray = xrayMode && result.crt_available && Boolean(curve?.crt_curve);

  // Render finite-field elliptic curve plane (either E(Fp), E(Fq), or Attacker E(Z/nZ))
  const drawCurvePlane = (
    canvas: HTMLCanvasElement | null,
    mode: 'p' | 'q' | 'n'
  ) => {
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

    if (!curve) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      const emptyMsg =
        result.status === 'prime'
          ? '输入整数为素数，无需构造椭圆曲线。'
          : result.viz?.trivial_reason === 'even'
          ? '预处理已直接分离偶数因子 2，无需执行 ECM 曲线倍乘。'
          : '暂无可绘制的椭圆曲线轨迹。';
      ctx.fillText(emptyMsg, W * 0.5, H * 0.5);
      ctx.textAlign = 'left';
      return;
    }

    const padL = 36;
    const padR = 20;
    const padT = 56; // Room at top for Point at Infinity O portal!
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const accent = mode === 'p' ? palette.pColor : mode === 'q' ? palette.qColor : '#94a3b8';
    const accentDim = mode === 'p' ? palette.pDim : mode === 'q' ? palette.qDim : 'rgba(148, 163, 184, 0.22)';

    // Plot bounding box & symmetry axis y = p/2
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH * 0.5);
    ctx.lineTo(padL + plotW, padT + plotH * 0.5);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.stroke();
    ctx.setLineDash([]);

    // Point at Infinity O Portal at top center
    const infX = padL + plotW * 0.5;
    const infY = 26;
    const upto = Math.min(stepIdx, steps.length - 1);
    const hitInfHere =
      mode === 'p'
        ? Boolean(curStep?.crt?.inf_p)
        : mode === 'q'
        ? Boolean(curStep?.crt?.inf_q)
        : Boolean(curStep?.fracture || curStep?.infinity);

    ctx.beginPath();
    ctx.arc(infX, infY, hitInfHere ? 18 : 13, 0, Math.PI * 2);
    ctx.fillStyle = hitInfHere ? 'rgba(244, 63, 94, 0.28)' : 'rgba(30, 41, 59, 0.85)';
    ctx.fill();
    ctx.strokeStyle = hitInfHere ? '#f43f5e' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = hitInfHere ? 2.4 : 1.2;
    ctx.stroke();

    ctx.fillStyle = hitInfHere ? '#fda4af' : '#cbd5e1';
    ctx.textAlign = 'center';
    if (mode === 'p' || mode === 'q') {
      ctx.font = 'bold 13px serif';
      ctx.fillText('𝒪', infX - 3, infY + 4);
      ctx.font = 'bold 9px monospace';
      ctx.fillText(mode, infX + 6, infY + 7);
    } else {
      ctx.font = 'bold 13px monospace';
      ctx.fillText('∞', infX, infY + 4);
    }
    ctx.textAlign = 'left';

    // Draw finite-field elliptic curve lattice point cloud
    const cloud: [number, number][] =
      mode === 'p'
        ? curve.crt_curve?.cloud_p ?? []
        : mode === 'q'
        ? curve.crt_curve?.cloud_q ?? []
        : [];

    ctx.fillStyle = accentDim;
    for (const [xn, yn] of cloud) {
      const px = padL + xn * plotW;
      const py = padT + (1 - yn) * plotH;
      ctx.fillRect(px - 1.4, py - 1.4, 2.8, 2.8);
    }

    // Draw trajectory jumps up to current step
    const pts: Array<{ x: number; y: number; inf: boolean; prime: number; fracture: boolean }> = [];
    for (let i = 0; i <= upto; i++) {
      const s = steps[i];
      if (mode === 'p' && s.crt) {
        if (s.crt.inf_p || s.crt.xp_n === null) {
          pts.push({ x: infX, y: infY, inf: true, prime: s.prime, fracture: Boolean(s.fracture) });
        } else {
          pts.push({
            x: padL + s.crt.xp_n * plotW,
            y: padT + (1 - s.crt.yp_n) * plotH,
            inf: false,
            prime: s.prime,
            fracture: Boolean(s.fracture),
          });
        }
      } else if (mode === 'q' && s.crt) {
        if (s.crt.inf_q || s.crt.xq_n === null) {
          pts.push({ x: infX, y: infY, inf: true, prime: s.prime, fracture: Boolean(s.fracture) });
        } else {
          pts.push({
            x: padL + s.crt.xq_n * plotW,
            y: padT + (1 - s.crt.yq_n) * plotH,
            inf: false,
            prime: s.prime,
            fracture: Boolean(s.fracture),
          });
        }
      } else {
        if (s.fracture || s.infinity || s.x_norm === null) {
          pts.push({ x: infX, y: infY, inf: true, prime: s.prime, fracture: Boolean(s.fracture) });
        } else {
          pts.push({
            x: padL + s.x_norm * plotW,
            y: padT + (1 - s.y_norm) * plotH,
            inf: false,
            prime: s.prime,
            fracture: Boolean(s.fracture),
          });
        }
      }
    }

    // Connecting glowing chords
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const isLatest = i === pts.length - 1;
      const isSing = b.inf || (b.fracture && mode !== 'q');
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = isSing
        ? '#f43f5e'
        : isLatest
        ? accent
        : mode === 'p'
        ? 'rgba(34, 211, 238, 0.35)'
        : mode === 'q'
        ? 'rgba(245, 158, 11, 0.35)'
        : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = isSing ? 2.6 : isLatest ? 2.0 : 1.1;
      ctx.stroke();
    }

    // Draw visited points (skip solid red blob over the 𝒪 portal label so 𝒪_p / 𝒪_q stays crisp!)
    pts.forEach((pt, i) => {
      const isLast = i === pts.length - 1;
      const isSing = pt.inf || (pt.fracture && mode === 'n');
      if (pt.inf) return;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isLast ? 6 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isSing ? '#f43f5e' : isLast ? accent : 'rgba(226, 232, 240, 0.6)';
      ctx.fill();
    });

    // Dramatic fracture / survival badge (strictly driven by real CRT infinity states!)
    if (curStep?.fracture) {
      const pInf = Boolean(curStep?.crt?.inf_p);
      const qInf = Boolean(curStep?.crt?.inf_q);
      if (mode === 'p') {
        ctx.fillStyle = pInf ? '#fda4af' : '#fde68a';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText(
          pInf ? '到达无穷远点 𝒪(p)：分母 ≡ 0 (mod p)' : '仍处于有限点（分母 ≢ 0 mod p），满足因子分离条件',
          padL + 8,
          padT + 18
        );
      } else if (mode === 'q') {
        ctx.fillStyle = qInf ? '#fda4af' : '#fde68a';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText(
          qInf ? '到达无穷远点 𝒪(q)：分母 ≡ 0 (mod q)' : '仍处于有限点（分母 ≢ 0 mod q），满足因子分离条件',
          padL + 8,
          padT + 18
        );
      } else {
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText('斜率分母不可逆，求得非平凡公因子', padL + 8, padT + 18);
      }
    }

    // Axis captions
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    ctx.fillText('0', padL - 12, padT + plotH + 4);
    ctx.fillText(mode === 'p' ? 'p' : mode === 'q' ? 'q' : 'N', padL + plotW - 6, padT + plotH + 14);
  };

  useEffect(() => {
    if (canXray) {
      drawCurvePlane(leftCanvasRef.current, 'p');
      drawCurvePlane(rightCanvasRef.current, 'q');
    } else {
      drawCurvePlane(leftCanvasRef.current, 'n');
    }
  }, [canXray, curve, steps, stepIdx, curStep, result.status, result.viz?.trivial_reason, palette]);

  const crtCurve = curve?.crt_curve;

  return (
    <div className="flex flex-col gap-3">
      {/* Curve Constellation Strip */}
      <div className="glass-panel flex flex-wrap items-center gap-2 rounded-2xl px-3.5 py-2.5">
        <span className="text-xs font-semibold text-slate-300">随机曲线阵列 ({curves.length} 条, B₁={result.viz?.B1}):</span>
        <div className="flex flex-wrap gap-1.5">
          {curves.map((c, i) => {
            const won = c.status === 'factor_found' || c.status === 'factor_discriminant';
            const selected = i === curveIdx;
            return (
              <button
                key={c.curve}
                type="button"
                onClick={() => {
                  setCurveIdx(i);
                  setStepIdx(0);
                  setPlaying((c.steps?.length ?? 0) > 1);
                }}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono-num text-xs transition ${
                  selected
                    ? won
                      ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400'
                      : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/70'
                    : won
                    ? 'bg-rose-950/50 text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-900/50'
                    : 'bg-slate-900/80 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                {won && <Zap className="h-3 w-3 text-rose-400" />}
                E#{c.curve}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Dual Elliptic Curve Stage */}
      <div className={`grid grid-cols-1 gap-3 ${canXray ? 'lg:grid-cols-2' : ''}`}>
        {/* Left Plane: E(Fp) in CRT X-Ray, or E(Z/nZ) in Attacker Blind Mode */}
        <div className="stage-surface flex flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5">
            <div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${canXray ? 'text-cyan-300' : 'text-slate-200'}`}>
                  {canXray ? (
                    <>
                      <span>隐藏曲线</span>
                      <MathTex tex="E(\mathbb{F}_p)" />
                      <span>· p = {truncateBigInt(result.crt_p, 12)}</span>
                    </>
                  ) : (
                    <>
                      <span>模 N 视角 ·</span>
                      <MathTex tex="E(\mathbb{Z}/n\mathbb{Z})" />
                      <span>仿射点跳变</span>
                    </>
                  )}
                </span>
                {canXray && crtCurve && (
                  crtCurve.order_p_smooth_b1 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-400/40">
                      <CheckCircle2 className="h-3 w-3" /> 群阶 B₁-光滑
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300 ring-1 ring-slate-700">
                      <AlertTriangle className="h-3 w-3 text-amber-400" /> 群阶非光滑（停留有限点）
                    </span>
                  )
                )}
              </div>
              {canXray && crtCurve && (
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {crtCurve.order_p ? (
                    <MathTex tex={`\\#E(\\mathbb{F}_p) = ${crtCurve.order_p} = ${formatFactors(crtCurve.order_p_factors)}`} />
                  ) : (
                    <span>Hasse 区间：[{truncateBigInt(crtCurve.hasse_p?.[0], 10)}, {truncateBigInt(crtCurve.hasse_p?.[1], 10)}]</span>
                  )}
                </div>
              )}
            </div>
            <span className="font-mono-num text-[11px] text-slate-400">
              {curStep ? `乘子 ${curStep.prime} (k=${curStep.power})` : ''}
            </span>
          </div>
          <div className="h-[340px] w-full">
            <canvas ref={leftCanvasRef} className="h-full w-full" />
          </div>
        </div>

        {/* Right Plane: E(Fq) when CRT X-Ray is ON */}
        {canXray && (
          <div className="stage-surface flex flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <span>同步曲线</span>
                    <MathTex tex="E(\mathbb{F}_q)" />
                    <span>· q = {truncateBigInt(result.crt_q, 12)}</span>
                  </span>
                  {crtCurve && (
                    crtCurve.order_q_smooth_b1 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-400/40">
                        <CheckCircle2 className="h-3 w-3" /> 群阶 B₁-光滑
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200 ring-1 ring-amber-400/30">
                        <AlertTriangle className="h-3 w-3" /> 群阶非光滑（停留有限点）
                      </span>
                    )
                  )}
                </div>
                {crtCurve && (
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {crtCurve.order_q ? (
                      <MathTex tex={`\\#E(\\mathbb{F}_q) = ${crtCurve.order_q} = ${formatFactors(crtCurve.order_q_factors)}`} />
                    ) : (
                      <span>Hasse 区间：[{truncateBigInt(crtCurve.hasse_q?.[0], 10)}, {truncateBigInt(crtCurve.hasse_q?.[1], 10)}]</span>
                    )}
                  </div>
                )}
              </div>
              <span className="font-mono-num text-[11px] text-amber-300/80">
                {curStep?.crt ? `(${truncateBigInt(curStep.crt.xq, 6)}, ${truncateBigInt(curStep.crt.yq, 6)})` : ''}
              </span>
            </div>
            <div className="h-[340px] w-full">
              <canvas ref={rightCanvasRef} className="h-full w-full" />
            </div>
          </div>
        )}
      </div>

      {/* Fracture Telemetry Readout */}
      {curve?.status === 'factor_found' && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-xl border-rose-500/30 bg-rose-950/20 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-rose-200">
            <Zap className="h-4 w-4 text-rose-400" />
            <span>
              <strong>曲线 E#{curve.curve} 发生模逆断裂</strong>：在基素数乘子 <code className="font-mono-num text-cyan-300">ℓ={curve.fail_prime}</code> 时，斜率分母不可逆，提取出非平凡素因子
            </span>
          </div>
          <MathTex tex={`\\gcd(${truncateBigInt(curve.fail_denom, 12)},\\, N) = ${truncateBigInt(curve.factor, 14)}`} className="text-rose-200" />
        </div>
      )}

      <TimelineBar
        total={steps.length}
        index={stepIdx}
        playing={playing}
        speedMs={speedMs}
        onIndexChange={setStepIdx}
        onPlayingChange={setPlaying}
        onSpeedChange={setSpeedMs}
        label={curStep ? `当前步骤：乘以素数幂 ${curStep.power}（基素数 ${curStep.prime}）` : undefined}
      />
    </div>
  );
};

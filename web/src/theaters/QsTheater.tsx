import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Waves, Grid3X3 } from 'lucide-react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';

interface QsTheaterProps {
  result: FactorResult;
}

export const QsTheater: React.FC<QsTheaterProps> = ({ result }) => {
  const viz = result.viz || {};
  const factorBase: number[] = viz.factor_base ?? [];
  const sieveSnap = viz.sieve_snapshot;
  const relations: any[] = viz.relations ?? [];
  const elimSteps: any[] = viz.elimination_steps ?? [];
  const dependencies: any[] = viz.dependencies ?? [];

  // Stage 1: Prime harmonic sieve playback index (0 .. factorBase.length)
  const [primeStep, setPrimeStep] = useState(factorBase.length);
  const [sievePlaying, setSievePlaying] = useState(false);

  // Stage 2: GF(2) elimination step playback index
  const [elimIdx, setElimIdx] = useState(Math.max(0, elimSteps.length - 1));
  const [elimPlaying, setElimPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(140);

  const sieveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (elimSteps.length > 1) {
      setPrimeStep(factorBase.length);
      setSievePlaying(false);
      setElimIdx(0);
      setElimPlaying(true);
    } else {
      // On budget-stopped runs with no GF(2) elimination yet, play Stage 1 sieve waves so progress is immediately visible
      setPrimeStep(0);
      setSievePlaying(factorBase.length > 0);
      setElimIdx(0);
      setElimPlaying(false);
    }
  }, [result.n, result.seed, result.status, factorBase.length, elimSteps.length]);

  // Draw Stage 1: Parabola Q(x) = x^2 - N Harmonic Sieve Wave
  useEffect(() => {
    const canvas = sieveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(300, rect.width);
    const H = Math.max(210, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (!sieveSnap?.points?.length) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      const reason = viz.trivial_reason;
      const msg =
        result.status === 'prime'
          ? '输入整数为素数，无需执行二次筛分。'
          : reason === 'even'
          ? '预处理直接命中偶数因子 2，无需启动抛物线筛分。'
          : reason === 'perfect_square'
          ? '输入整数为完全平方数（N = (√N)²），开方预处理即完成分解。'
          : reason === 'direct_divisor' || viz.direct_divisor
          ? `构造因子基时已直接整除命中素因子 ${viz.direct_divisor ?? result.factors[0] ?? ''}，无需进入筛分阶段。`
          : '当前预算在完成首个筛分区间前即已终止，暂无可绘制的筛分采样点。';
      ctx.fillText(msg, W * 0.5, H * 0.5);
      ctx.textAlign = 'left';
      return;
    }

    const pts: any[] = sieveSnap.points;
    const padL = 42;
    const padR = 16;
    const padT = 30;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxLog = Math.max(...pts.map((p) => p.init_log2), 1);
    const activePrimes = new Set(factorBase.slice(0, primeStep));
    const currentPrime = primeStep > 0 ? factorBase[primeStep - 1] : null;
    const barW = Math.max(2, plotW / pts.length - 1.2);

    // Baseline zero energy line (Smooth Crystal horizon)
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    // Draw sieve bars
    const hitPositions: number[] = [];
    pts.forEach((pt, i) => {
      const bx = padL + (i / pts.length) * plotW;
      const initH = (pt.init_log2 / maxLog) * plotH;

      // Ghost silhouette of original log2(Q(x)) parabola
      ctx.fillStyle = 'rgba(51, 65, 85, 0.36)';
      ctx.fillRect(bx, padT + plotH - initH, barW, initH);

      // Compute remaining log2 after primes up to primeStep
      let dropped = 0;
      let hitCurrentPrime = false;
      for (const h of pt.hits || []) {
        if (activePrimes.has(h.p)) {
          dropped += h.drop;
          if (h.p === currentPrime) hitCurrentPrime = true;
        }
      }
      const remLog = pt.smooth && primeStep >= factorBase.length ? 0 : Math.max(0, pt.init_log2 - dropped);
      const isNowSmooth = pt.smooth && remLog <= 0.15;

      if (hitCurrentPrime) hitPositions.push(bx + barW * 0.5);

      if (isNowSmooth) {
        // Glowing Emerald B-Smooth Crystal pillar!
        const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
        grad.addColorStop(0, 'rgba(16, 185, 129, 0.0)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0.72)');
        ctx.fillStyle = grad;
        ctx.fillRect(bx, padT, Math.max(barW, 3.2), plotH);
        ctx.beginPath();
        ctx.arc(bx + barW * 0.5, padT + plotH - 5, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#34d399';
        ctx.fill();
      } else {
        const remH = (remLog / maxLog) * plotH;
        ctx.fillStyle = hitCurrentPrime ? '#38bdf8' : 'rgba(56, 189, 248, 0.52)';
        ctx.fillRect(bx, padT + plotH - remH, barW, remH);
      }
    });

    // Draw harmonic comb arcs for the currently active prime p_i!
    if (currentPrime && hitPositions.length >= 2) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < Math.min(hitPositions.length - 1, 24); k++) {
        const x1 = hitPositions[k];
        const x2 = hitPositions[k + 1];
        const midX = (x1 + x2) * 0.5;
        const arcH = Math.min(24, Math.max(8, (x2 - x1) * 0.28));
        ctx.beginPath();
        ctx.moveTo(x1, padT + 12);
        ctx.quadraticCurveTo(midX, padT + 12 - arcH, x2, padT + 12);
        ctx.stroke();
      }
    }

    // Labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`log₂Q`, 4, padT + 10);
    ctx.fillText('0 (光滑)', 2, padT + plotH + 3);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px system-ui';
    ctx.fillText(
      currentPrime
        ? `当前筛波素数 p = ${currentPrime}（命中 ${hitPositions.length} 个二次剩余根点，削减 log₂(${currentPrime})）`
        : '筛分前原始能量 log₂(x² − N)（点击播放观察素因子基逐波削峰）',
      padL,
      16
    );
  }, [sieveSnap, primeStep, factorBase, result.status, result.factors, viz.trivial_reason, viz.direct_divisor]);

  // Reconstruct live GF(2) matrix state up to elimIdx
  const matrixState = useMemo(() => {
    const cols = Math.min(22, factorBase.length);
    const maxRows = Math.min(18, relations.length);
    const rows: Array<{
      rowIdx: number;
      x: string;
      bits: number[];
      isPivot: boolean;
      pivotCol: number | null;
      isZero: boolean;
    }> = relations.slice(0, maxRows).map((r) => ({
      rowIdx: r.row,
      x: r.x,
      bits: (r.parity || []).slice(0, cols),
      isPivot: false,
      pivotCol: null,
      isZero: false,
    }));

    const activeStep = elimSteps[Math.min(elimIdx, Math.max(0, elimSteps.length - 1))];
    for (let i = 0; i <= Math.min(elimIdx, elimSteps.length - 1); i++) {
      const st = elimSteps[i];
      const target = rows.find((r) => r.rowIdx === st.row);
      if (!target) continue;
      if (st.kind === 'xor_cancel' && st.after_bits) {
        target.bits = st.after_bits.slice(0, cols);
      } else if (st.kind === 'pivot_insert') {
        target.isPivot = true;
        target.pivotCol = st.pivot_col;
        if (st.after_bits) target.bits = st.after_bits.slice(0, cols);
      } else if (st.kind === 'zero_dependency') {
        target.bits = new Array(cols).fill(0);
        target.isZero = true;
      }
    }
    return { cols, rows, activeStep };
  }, [relations, elimSteps, elimIdx, factorBase.length]);

  const winningDep = dependencies.find((d) => !d.trivial) || dependencies[dependencies.length - 1];
  const selectedSet = new Set<number>(matrixState.activeStep?.selected_rows ?? []);

  return (
    <div className="flex flex-col gap-3">
      {/* Stage 1: Harmonic Parabola Sieve */}
      <div className="stage-surface flex flex-col gap-2 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-cyan-400" />
            <span className="text-xs font-bold text-slate-100">阶段一 · 抛物线谐波筛分声谱</span>
            <MathTex
              tex={`Q(x) = x^2 - N \\quad (B=${viz.B ?? '\\text{—}'},\\; |\\mathcal{F}|=${viz.factor_base_total ?? factorBase.length})`}
              className="text-xs text-cyan-200"
            />
          </div>
          <span className="font-mono-num text-[11px] text-emerald-300">
            已捕获 {viz.total_relations ?? 0} 条 B-光滑关系（绿柱 = 能量归零晶体）
          </span>
        </div>

        <div className="h-[215px] w-full">
          <canvas ref={sieveCanvasRef} className="h-full w-full" />
        </div>

        <TimelineBar
          total={factorBase.length + 1}
          index={primeStep}
          playing={sievePlaying}
          speedMs={160}
          onIndexChange={setPrimeStep}
          onPlayingChange={setSievePlaying}
          label={primeStep > 0 ? `已扫过前 ${primeStep} 个因子基素数 (≤ ${factorBase[primeStep - 1]})` : '原始抛物线状态'}
        />
      </div>

      {/* Stage 2: Live GF(2) Gaussian Elimination Laser Matrix */}
      <div className="stage-surface flex flex-col gap-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-bold text-slate-100">阶段二 · GF(2) 指数奇偶矩阵实时异或消元</span>
          </div>
          {matrixState.activeStep && (
            <span className="rounded-full bg-slate-900/90 px-2.5 py-0.5 font-mono-num text-[11px] text-cyan-200 ring-1 ring-cyan-500/30">
              {matrixState.activeStep.kind === 'xor_cancel'
                ? `行 R${matrixState.activeStep.row} ⊕ 主元行 R${matrixState.activeStep.pivot_row}（消去列 p=${factorBase[matrixState.activeStep.pivot_col] ?? '?'}）`
                : matrixState.activeStep.kind === 'pivot_insert'
                ? `登记主元行 R${matrixState.activeStep.row}（主元列 p=${factorBase[matrixState.activeStep.pivot_col] ?? '?'}）`
                : `得到零向量：组合行 {${(matrixState.activeStep.selected_rows || []).map((r: number) => `R${r}`).join(', ')}}`}
            </span>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/75 p-2.5">
          {matrixState.rows.length > 0 ? (
            <table className="w-full border-separate border-spacing-1 text-center font-mono-num text-[10px]">
              <thead>
                <tr className="text-slate-400">
                  <th className="px-1.5 text-left">关系</th>
                  {factorBase.slice(0, matrixState.cols).map((p, ci) => (
                    <th
                      key={p}
                      className={`px-1 ${
                        matrixState.activeStep?.pivot_col === ci ? 'font-bold text-cyan-300' : ''
                      }`}
                    >
                      {p}
                    </th>
                  ))}
                  <th className="px-2 text-right">状态</th>
                </tr>
              </thead>
              <tbody>
                {matrixState.rows.map((r) => {
                  const isActiveTarget = matrixState.activeStep?.row === r.rowIdx;
                  const isActivePivot = matrixState.activeStep?.pivot_row === r.rowIdx && matrixState.activeStep?.kind === 'xor_cancel';
                  const inZeroCombo = matrixState.activeStep?.kind === 'zero_dependency' && selectedSet.has(r.rowIdx);
                  return (
                    <tr
                      key={r.rowIdx}
                      className={`transition ${
                        inZeroCombo
                          ? 'bg-emerald-500/15'
                          : isActiveTarget
                          ? 'bg-amber-500/15'
                          : isActivePivot
                          ? 'bg-cyan-500/15'
                          : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-1.5 text-left text-slate-300">
                        R{r.rowIdx}
                      </td>
                      {r.bits.map((b, ci) => {
                        const isPivotCell = matrixState.activeStep?.pivot_col === ci && (isActiveTarget || isActivePivot);
                        return (
                          <td key={ci}>
                            <span
                              className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] transition ${
                                isPivotCell
                                  ? 'bg-rose-500 font-bold text-white shadow-[0_0_10px_rgba(244,63,94,0.8)]'
                                  : b === 1
                                  ? inZeroCombo
                                    ? 'bg-emerald-400 font-bold text-slate-950'
                                    : 'bg-cyan-500/75 text-slate-950'
                                  : 'bg-slate-900/90 text-slate-700'
                              }`}
                            >
                              {b}
                            </span>
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap px-2 text-right">
                        {r.isZero ? (
                          <span className="font-bold text-emerald-300">ZERO ✓</span>
                        ) : inZeroCombo ? (
                          <span className="text-amber-300">选中参与</span>
                        ) : isActivePivot ? (
                          <span className="text-cyan-300">发射 XOR</span>
                        ) : r.isPivot ? (
                          <span className="text-slate-500">主元</span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="py-6 text-center text-xs text-slate-400">
              {result.status === 'prime'
                ? '输入整数为素数，无需构造 GF(2) 指数奇偶矩阵。'
                : viz.trivial_reason || viz.direct_divisor
                ? '已在预处理阶段直接分解完成，无需执行 GF(2) 高斯消元。'
                : '当前预算内尚未收集到足够的光滑关系，可适当调大光滑界 B 或预算。'}
            </p>
          )}
        </div>

        {/* Congruence of Squares Result Card */}
        {winningDep && (
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-emerald-200">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span>零向量合成平方同余：</span>
              <MathTex
                tex={`X^2 \\equiv Y^2 \\pmod N \\;\\Rightarrow\\; ${truncateBigInt(winningDep.X, 10)}^2 \\equiv ${truncateBigInt(winningDep.Y, 10)}^2`}
              />
            </div>
            <MathTex
              tex={`\\gcd(|X-Y|,\\,N) = ${truncateBigInt(winningDep.factor_found || winningDep.gcd_minus, 14)}`}
              className="font-bold text-rose-300"
            />
          </div>
        )}

        <TimelineBar
          total={elimSteps.length}
          index={elimIdx}
          playing={elimPlaying}
          speedMs={speedMs}
          onIndexChange={setElimIdx}
          onPlayingChange={setElimPlaying}
          onSpeedChange={setSpeedMs}
          label="GF(2) 高斯消元回放"
        />
      </div>
    </div>
  );
};

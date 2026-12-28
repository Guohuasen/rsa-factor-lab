import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Play,
  Shuffle,
  Sliders,
  Sparkles,
} from 'lucide-react';
import type { AlgoId, AlgoMeta, FactorResult, SampleResult } from '../lib/types';
import { generateSample, runFactor, truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { SceneChrome } from '../components/SceneChrome';
import { useTheme } from '../lib/theme';
import { RhoTheater } from '../theaters/RhoTheater';
import { EcmTheater } from '../theaters/EcmTheater';
import { QsTheater } from '../theaters/QsTheater';
import { FermatTheater } from '../theaters/FermatTheater';
import { SmoothGroupTheater } from '../theaters/SmoothGroupTheater';
import { TrialTheater } from '../theaters/TrialTheater';

interface TheaterChamberProps {
  algorithms: AlgoMeta[];
  externalRequest?: {
    nonce: number;
    algorithm: AlgoId;
    sample?: SampleResult;
    params?: Record<string, any>;
    xray: boolean;
  } | null;
}

const PROFILE_OPTIONS = [
  { id: 'visual_small', label: '教学精显 (22–26b)', bits: 24 },
  { id: 'balanced', label: '平衡双素数', bits: 32 },
  { id: 'close', label: '相近素因子 (Fermat)', bits: 56 },
  { id: 'smooth_minus', label: 'p−1 光滑素数', bits: 48 },
  { id: 'smooth_plus', label: 'p+1 光滑素数', bits: 40 },
  { id: 'small', label: '含较小因子', bits: 36 },
];

const DEFAULT_PROFILE_FOR_ALGO: Record<AlgoId, { profile: string; bits: number; seed: number }> = {
  rho: { profile: 'visual_small', bits: 24, seed: 42 },
  ecm: { profile: 'visual_small', bits: 22, seed: 17 },
  qs: { profile: 'balanced', bits: 26, seed: 9 },
  fermat: { profile: 'close', bits: 56, seed: 42 },
  pminus1: { profile: 'smooth_minus', bits: 48, seed: 42 },
  pplus1: { profile: 'smooth_plus', bits: 40, seed: 42 },
  trial: { profile: 'small', bits: 28, seed: 42 },
};

export const TheaterChamber: React.FC<TheaterChamberProps> = ({ algorithms, externalRequest }) => {
  const { palette, projector } = useTheme();
  const [algo, setAlgo] = useState<AlgoId>('rho');
  const [nInput, setNInput] = useState('12606029');
  const [knownP, setKnownP] = useState<string | null>(null);
  const [knownQ, setKnownQ] = useState<string | null>(null);
  const [profile, setProfile] = useState('visual_small');
  const [bits, setBits] = useState(24);
  const [seed, setSeed] = useState(42);
  const [xrayMode, setXrayMode] = useState(true);

  // Tunable algorithm params
  const [brent, setBrent] = useState(false);
  const [b1, setB1] = useState(80);
  const [curves, setCurves] = useState(24);
  const [qsB, setQsB] = useState(80);
  const [showParams, setShowParams] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FactorResult | null>(null);

  const executeRun = useCallback(
    async (
      targetN: string,
      targetAlgo: AlgoId,
      opts?: {
        kp?: string | null;
        kq?: string | null;
        overrideParams?: Record<string, any>;
        targetSeed?: number;
      }
    ) => {
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, any> = opts?.overrideParams ?? {
          brent,
          B1: targetAlgo === 'ecm' ? b1 : Math.max(b1, 1000),
          curves,
          B: qsB,
        };
        const res = await runFactor({
          n: targetN.trim(),
          algorithm: targetAlgo,
          params,
          seed: opts?.targetSeed ?? seed,
          time_limit: 4.0,
          max_ops: 350_000,
          known_p: opts?.kp ?? knownP,
          known_q: opts?.kq ?? knownQ,
        });
        setResult(res);
      } catch (err: any) {
        setError(err?.message || '分解执行失败');
      } finally {
        setLoading(false);
      }
    },
    [brent, b1, curves, qsB, seed, knownP, knownQ]
  );

  // Initial auto-load with Act 1 visual_small Pollard rho (skip if mounted directly via externalRequest)
  useEffect(() => {
    if (externalRequest) return;
    let cancelled = false;
    (async () => {
      try {
        const s = await generateSample(24, 'visual_small', 42);
        if (cancelled) return;
        setNInput(s.n);
        setKnownP(s.p);
        setKnownQ(s.q);
        await executeRun(s.n, 'rho', { kp: s.p, kq: s.q, overrideParams: { brent: false } });
      } catch {
        // ignore initial error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // React to Guided Defense Tour external scene switches
  useEffect(() => {
    if (!externalRequest) return;
    const { algorithm, sample, params, xray } = externalRequest;
    setAlgo(algorithm);
    setXrayMode(xray);
    if (params?.brent !== undefined) setBrent(Boolean(params.brent));
    if (params?.B1 !== undefined) setB1(Number(params.B1));
    if (params?.curves !== undefined) setCurves(Number(params.curves));
    if (params?.B !== undefined) setQsB(Number(params.B));
    if (sample) {
      setNInput(sample.n);
      setKnownP(sample.p);
      setKnownQ(sample.q);
      setBits(sample.bits);
      setProfile(sample.profile);
      setSeed(sample.seed);
      executeRun(sample.n, algorithm, {
        kp: sample.p,
        kq: sample.q,
        overrideParams: params,
        targetSeed: sample.seed,
      });
    }
  }, [externalRequest]);

  const handleSelectAlgo = async (nextAlgo: AlgoId) => {
    setAlgo(nextAlgo);
    const def = DEFAULT_PROFILE_FOR_ALGO[nextAlgo];
    setProfile(def.profile);
    setBits(def.bits);
    setSeed(def.seed);
    if (nextAlgo === 'ecm') setB1(60);
    if (nextAlgo === 'pminus1' || nextAlgo === 'pplus1') setB1(1200);
    if (nextAlgo === 'qs') setQsB(75);
    try {
      const s = await generateSample(def.bits, def.profile, def.seed);
      setNInput(s.n);
      setKnownP(s.p);
      setKnownQ(s.q);
      const overrideParams =
        nextAlgo === 'rho'
          ? { brent: false }
          : nextAlgo === 'ecm'
          ? { B1: 60, curves: 24 }
          : nextAlgo === 'qs'
          ? { B: 75, interval: 140 }
          : { B1: 1200 };
      await executeRun(s.n, nextAlgo, { kp: s.p, kq: s.q, overrideParams, targetSeed: def.seed });
    } catch (err: any) {
      setError(err?.message || '样本生成失败');
    }
  };

  const handleGenerateAndRun = async () => {
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    try {
      const s = await generateSample(bits, profile, nextSeed);
      setNInput(s.n);
      setKnownP(s.p);
      setKnownQ(s.q);
      await executeRun(s.n, algo, { kp: s.p, kq: s.q, targetSeed: nextSeed });
    } catch (err: any) {
      setError(err?.message || '样本生成失败');
    }
  };

  const supportsCrt = algo === 'rho' || algo === 'ecm' || algo === 'pminus1' || algo === 'pplus1';
  const activeMeta = algorithms.find((a) => a.id === algo);

  return (
    <div className="flex flex-col gap-2.5">
      {/* 1. Compact Single-Row Algorithm Selector + CRT X-Ray Switch (zero 2-row wrap) */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {algorithms.map((a) => {
            const active = a.id === algo;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleSelectAlgo(a.id)}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? palette.isDoc
                      ? 'bg-[#d4b06a]/22 font-semibold text-[#f4e2b3] ring-1 ring-[#d4b06a]/60'
                      : 'bg-cyan-500/20 font-semibold text-cyan-100 ring-1 ring-cyan-400/60'
                    : 'bg-slate-900/70 text-slate-400 ring-1 ring-slate-800/90 hover:bg-slate-800/80 hover:text-slate-200'
                }`}
              >
                <span>{a.name}</span>
                <span className={`hidden text-[10px] 2xl:inline ${active ? (palette.isDoc ? 'text-[#e3c37f]' : 'text-cyan-300') : 'text-slate-500'}`}>
                  <MathTex
                    tex={
                      ({
                        rho: 'O(N^{1/4})',
                        ecm: 'L_p[1/2, \\sqrt{2}]',
                        qs: 'L_N[1/2, 1]',
                        fermat: 'O(|p-q|^2/\\sqrt{N})',
                        pminus1: 'O(B_1 \\log N)',
                        pplus1: 'O(B_1 \\log N)',
                        trial: 'O(\\sqrt{N})',
                      } as Record<string, string>)[a.id] || a.complexity
                    }
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Compact CRT X-Ray Lens Switch */}
        <button
          type="button"
          onClick={() => setXrayMode((v) => !v)}
          disabled={!supportsCrt}
          title={supportsCrt ? '切换仅模 N 视角 (Z/nZ) 与 CRT 事后投影视角 (Z/pZ × Z/qZ)' : '当前算法直接呈现几何或矩阵过程'}
          className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            !supportsCrt
              ? 'cursor-not-allowed bg-slate-900/60 text-slate-500 ring-1 ring-slate-800'
              : xrayMode
              ? palette.isDoc
                ? 'xray-glow bg-[#d4b06a]/20 text-[#f4e2b3]'
                : 'xray-glow bg-cyan-500/20 text-cyan-100'
              : 'bg-slate-900 text-slate-300 ring-1 ring-slate-700 hover:ring-[#d4b06a]/50'
          }`}
        >
          {xrayMode && supportsCrt ? (
            <Eye className={`h-3.5 w-3.5 ${palette.isDoc ? 'text-[#e3c37f]' : 'text-cyan-300'}`} />
          ) : (
            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
          )}
          <span>{supportsCrt ? (xrayMode ? 'CRT 投影：开启' : '仅模 N 视角') : '几何直视'}</span>
        </button>
      </div>

      {/* 2. Compact Input & Sample Workbench (auto-hidden in Projector Mode to raise visual focal point) */}
      {!projector && (
        <div className="glass-panel flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs">
          <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1.5">
            <span className={`font-mono-num shrink-0 whitespace-nowrap font-bold ${palette.isDoc ? 'text-[#e3c37f]' : 'text-cyan-400'}`}>
              N =
            </span>
            <input
              type="text"
              value={nInput}
              onChange={(e) => {
                setNInput(e.target.value.replace(/[^0-9]/g, ''));
                setKnownP(null);
                setKnownQ(null);
              }}
              placeholder="输入任意十进制合数..."
              className="font-mono-num w-full bg-transparent text-xs text-slate-100 outline-none"
            />
            <span className="font-mono-num whitespace-nowrap text-[10px] text-slate-500">
              {nInput ? `${BigInt(nInput || '0').toString(2).length} bit` : ''}
            </span>
          </div>

          <select
            value={profile}
            onChange={(e) => {
              const p = e.target.value;
              setProfile(p);
              const found = PROFILE_OPTIONS.find((o) => o.id === p);
              if (found) setBits(found.bits);
            }}
            className="rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5 text-xs text-slate-200 outline-none"
          >
            {PROFILE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5">
            <span className="text-slate-400">位宽</span>
            <input
              type="number"
              min={14}
              max={128}
              value={bits}
              onChange={(e) => setBits(Number(e.target.value))}
              className={`font-mono-num w-11 bg-transparent text-center outline-none ${palette.isDoc ? 'text-[#f4e2b3]' : 'text-cyan-200'}`}
            />
          </div>

          <button
            type="button"
            onClick={handleGenerateAndRun}
            disabled={loading}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-slate-200 transition hover:border-[#d4b06a]/50 hover:text-[#f4e2b3]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            换样本
          </button>

          <button
            type="button"
            onClick={() => setShowParams((v) => !v)}
            className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 transition ${
              showParams
                ? palette.isDoc
                  ? 'border-[#d4b06a]/55 bg-[#d4b06a]/15 text-[#f4e2b3]'
                  : 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900/90 text-slate-300'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            调参
          </button>

          <button
            type="button"
            onClick={() => executeRun(nInput, algo)}
            disabled={loading || !nInput}
            className={`flex cursor-pointer items-center gap-1 rounded-lg px-3.5 py-1.5 font-semibold transition hover:brightness-110 disabled:opacity-50 ${
              palette.isDoc
                ? 'bg-[#e3c37f] text-[#05050a]'
                : 'bg-gradient-to-r from-cyan-500 to-sky-500 text-slate-950'
            }`}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {loading ? '计算中…' : '执行分解'}
          </button>
        </div>
      )}

      {/* Collapsible Algorithm Parameters Drawer */}
      {showParams && (
        <div className="glass-panel flex flex-wrap items-center gap-4 rounded-xl px-4 py-2.5 text-xs">
          {algo === 'rho' && (
            <label className="flex cursor-pointer items-center gap-2 text-slate-200">
              <input
                type="checkbox"
                checked={brent}
                onChange={(e) => setBrent(e.target.checked)}
                className="accent-cyan-400"
              />
              启用 Brent 批量 GCD 加速（取消勾选可观察经典 Floyd 龟兔逐步追踪）
            </label>
          )}
          {(algo === 'ecm' || algo === 'pminus1' || algo === 'pplus1') && (
            <label className="flex items-center gap-2 text-slate-300">
              光滑界 B₁:
              <input
                type="number"
                min={10}
                max={20000}
                value={b1}
                onChange={(e) => setB1(Number(e.target.value))}
                className="font-mono-num w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-cyan-200"
              />
            </label>
          )}
          {algo === 'ecm' && (
            <label className="flex items-center gap-2 text-slate-300">
              最大曲线数:
              <input
                type="number"
                min={2}
                max={100}
                value={curves}
                onChange={(e) => setCurves(Number(e.target.value))}
                className="font-mono-num w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-cyan-200"
              />
            </label>
          )}
          {algo === 'qs' && (
            <label className="flex items-center gap-2 text-slate-300">
              因子基界 B:
              <input
                type="number"
                min={15}
                max={2000}
                value={qsB}
                onChange={(e) => setQsB(Number(e.target.value))}
                className="font-mono-num w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-cyan-200"
              />
            </label>
          )}
          <label className="flex items-center gap-2 text-slate-300">
            随机种子:
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
              className="font-mono-num w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-cyan-200"
            />
          </label>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Documentary Academic Literature & Intuition Chrome */}
      <SceneChrome citationKey={algo} />

      {/* 3. Compact Result & Telemetry Strip */}
      {result && (
        <div className="glass-panel flex flex-col gap-1.5 rounded-xl px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                  result.status === 'factored'
                    ? palette.isDoc
                      ? 'bg-[#d4b06a]/18 text-[#f4e2b3] ring-1 ring-[#d4b06a]/45'
                      : 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                    : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {result.status === 'factored' ? '分解成功 · 已核验' : `预算终止 (${result.status})`}
              </span>

              {result.factors.length === 2 ? (
                <MathTex
                  tex={`${truncateBigInt(result.n, 16)} = \\color{${palette.pColor}}{${truncateBigInt(result.factors[0], 14)}} \\times \\color{${palette.qColor}}{${truncateBigInt(result.factors[1], 14)}}`}
                  className="font-mono-num text-sm"
                />
              ) : (
                <span className="font-mono-num text-slate-300">N = {truncateBigInt(result.n, 24)}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3.5 font-mono-num text-[11px] text-slate-300">
              <span className="flex items-center gap-1">
                <Activity className="h-3.5 w-3.5 text-[#73bdf2]" />
                耗时 <strong className="text-slate-100">{result.metrics.elapsed_ms.toFixed(2)} ms</strong>
              </span>
              <span className="flex items-center gap-1">
                <Cpu className="h-3.5 w-3.5 text-[#e3c37f]" />
                算术操作 <strong className="text-slate-100">{result.metrics.total_ops.toLocaleString()}</strong>
              </span>
              <span>
                乘/平方 <strong className="text-slate-100">{result.metrics.mul_sqr_ops.toLocaleString()}</strong>
              </span>
              <span>
                GCD <strong className="text-[#e87a6e]">{result.metrics.counts?.gcd ?? 0}</strong>
              </span>
            </div>
          </div>

          {result.status !== 'factored' && result.status !== 'prime' && (
            <div className="border-t border-slate-800/70 pt-1.5 text-[11px] text-amber-200/90 [text-wrap:pretty]">
              当前 {result.bits}-bit 样本在单次交互预算（350,000 次算术操作 / 4 秒）内未完成分解，下方保留预算耗尽前已记录的搜索轨迹供回放观察；如需观察完整分解过程，平衡双素数建议选择 22–38 bit，相近素因子或光滑素数可演示至 96–128 bit。
            </div>
          )}
        </div>
      )}

      {/* 4. Active Bespoke Mathematical Theater */}
      {result && (
        <div className="min-h-[460px]">
          {result.algorithm === 'rho' && <RhoTheater result={result} xrayMode={xrayMode} />}
          {result.algorithm === 'ecm' && <EcmTheater result={result} xrayMode={xrayMode} />}
          {result.algorithm === 'qs' && <QsTheater result={result} />}
          {result.algorithm === 'fermat' && <FermatTheater result={result} />}
          {(result.algorithm === 'pminus1' || result.algorithm === 'pplus1') && (
            <SmoothGroupTheater result={result} xrayMode={xrayMode} />
          )}
          {result.algorithm === 'trial' && <TrialTheater result={result} />}
        </div>
      )}
    </div>
  );
};

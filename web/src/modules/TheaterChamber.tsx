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
    <div className="flex flex-col gap-3">
      {/* 1. Algorithm Selector Strip + CRT X-Ray Lens Switch */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {algorithms.map((a) => {
            const active = a.id === algo;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleSelectAlgo(a.id)}
                className={`group flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/60 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
                    : 'bg-slate-900/70 text-slate-400 ring-1 ring-slate-800/90 hover:bg-slate-800/80 hover:text-slate-200'
                }`}
              >
                <span>{a.name}</span>
                <span className={`font-mono-num text-[10px] ${active ? 'text-cyan-300' : 'text-slate-500'}`}>
                  {a.complexity}
                </span>
              </button>
            );
          })}
        </div>

        {/* Iconic CRT X-Ray Lens Toggle */}
        <button
          type="button"
          onClick={() => setXrayMode((v) => !v)}
          disabled={!supportsCrt}
          title={supportsCrt ? '切换攻击者盲态 (Z/nZ) 与 CRT 上帝视角 (Z/pZ × Z/qZ)' : '当前算法已直接呈现几何/线性代数本质'}
          className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            !supportsCrt
              ? 'cursor-not-allowed bg-slate-900/60 text-slate-500 ring-1 ring-slate-800'
              : xrayMode
              ? 'xray-glow bg-cyan-500/20 text-cyan-100'
              : 'bg-slate-900 text-slate-300 ring-1 ring-slate-700 hover:ring-cyan-500/50'
          }`}
        >
          {xrayMode && supportsCrt ? <Eye className="h-4 w-4 text-cyan-300" /> : <EyeOff className="h-4 w-4 text-slate-400" />}
          <div className="text-left leading-tight">
            <div>{supportsCrt ? (xrayMode ? 'CRT 透视镜：开启' : '攻击者盲区模式') : '几何直视模式'}</div>
            <div className="text-[10px] font-normal text-slate-400">
              {supportsCrt
                ? xrayMode
                  ? '事后投影 Z/pZ × Z/qZ'
                  : '仅见混沌模 N 序列'
                : '直视几何与矩阵机理'}
            </div>
          </div>
        </button>
      </div>

      {/* 2. Compact Interactive Input & Sample Generator Workbench */}
      <div className="glass-panel flex flex-wrap items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs">
        <div className="flex min-w-[230px] flex-1 items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-1.5">
          <span className="font-mono-num shrink-0 whitespace-nowrap font-bold text-cyan-400">N =</span>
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
          className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-2.5 py-2 text-xs text-slate-200 outline-none"
        >
          {PROFILE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 px-2.5 py-1.5">
          <span className="text-slate-400">位宽</span>
          <input
            type="number"
            min={14}
            max={128}
            value={bits}
            onChange={(e) => setBits(Number(e.target.value))}
            className="font-mono-num w-12 bg-transparent text-center text-cyan-200 outline-none"
          />
        </div>

        <button
          type="button"
          onClick={handleGenerateAndRun}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-200"
        >
          <Shuffle className="h-3.5 w-3.5" />
          换一组样本
        </button>

        <button
          type="button"
          onClick={() => setShowParams((v) => !v)}
          className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 transition ${
            showParams ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200' : 'border-slate-700 bg-slate-900/90 text-slate-300'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          调参
        </button>

        <button
          type="button"
          onClick={() => executeRun(nInput, algo)}
          disabled={loading || !nInput}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 px-4 py-2 font-semibold text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.3)] transition hover:brightness-110 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {loading ? '计算中…' : '立即分解'}
        </button>
      </div>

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

      {/* 3. Live Result & Telemetry Strip */}
      {result && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                result.status === 'factored'
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {result.status === 'factored' ? '分解成功 · 乘积已核验' : `未在预算内分解 (${result.status})`}
            </span>

            {result.factors.length === 2 ? (
              <MathTex
                tex={`${truncateBigInt(result.n, 16)} = \\color{#22d3ee}{${truncateBigInt(result.factors[0], 14)}} \\times \\color{#f59e0b}{${truncateBigInt(result.factors[1], 14)}}`}
                className="font-mono-num text-sm"
              />
            ) : (
              <span className="font-mono-num text-slate-300">N = {truncateBigInt(result.n, 24)}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono-num text-[11px] text-slate-300">
            <span className="flex items-center gap-1">
              <Activity className="h-3.5 w-3.5 text-cyan-400" />
              耗时 <strong className="text-cyan-200">{result.metrics.elapsed_ms.toFixed(2)} ms</strong>
            </span>
            <span className="flex items-center gap-1">
              <Cpu className="h-3.5 w-3.5 text-amber-400" />
              总算术操作 <strong className="text-amber-200">{result.metrics.total_ops.toLocaleString()}</strong>
            </span>
            <span>
              乘/平方 <strong className="text-slate-100">{result.metrics.mul_sqr_ops.toLocaleString()}</strong>
            </span>
            <span>
              GCD <strong className="text-rose-300">{result.metrics.counts?.gcd ?? 0}</strong>
            </span>
            {result.crt_available && (
              <span className="inline-flex items-center gap-1 rounded-md bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-300 ring-1 ring-cyan-500/30">
                <Sparkles className="h-3 w-3" />
                {result.crt_source === 'discovered' ? 'CRT 事后投影就绪' : 'CRT 教学透视就绪'}
              </span>
            )}
          </div>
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

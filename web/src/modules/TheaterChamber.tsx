import React, { useCallback, useEffect, useRef, useState } from 'react';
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

const ALGO_SUITABLE_HINT: Record<AlgoId, string> = {
  rho: 'Pollard ρ 在 4 秒预算内可演示 22–64 bit 平衡双素数，或 36–128 bit 含较小因子样本。',
  ecm: '椭圆曲线法 ECM 仅依赖最小素因子大小，可演示 22–64 bit 平衡双素数，或 36–128 bit 含较小因子样本。',
  qs: '二次筛法 QS 的复杂度仅取决于模数总位宽（不利用相近素数或 p±1 光滑性），在 4 秒教学预算内适合演示 22–52 bit 平衡合数。',
  fermat: 'Fermat 平方差专门针对「相近素因子」（可演示至 128 bit）；对平衡双素数或光滑素数会迅速耗尽预算。',
  pminus1: 'Pollard p − 1 专门针对「p−1 光滑素数」（可演示至 128 bit）；若 p−1 含大素因子则无法分解。',
  pplus1: 'Williams p + 1 专门针对「p+1 光滑素数」（可演示至 128 bit）；若 p+1 含大素因子则无法分解。',
  trial: '试除法 Trial 适合演示 14–34 bit 小合数，或 28–96 bit 含较小因子样本。',
};

const MATCHED_ALGO_FOR_PROFILE: Record<string, { algo: AlgoId; label: string }> = {
  close: { algo: 'fermat', label: 'Fermat 平方差' },
  smooth_minus: { algo: 'pminus1', label: 'Pollard p − 1' },
  smooth_plus: { algo: 'pplus1', label: 'Williams p + 1' },
  small: { algo: 'rho', label: 'Pollard ρ' },
};

function computeAutoParams(targetAlgo: AlgoId, targetBits: number) {
  if (targetAlgo === 'rho') {
    return { brent: targetBits > 38, B1: 1200, curves: 24, B: 80 };
  }
  if (targetAlgo === 'ecm') {
    const b1 = targetBits <= 26 ? 60 : targetBits <= 36 ? 150 : targetBits <= 48 ? 400 : 1200;
    const curves = targetBits <= 32 ? 24 : 36;
    return { brent: false, B1: b1, curves, B: 80 };
  }
  if (targetAlgo === 'qs') {
    const B = targetBits <= 26 ? 80 : targetBits <= 36 ? 120 : targetBits <= 48 ? 300 : 600;
    const interval = targetBits <= 34 ? 160 : 256;
    return { brent: false, B1: 1200, curves: 24, B, interval };
  }
  if (targetAlgo === 'pminus1' || targetAlgo === 'pplus1') {
    const b1 = targetBits <= 48 ? 1200 : 2000;
    return { brent: false, B1: b1, curves: 24, B: 80 };
  }
  return { brent: false, B1: 1200, curves: 24, B: 80 };
}

function estimateBitsFromString(nStr: string, fallback: number): number {
  try {
    const cleaned = nStr.trim();
    if (!cleaned || !/^\d+$/.test(cleaned)) return fallback;
    return BigInt(cleaned).toString(2).length;
  } catch {
    return fallback;
  }
}

export const TheaterChamber: React.FC<TheaterChamberProps> = ({ algorithms, externalRequest }) => {
  const { palette, projector } = useTheme();
  const [algo, setAlgo] = useState<AlgoId>('rho');
  const [nInput, setNInput] = useState('12606029');
  const [knownP, setKnownP] = useState<string | null>(null);
  const [knownQ, setKnownQ] = useState<string | null>(null);
  const [profile, setProfile] = useState('visual_small');
  const [sampleProfile, setSampleProfile] = useState<string | null>('visual_small');
  const [bits, setBits] = useState(24);
  const [seed, setSeed] = useState(42);
  const [xrayMode, setXrayMode] = useState(true);
  const reqIdRef = useRef(0);

  // Tunable algorithm params (auto-scale with bit width unless manually overridden in the drawer)
  const [brent, setBrent] = useState(false);
  const [b1, setB1] = useState(80);
  const [curves, setCurves] = useState(24);
  const [qsB, setQsB] = useState(80);
  const [manualParams, setManualParams] = useState(false);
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
        useAutoParams?: boolean;
      }
    ) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const effBits = estimateBitsFromString(targetN, bits);
        let params: Record<string, any>;
        if (opts?.overrideParams) {
          params = opts.overrideParams;
        } else if (opts?.useAutoParams ?? !manualParams) {
          const auto = computeAutoParams(targetAlgo, effBits);
          setBrent(auto.brent);
          setB1(auto.B1);
          setCurves(auto.curves);
          setQsB(auto.B);
          params = auto;
        } else {
          const safeB1 = Number.isFinite(b1) && b1 >= 10 ? Math.min(20000, b1) : 250;
          const safeCurves = Number.isFinite(curves) && curves >= 2 ? Math.min(100, curves) : 24;
          const safeQsB = Number.isFinite(qsB) && qsB >= 15 ? Math.min(2000, qsB) : 80;
          params = {
            brent,
            B1: targetAlgo === 'ecm' ? safeB1 : Math.max(safeB1, 1000),
            curves: safeCurves,
            B: safeQsB,
          };
        }
        const safeSeed = Number.isFinite(opts?.targetSeed ?? seed) ? Number(opts?.targetSeed ?? seed) : 42;
        const res = await runFactor({
          n: targetN.trim(),
          algorithm: targetAlgo,
          params,
          seed: safeSeed,
          time_limit: 4.0,
          max_ops: 1_500_000,
          known_p: opts?.kp !== undefined ? opts.kp : knownP,
          known_q: opts?.kq !== undefined ? opts.kq : knownQ,
        });
        if (reqId !== reqIdRef.current) return;
        setResult(res);
      } catch (err: any) {
        if (reqId !== reqIdRef.current) return;
        setError(err?.message || '分解执行失败');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [brent, b1, curves, qsB, seed, knownP, knownQ, bits, manualParams]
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
    setManualParams(false);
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
      setSampleProfile(sample.profile);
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
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    setAlgo(nextAlgo);
    setManualParams(false);
    const def = DEFAULT_PROFILE_FOR_ALGO[nextAlgo];
    setProfile(def.profile);
    setSampleProfile(def.profile);
    setBits(def.bits);
    setSeed(def.seed);
    const auto = computeAutoParams(nextAlgo, def.bits);
    setBrent(auto.brent);
    setB1(auto.B1);
    setCurves(auto.curves);
    setQsB(auto.B);
    try {
      const s = await generateSample(def.bits, def.profile, def.seed);
      if (reqId !== reqIdRef.current) return;
      setNInput(s.n);
      setBits(s.bits);
      setKnownP(s.p);
      setKnownQ(s.q);
      await executeRun(s.n, nextAlgo, { kp: s.p, kq: s.q, overrideParams: auto, targetSeed: def.seed });
    } catch (err: any) {
      if (reqId === reqIdRef.current) {
        setError(err?.message || '样本生成失败');
        setLoading(false);
      }
    }
  };

  const handleRunCurrentNWithAlgo = async (nextAlgo: AlgoId) => {
    setAlgo(nextAlgo);
    setManualParams(false);
    const effBits = estimateBitsFromString(nInput, bits);
    const auto = computeAutoParams(nextAlgo, effBits);
    setBrent(auto.brent);
    setB1(auto.B1);
    setCurves(auto.curves);
    setQsB(auto.B);
    await executeRun(nInput, nextAlgo, { kp: knownP, kq: knownQ, overrideParams: auto, targetSeed: seed });
  };

  const handleGenerateAndRun = async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    const nextSeed = (Number.isFinite(seed) ? seed : 42) + 1;
    const safeBits = Math.max(14, Math.min(128, Number.isFinite(bits) && bits >= 14 ? Math.round(bits) : 24));
    setBits(safeBits);
    setSeed(nextSeed);
    try {
      const s = await generateSample(safeBits, profile, nextSeed);
      if (reqId !== reqIdRef.current) return;
      setNInput(s.n);
      setBits(s.bits);
      setSampleProfile(s.profile);
      setKnownP(s.p);
      setKnownQ(s.q);
      await executeRun(s.n, algo, { kp: s.p, kq: s.q, targetSeed: nextSeed, useAutoParams: !manualParams });
    } catch (err: any) {
      if (reqId === reqIdRef.current) {
        setError(err?.message || '样本生成失败');
        setLoading(false);
      }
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
                setSampleProfile(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nInput && !loading) {
                  executeRun(nInput, algo);
                }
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
                onChange={(e) => {
                  setManualParams(true);
                  setBrent(e.target.checked);
                }}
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
                onChange={(e) => {
                  setManualParams(true);
                  setB1(Number(e.target.value));
                }}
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
                onChange={(e) => {
                  setManualParams(true);
                  setCurves(Number(e.target.value));
                }}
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
                onChange={(e) => {
                  setManualParams(true);
                  setQsB(Number(e.target.value));
                }}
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
                    : result.status === 'prime'
                    ? 'bg-sky-500/18 text-sky-200 ring-1 ring-sky-400/40'
                    : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {result.status === 'factored'
                  ? '分解成功 · 已核验'
                  : result.status === 'prime'
                  ? '输入为素数 · 无需分解'
                  : result.status === 'exhausted'
                  ? '参数范围已穷尽 (exhausted)'
                  : `预算终止 (${result.status})`}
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

          {result.status === 'prime' && (
            <div className="border-t border-slate-800/70 pt-1.5 text-[11px] text-sky-200/90 [text-wrap:pretty]">
              Miller-Rabin 素性检验确认 N = {truncateBigInt(result.n, 28)} 为素数，不存在非平凡因子；可点击上方「换样本」或输入合数进行分解演示。
            </div>
          )}

          {result.status !== 'factored' && result.status !== 'prime' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-1.5 text-[11px] text-amber-200/90 [text-wrap:pretty]">
              <span>
                当前 {result.bits}-bit 样本未在单次交互预算内完成分解（下方保留耗尽前的真实搜索轨迹）。{ALGO_SUITABLE_HINT[algo]}
              </span>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {sampleProfile && MATCHED_ALGO_FOR_PROFILE[sampleProfile] && MATCHED_ALGO_FOR_PROFILE[sampleProfile].algo !== algo && (
                  <button
                    type="button"
                    onClick={() => handleRunCurrentNWithAlgo(MATCHED_ALGO_FOR_PROFILE[sampleProfile].algo)}
                    className="cursor-pointer rounded-md border border-[#e3c37f]/50 bg-[#d4b06a]/18 px-2 py-0.5 text-[11px] font-semibold text-[#f4e2b3] transition hover:bg-[#d4b06a]/30"
                  >
                    改用 {MATCHED_ALGO_FOR_PROFILE[sampleProfile].label} 分解此 N
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSelectAlgo(algo)}
                  className="cursor-pointer rounded-md border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[11px] text-slate-200 transition hover:border-[#d4b06a]/50 hover:text-[#f4e2b3]"
                >
                  载入当前算法适用样本
                </button>
              </div>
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

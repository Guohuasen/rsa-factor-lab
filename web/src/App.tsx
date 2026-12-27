import React, { useEffect, useState } from 'react';
import {
  Atom,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Cpu,
  Flag,
  Microscope,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { AlgoId, AlgoMeta, DefenseAct, ObservatoryTab, SampleResult } from './lib/types';
import { fetchHealth } from './lib/api';
import { TheaterChamber } from './modules/TheaterChamber';
import { AttackSandbox } from './modules/AttackSandbox';
import { ArenaChamber } from './modules/ArenaChamber';
import { ShorTheater } from './modules/ShorTheater';

export const App: React.FC = () => {
  const [tab, setTab] = useState<ObservatoryTab>('theater');
  const [algorithms, setAlgorithms] = useState<AlgoMeta[]>([]);
  const [acts, setActs] = useState<DefenseAct[]>([]);
  const [backendOk, setBackendOk] = useState<boolean | null>(null);

  // Guided 6-Act Defense Director Mode
  const [tourOpen, setTourOpen] = useState(false);
  const [actIdx, setActIdx] = useState(0);

  // Cross-chamber dispatch triggers for Guided Defense Mode
  const [theaterReq, setTheaterReq] = useState<{
    nonce: number;
    algorithm: AlgoId;
    sample?: SampleResult;
    params?: Record<string, any>;
    xray: boolean;
  } | null>(null);
  const [sandboxReq, setSandboxReq] = useState<{ nonce: number; submode: 'batch_gcd' | 'wiener' | 'weak' } | null>(null);
  const [arenaSampleReq, setArenaSampleReq] = useState<{ nonce: number; sample: SampleResult } | null>(null);
  const [shorReq, setShorReq] = useState<{ nonce: number; n: number; a: number } | null>(null);

  useEffect(() => {
    fetchHealth()
      .then((h) => {
        setAlgorithms(h.algorithms);
        setActs(h.defense_acts);
        setBackendOk(true);
      })
      .catch(() => setBackendOk(false));
  }, []);

  const activateAct = (nextIdx: number) => {
    if (!acts.length) return;
    const bounded = (nextIdx + acts.length) % acts.length;
    setActIdx(bounded);
    const act = acts[bounded];
    setTab(act.tab);
    const nonce = Date.now();
    if (act.tab === 'theater' && act.algorithm) {
      setTheaterReq({
        nonce,
        algorithm: act.algorithm,
        sample: act.sample,
        params: act.params,
        xray: act.xray_default,
      });
    } else if (act.tab === 'sandbox') {
      setSandboxReq({ nonce, submode: (act.submode as any) || 'batch_gcd' });
    } else if (act.tab === 'arena' && act.sample) {
      setArenaSampleReq({ nonce, sample: act.sample });
    } else if (act.tab === 'shor' && act.shor_params) {
      setShorReq({ nonce, n: act.shor_params.n, a: act.shor_params.a });
    }
  };

  const toggleDirectorMode = () => {
    const next = !tourOpen;
    setTourOpen(next);
    if (next && acts.length > 0) {
      activateAct(actIdx);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!tourOpen || !acts.length) return;
      if (e.altKey && e.key === 'ArrowRight') activateAct(actIdx + 1);
      if (e.altKey && e.key === 'ArrowLeft') activateAct(actIdx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tourOpen, acts.length, actIdx]);

  return (
    <div className="min-h-screen pb-24">
      {/* Top Observatory Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050811]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-violet-500 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.35)]">
              <Microscope className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-slate-50">
                  CrypTelescope
                </h1>
                <span className="rounded-md bg-cyan-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-cyan-300 ring-1 ring-cyan-500/30">
                  RSA 机理观测台 v2
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                大整数分解 3D 代数透视 · 实战攻防 · 量子视野
              </p>
            </div>
          </div>

          {/* 4 Main Observatory Chambers */}
          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-950/80 p-1">
            {[
              { id: 'theater' as const, icon: Microscope, label: '7大分解机理剧场' },
              { id: 'sandbox' as const, icon: ShieldAlert, label: 'RSA 实战攻防沙盒' },
              { id: 'arena' as const, icon: Flag, label: '实时竞速 & 3D 地形' },
              { id: 'shor' as const, icon: Atom, label: '量子终章 · Shor' },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/50'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Live Engine Pill + Guided Defense Director Button */}
          <div className="flex items-center gap-2.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] md:inline-flex ${
                backendOk
                  ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
              }`}
            >
              <Cpu className="h-3 w-3" />
              {backendOk ? '本地真实密码学引擎在线' : '连接计算引擎中…'}
            </span>

            <button
              id="director-mode-btn"
              data-testid="director-mode-btn"
              type="button"
              onClick={toggleDirectorMode}
              className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tourOpen
                  ? 'bg-gradient-to-r from-violet-500 to-cyan-500 text-slate-950 shadow-[0_0_24px_rgba(139,92,246,0.45)]'
                  : 'border border-violet-400/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" />
              <span>{tourOpen ? '退出演示剧本' : '答辩导演模式 (6幕)'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Active Chamber Main Content (conditional mount ensures crisp 60fps WebGL & exact Canvas dimensions) */}
      <main className="mx-auto max-w-[1440px] px-4 pt-4">
        {tab === 'theater' && <TheaterChamber algorithms={algorithms} externalRequest={theaterReq} />}
        {tab === 'sandbox' && <AttackSandbox externalMode={sandboxReq} />}
        {tab === 'arena' && <ArenaChamber algorithms={algorithms} externalSample={arenaSampleReq} />}
        {tab === 'shor' && <ShorTheater externalParams={shorReq} />}
      </main>

      {/* Floating 6-Act Guided Defense Director Bar */}
      {tourOpen && (
        <div
          id="director-tour-bar"
          data-testid="director-tour-bar"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-[1360px]"
        >
          <div className="glass-panel rounded-2xl border-violet-500/40 bg-[#090f20]/95 px-4 py-3 shadow-[0_0_40px_rgba(139,92,246,0.28)]">
            {acts[actIdx] ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/25 font-mono-num text-xs font-bold text-violet-200 ring-1 ring-violet-400/50">
                  {acts[actIdx].act}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-50">{acts[actIdx].title}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] text-cyan-200">
                      <Sparkles className="h-2.5 w-2.5" /> 答辩高亮看点
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300">{acts[actIdx].narration}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => activateAct(actIdx - 1)}
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
                  title="上一幕"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1">
                  {acts.map((a, i) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => activateAct(i)}
                      className={`font-mono-num h-7 w-7 rounded-lg text-xs font-bold transition ${
                        i === actIdx
                          ? 'bg-gradient-to-br from-violet-500 to-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {a.act}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => activateAct(actIdx + 1)}
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
                  title="下一幕"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTourOpen(false)}
                  className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  title="收起导览"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>正在加载 6 幕答辩剧本…</span>
                <button type="button" onClick={() => setTourOpen(false)} className="text-slate-400 hover:text-white">关闭</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default App;

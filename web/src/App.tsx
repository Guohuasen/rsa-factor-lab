import React, { useEffect, useState } from 'react';
import {
  Atom,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Flag,
  Microscope,
  Monitor,
  Palette,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AlgoId, AlgoMeta, DefenseAct, ObservatoryTab, SampleResult } from './lib/types';
import { fetchHealth } from './lib/api';
import { useTheme } from './lib/theme';
import { DocumentaryIntro } from './components/DocumentaryIntro';
import { TheaterChamber } from './modules/TheaterChamber';
import { AttackSandbox } from './modules/AttackSandbox';
import { ArenaChamber } from './modules/ArenaChamber';
import { ShorTheater } from './modules/ShorTheater';

export const App: React.FC = () => {
  const { mode, toggleMode, projector, toggleProjector, palette } = useTheme();
  const [tab, setTab] = useState<ObservatoryTab>('theater');
  const [algorithms, setAlgorithms] = useState<AlgoMeta[]>([]);
  const [acts, setActs] = useState<DefenseAct[]>([]);
  const [backendOk, setBackendOk] = useState<boolean | null>(null);
  const [introOpen, setIntroOpen] = useState(false);

  const [tourOpen, setTourOpen] = useState(false);
  const [actIdx, setActIdx] = useState(0);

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
      if (introOpen || !tourOpen || !acts.length) return;
      if (e.altKey && e.key === 'ArrowRight') activateAct(actIdx + 1);
      if (e.altKey && e.key === 'ArrowLeft') activateAct(actIdx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [introOpen, tourOpen, acts.length, actIdx]);

  const activeAct = acts[actIdx];

  return (
    <div className="min-h-screen pb-8">
      {/* Main app container: inert while opener modal is active so keyboard cannot touch background */}
      <div
        aria-hidden={introOpen || undefined}
        // @ts-expect-error inert is standard HTML attribute supported by Chromium/Edge/Firefox/Safari
        inert={introOpen ? '' : undefined}
      >
        {/* Responsive Observatory Header: single-row at >=1280px, clean wrap without overflow at 1024px/853px */}
        <header
          className={`sticky top-0 z-30 border-b backdrop-blur-xl transition-colors ${
            palette.isDoc
              ? 'border-[#d4b06a]/22 bg-[#05050a]/95'
              : 'border-slate-800/80 bg-[#050811]/92'
          }`}
        >
          <div id="app-header-row" className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 xl:flex-nowrap xl:px-4">
            {/* Brand */}
            <div className="flex shrink-0 items-center gap-2">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  palette.isDoc
                    ? 'border border-[#d4b06a]/50 bg-[#d4b06a]/14 text-[#f4e2b3]'
                    : 'bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950'
                }`}
              >
                <Microscope className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-1.5">
                <h1
                  className={`text-sm font-bold whitespace-nowrap ${
                    palette.isDoc ? 'font-doc-serif tracking-wider text-[#f4e2b3]' : 'text-slate-50'
                  }`}
                >
                  CrypTelescope
                </h1>
                {!projector && (
                  <span
                    className={`hidden rounded px-1.5 py-0.5 text-[10px] font-medium 2xl:inline ${
                      palette.isDoc
                        ? 'bg-[#d4b06a]/12 text-[#d4b06a] ring-1 ring-[#d4b06a]/30'
                        : 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                    }`}
                  >
                    RSA 大整数分解实验平台
                  </span>
                )}
                <span
                  className={`h-2 w-2 rounded-full ${backendOk ? 'bg-emerald-400' : 'bg-rose-400'}`}
                  title={backendOk ? '本地计算服务已连接' : '正在连接本地计算服务'}
                />
              </div>
            </div>

            {/* 4 Main Chambers */}
            <nav
              aria-label="主导航"
              className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-800/80 bg-slate-950/80 p-0.5 sm:gap-1 sm:p-1"
            >
              {[
                { id: 'theater' as const, icon: Microscope, label: '分解演示' },
                { id: 'sandbox' as const, icon: ShieldAlert, label: 'RSA 攻击示例' },
                { id: 'arena' as const, icon: Flag, label: '方法比较' },
                { id: 'shor' as const, icon: Atom, label: 'Shor 周期查找' },
              ].map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold transition sm:px-2.5 ${
                      active
                        ? palette.isDoc
                          ? 'bg-[#d4b06a]/20 text-[#f4e2b3] ring-1 ring-[#d4b06a]/55'
                          : 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/50'
                        : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right Controls: All accessible & never clipped at 1024px even in Projector Mode */}
            <div id="app-header-actions" className="flex flex-wrap items-center gap-1.5">
              <button
                id="intro-film-btn"
                type="button"
                onClick={() => setIntroOpen(true)}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium transition sm:px-2.5 sm:py-1.5 ${
                  palette.isDoc
                    ? 'border-[#d4b06a]/40 bg-[#d4b06a]/10 text-[#f4e2b3] hover:bg-[#d4b06a]/20'
                    : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                }`}
                title="打开开场序幕《分解的形状》"
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>序幕</span>
              </button>

              <button
                id="projector-mode-btn"
                type="button"
                onClick={toggleProjector}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium transition sm:px-2.5 sm:py-1.5 ${
                  projector
                    ? palette.isDoc
                      ? 'border-[#e3c37f] bg-[#e3c37f] font-bold text-[#05050a]'
                      : 'border-cyan-400 bg-cyan-400 font-bold text-slate-950'
                    : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-[#d4b06a]/50 hover:text-[#f4e2b3]'
                }`}
                title="投影模式：收起输入配置栏并增大字号与线条对比度"
              >
                <Monitor className="h-3.5 w-3.5 shrink-0" />
                <span>{projector ? '退出投影' : '投影模式'}</span>
              </button>

              <button
                id="theme-toggle-btn"
                type="button"
                onClick={toggleMode}
                className="flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1 text-xs font-medium text-slate-300 transition hover:border-[#d4b06a]/50 hover:text-[#f4e2b3] sm:px-2.5 sm:py-1.5"
                title="切换典藏金线与深空青蓝配色"
              >
                <Palette className="h-3.5 w-3.5 shrink-0 text-[#d4b06a]" />
                <span>{mode === 'documentary' ? '典藏金线' : '深空青蓝'}</span>
              </button>

              <button
                id="director-mode-btn"
                data-testid="director-mode-btn"
                type="button"
                onClick={toggleDirectorMode}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-semibold transition sm:px-2.5 sm:py-1.5 ${
                  tourOpen
                    ? palette.isDoc
                      ? 'border-[#e3c37f] bg-[#e3c37f] text-[#05050a]'
                      : 'border-cyan-400 bg-cyan-400 text-slate-950'
                    : palette.isDoc
                    ? 'border-[#6fb8f0]/45 bg-[#6fb8f0]/12 text-[#a8dcff] hover:bg-[#6fb8f0]/22'
                    : 'border-violet-400/45 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
                }`}
              >
                <Clapperboard className="h-3.5 w-3.5 shrink-0" />
                <span>{tourOpen ? '收起导览' : '课堂导览'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Non-overlapping In-Flow 6-Act Guided Bar (balanced wrapping prevents orphan characters) */}
        {tourOpen && (
          <div
            id="director-tour-bar"
            data-testid="director-tour-bar"
            className={`border-b transition ${
              palette.isDoc
                ? 'border-[#d4b06a]/25 bg-[#0b0b13]/95'
                : 'border-cyan-500/25 bg-slate-950/95'
            }`}
          >
            <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-2.5 px-4 py-2">
              {activeAct ? (
                <>
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span
                      className={`font-mono-num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        palette.isDoc
                          ? 'bg-[#d4b06a]/20 text-[#f4e2b3] ring-1 ring-[#d4b06a]/50'
                          : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
                      }`}
                    >
                      {activeAct.act}
                    </span>
                    <div className="min-w-0 leading-snug [text-wrap:balance]">
                      <div className="text-xs font-bold text-slate-100">{activeAct.title}</div>
                      <p className="mt-0.5 hidden text-xs text-slate-300 md:block [text-wrap:balance]">
                        {activeAct.narration}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => activateAct(actIdx - 1)}
                      className="cursor-pointer rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-[#d4b06a]"
                      title="上一幕 (Alt+←)"
                      aria-label="上一幕"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    {acts.map((a, i) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => activateAct(i)}
                        className={`font-mono-num h-6 w-6 cursor-pointer rounded-md text-xs font-bold transition ${
                          i === actIdx
                            ? palette.isDoc
                              ? 'bg-[#e3c37f] text-[#05050a]'
                              : 'bg-cyan-400 text-slate-950'
                            : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {a.act}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => activateAct(actIdx + 1)}
                      className="cursor-pointer rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-[#d4b06a]"
                      title="下一幕 (Alt+→)"
                      aria-label="下一幕"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTourOpen(false)}
                      className="ml-1 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                      title="收起导览"
                      aria-label="收起导览"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <span className="text-xs text-slate-400">正在加载 6 幕导览…</span>
              )}
            </div>
          </div>
        )}

        {/* Main Active Chamber */}
        <main className="mx-auto max-w-[1520px] px-4 pt-2.5">
          {tab === 'theater' && <TheaterChamber algorithms={algorithms} externalRequest={theaterReq} />}
          {tab === 'sandbox' && <AttackSandbox externalMode={sandboxReq} />}
          {tab === 'arena' && <ArenaChamber algorithms={algorithms} externalSample={arenaSampleReq} />}
          {tab === 'shor' && <ShorTheater externalParams={shorReq} />}
        </main>
      </div>

      {/* Pure-Code SVG Documentary Opener Modal */}
      <DocumentaryIntro
        open={introOpen}
        onClose={() => setIntroOpen(false)}
        onJumpToAct={(i) => {
          setTourOpen(true);
          activateAct(i);
        }}
      />
    </div>
  );
};

export default App;

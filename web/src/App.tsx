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

  // Guided 6-Act Defense Director Bar (docked in-flow below header -> NEVER covers playback controls!)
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
      {/* Compact Single-Row Observatory Header (never wraps at 1280px+) */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-xl transition-colors ${
          palette.isDoc
            ? 'border-[#d4b06a]/22 bg-[#05050a]/95'
            : 'border-slate-800/80 bg-[#050811]/92'
        }`}
      >
        <div className="mx-auto flex max-w-[1520px] items-center justify-between gap-2 px-4 py-2">
          {/* Brand */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                palette.isDoc
                  ? 'border border-[#d4b06a]/50 bg-[#d4b06a]/14 text-[#f4e2b3]'
                  : 'bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950'
              }`}
            >
              <Microscope className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <h1
                  className={`text-sm font-bold ${
                    palette.isDoc ? 'font-doc-serif tracking-wider text-[#f4e2b3]' : 'text-slate-50'
                  }`}
                >
                  CrypTelescope
                </h1>
                <span
                  className={`hidden rounded px-1.5 py-0.5 text-[10px] font-medium xl:inline ${
                    palette.isDoc
                      ? 'bg-[#d4b06a]/12 text-[#d4b06a] ring-1 ring-[#d4b06a]/30'
                      : 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                  }`}
                >
                  RSA 机理观测台
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${backendOk ? 'bg-emerald-400' : 'bg-rose-400'}`}
                  title={backendOk ? '本地计算引擎在线' : '连接计算引擎中'}
                />
              </div>
            </div>
          </div>

          {/* 4 Main Chambers (nowrap compact pills) */}
          <nav className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-950/80 p-1">
            {[
              { id: 'theater' as const, icon: Microscope, label: '分解机理剧场' },
              { id: 'sandbox' as const, icon: ShieldAlert, label: 'RSA 攻防沙盒' },
              { id: 'arena' as const, icon: Flag, label: '竞速 & 3D地形' },
              { id: 'shor' as const, icon: Atom, label: 'Shor 量子周期' },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? palette.isDoc
                        ? 'bg-[#d4b06a]/20 text-[#f4e2b3] ring-1 ring-[#d4b06a]/55'
                        : 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/50'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Unified Documentary Gold / Observatory Palette */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              id="intro-film-btn"
              type="button"
              onClick={() => setIntroOpen(true)}
              className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                palette.isDoc
                  ? 'border-[#d4b06a]/40 bg-[#d4b06a]/10 text-[#f4e2b3] hover:bg-[#d4b06a]/20'
                  : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
              }`}
              title="播放开场序幕短片《分解的形状》"
            >
              <Film className="h-3.5 w-3.5" />
              <span>序幕</span>
            </button>

            <button
              id="projector-mode-btn"
              type="button"
              onClick={toggleProjector}
              className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                projector
                  ? palette.isDoc
                    ? 'border-[#e3c37f] bg-[#e3c37f] font-bold text-[#05050a]'
                    : 'border-cyan-400 bg-cyan-400 font-bold text-slate-950'
                  : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-[#d4b06a]/50 hover:text-[#f4e2b3]'
              }`}
              title="教室投影模式：隐藏次要配置条、放大字号与线条对比度，抬升主画布视野"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{projector ? '退出投影' : '投影模式'}</span>
            </button>

            <button
              id="theme-toggle-btn"
              type="button"
              onClick={toggleMode}
              className="hidden cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-[#d4b06a]/50 hover:text-[#f4e2b3] lg:flex"
              title="切换『典藏金线』与『深空青蓝』配色"
            >
              <Palette className="h-3.5 w-3.5 text-[#d4b06a]" />
              <span>{mode === 'documentary' ? '典藏金线' : '深空青蓝'}</span>
            </button>

            <button
              id="director-mode-btn"
              data-testid="director-mode-btn"
              type="button"
              onClick={toggleDirectorMode}
              className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                tourOpen
                  ? palette.isDoc
                    ? 'border-[#e3c37f] bg-[#e3c37f] text-[#05050a]'
                    : 'border-cyan-400 bg-cyan-400 text-slate-950'
                  : palette.isDoc
                  ? 'border-[#6fb8f0]/45 bg-[#6fb8f0]/12 text-[#a8dcff] hover:bg-[#6fb8f0]/22'
                  : 'border-violet-400/45 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" />
              <span>{tourOpen ? '收起导览' : '答辩导览'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Non-overlapping In-Flow 6-Act Guided Defense Bar (docked neatly above stage, never overlaps bottom controls!) */}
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
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                      palette.isDoc
                        ? 'bg-[#d4b06a]/20 text-[#f4e2b3] ring-1 ring-[#d4b06a]/50'
                        : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
                    }`}
                  >
                    {activeAct.act}
                  </span>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-100">{activeAct.title}</span>
                    <span className="ml-2 hidden text-xs text-slate-400 xl:inline">
                      {activeAct.narration}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => activateAct(actIdx - 1)}
                    className="cursor-pointer rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-[#d4b06a]"
                    title="上一幕 (Alt+←)"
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
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTourOpen(false)}
                    className="ml-1 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                    title="收起导览"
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

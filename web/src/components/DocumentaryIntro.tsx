import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';

interface DocumentaryIntroProps {
  open: boolean;
  onClose: () => void;
  onJumpToAct?: (actIndex: number) => void;
}

interface Chapter {
  id: string;
  year: string;
  titleZh: string;
  latin: string;
  citation: string;
  seal: string;
  caption: string;
  durationMs: number;
}

const CHAPTERS: Chapter[] = [
  {
    id: 'title',
    year: '1977',
    titleZh: '分解的形状',
    latin: 'DE FORMA FACTORIZATIONIS',
    citation: 'Rivest · Shamir · Adleman · Comm. ACM 1978',
    seal: '序',
    caption: '乘积只需微秒，逆向分解却构筑起现代公钥密码的高墙。',
    durationMs: 6500,
  },
  {
    id: 'rho',
    year: '1975',
    titleZh: '隐藏的 ρ 环',
    latin: 'COLLISIO IN ANULO OCCULTO',
    citation: 'J. M. Pollard · BIT Numerical Mathematics 1975',
    seal: '环',
    caption: '攻击者眼中是模 N 混沌噪声；透过中国剩余定理，序列在模 p 悄然收口成环。',
    durationMs: 7000,
  },
  {
    id: 'ecm',
    year: '1987',
    titleZh: '双曲线的断裂',
    latin: 'FRACTURA AD INFINITUM',
    citation: 'H. W. Lenstra Jr. · Annals of Mathematics 1987',
    seal: '裂',
    caption: '当一条椭圆曲线在模 p 下撞入无穷远点 𝒪，斜率分母不可逆，素因子应声现形。',
    durationMs: 7000,
  },
  {
    id: 'attacks',
    year: '2012',
    titleZh: '现实密钥的裂缝',
    latin: 'MINING YOUR PS AND QS',
    citation: 'Heninger et al. · USENIX Security 2012',
    seal: '破',
    caption: '理论再坚固，随机数枯竭导致的两台设备共享素数，也会让密钥网瞬间坍塌。',
    durationMs: 6800,
  },
  {
    id: 'shor',
    year: '1994',
    titleZh: '量子相长干涉',
    latin: 'TRANSFORMATA FOURIER QUANTICA',
    citation: 'Peter W. Shor · IEEE FOCS 1994',
    seal: '量',
    caption: '当经典算力止步于亚指数高墙，量子相量在周期频率齐刷刷对齐，重塑安全边界。',
    durationMs: 7200,
  },
];

/**
 * Pure-Code SVG Line-Growth Documentary Opener (inspired by 《智能的形状》).
 * Strictly uses pure obsidian #05050a, Archival Gold #d4b06a, Machine Blue #6fb8f0,
 * restrained Vermilion #b13a2c, stroke-dashoffset line drawing, and zero-overlap spacing.
 */
export const DocumentaryIntro: React.FC<DocumentaryIntroProps> = ({ open, onClose, onJumpToAct }) => {
  const [chapIdx, setChapIdx] = useState(0);
  const [progress, setProgress] = useState(0); // 0..1 within current chapter
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!open) return;
    setChapIdx(0);
    setProgress(0);
    setPlaying(true);
  }, [open]);

  useEffect(() => {
    if (!open || !playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(80, now - last);
      last = now;
      const dur = CHAPTERS[chapIdx].durationMs;
      setProgress((prev) => {
        const next = prev + dt / dur;
        if (next >= 1) {
          if (chapIdx < CHAPTERS.length - 1) {
            setChapIdx((c) => c + 1);
            return 0;
          } else {
            setPlaying(false);
            return 1;
          }
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, playing, chapIdx]);

  if (!open) return null;

  const chap = CHAPTERS[chapIdx];
  const drawEase = Math.min(1, progress / 0.72);
  const pulseOn = progress > 0.62;
  const captionOpacity =
    progress < 0.12 ? progress / 0.12 : progress > 0.92 && chapIdx < CHAPTERS.length - 1 ? (1 - progress) / 0.08 : 1;

  return (
    <div
      id="documentary-intro-modal"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#05050a] px-6 py-6 text-[#e9e5dc]"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(212,176,106,0.06) 0%, rgba(5,5,10,0.98) 68%)',
      }}
    >
      {/* Documentary Top Chrome: Year Stamp (left) + Literature Citation (right) */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between border-b border-[#d4b06a]/15 pb-3">
        <div className="flex items-center gap-3">
          <span className="font-mono-num text-xs tracking-[0.28em] text-[#d4b06a]">
            {chap.year}
          </span>
          <span className="h-3 w-px bg-[#d4b06a]/30" />
          <span className="font-latin-serif text-[11px] tracking-[0.24em] text-[#8a7440]">
            {chap.latin}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="font-latin-serif hidden text-[11px] italic tracking-wider text-[#8a8275] md:inline">
            {chap.citation}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg border border-[#d4b06a]/35 bg-[#d4b06a]/10 px-3 py-1 text-xs text-[#f2dda6] transition hover:bg-[#d4b06a]/20"
          >
            <span>进入交互观测台</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Center Pure-Code SVG Kinetic Stage (Strict vertical column layout, zero overlaps!) */}
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-7 py-4">
        {/* Title Row */}
        <div className="flex flex-col items-center gap-2 text-center">
          <h2 className="font-doc-serif text-3xl font-bold tracking-[0.22em] text-[#f2dda6] md:text-4xl">
            {chap.titleZh}
          </h2>
          <div className="flex items-center gap-3">
            <span
              className="h-px bg-gradient-to-r from-transparent to-[#d4b06a]/70 transition-all duration-300"
              style={{ width: `${Math.round(36 + drawEase * 72)}px` }}
            />
            <span className="font-latin-serif text-[11px] tracking-[0.3em] text-[#8a7440]">
              {chap.latin}
            </span>
            <span
              className="h-px bg-gradient-to-l from-transparent to-[#d4b06a]/70 transition-all duration-300"
              style={{ width: `${Math.round(36 + drawEase * 72)}px` }}
            />
          </div>
        </div>

        {/* SVG Stroke-Dashoffset Progressive Kinetic Artwork */}
        <div className="relative flex h-[280px] w-full max-w-3xl items-center justify-center">
          <svg viewBox="0 0 760 280" className="h-full w-full overflow-visible">
            {/* Subtle horizontal timeline spine running left to right (metaphor from 《智能的形状》) */}
            <line
              x1="30"
              y1="140"
              x2="730"
              y2="140"
              stroke="rgba(212, 176, 106, 0.14)"
              strokeWidth="1"
              strokeDasharray="4 6"
            />

            {/* CHAPTER 1: RSA Trapdoor */}
            {chap.id === 'title' && (
              <g>
                {/* Left prime nodes p & q in Archival Gold */}
                <circle cx="150" cy="88" r="26" fill="none" stroke="#d4b06a" strokeWidth="1.5" strokeDasharray="170" strokeDashoffset={170 * (1 - drawEase)} />
                <text x="150" y="93" textAnchor="middle" fill="#f2dda6" fontSize="18" fontFamily="Georgia, serif" fontStyle="italic">p</text>
                <circle cx="150" cy="192" r="26" fill="none" stroke="#d4b06a" strokeWidth="1.5" strokeDasharray="170" strokeDashoffset={170 * (1 - drawEase)} />
                <text x="150" y="197" textAnchor="middle" fill="#f2dda6" fontSize="18" fontFamily="Georgia, serif" fontStyle="italic">q</text>

                {/* Easy forward multiplication arcs in Machine Blue */}
                <path
                  d="M 178 92 C 280 92, 300 132, 365 138"
                  fill="none"
                  stroke="#6fb8f0"
                  strokeWidth="1.8"
                  strokeDasharray="240"
                  strokeDashoffset={240 * (1 - drawEase)}
                />
                <path
                  d="M 178 188 C 280 188, 300 148, 365 142"
                  fill="none"
                  stroke="#6fb8f0"
                  strokeWidth="1.8"
                  strokeDasharray="240"
                  strokeDashoffset={240 * (1 - drawEase)}
                />

                {/* Central giant modulus N */}
                <rect x="370" y="106" width="110" height="68" rx="4" fill="none" stroke="#f2dda6" strokeWidth="1.8" strokeDasharray="360" strokeDashoffset={360 * (1 - drawEase)} />
                <text x="425" y="147" textAnchor="middle" fill="#f2dda6" fontSize="22" fontFamily="Georgia, serif" fontStyle="italic">N = p·q</text>

                {/* Hard reverse factorization barrier -> Vermilion fracture line */}
                <path
                  d="M 485 140 L 630 140"
                  fill="none"
                  stroke={pulseOn ? '#b13a2c' : '#8a7440'}
                  strokeWidth="1.6"
                  strokeDasharray="6 6"
                  opacity={drawEase}
                />
                <circle
                  cx="655"
                  cy="140"
                  r={pulseOn ? 32 : 24}
                  fill="none"
                  stroke={pulseOn ? '#b13a2c' : '#6fb8f0'}
                  strokeWidth="1.5"
                  opacity={drawEase}
                />
                <text x="655" y="145" textAnchor="middle" fill={pulseOn ? '#f2dda6' : '#a8dcff'} fontSize="14" fontFamily="monospace">
                  ? × ?
                </text>
              </g>
            )}

            {/* CHAPTER 2: Literal Greek Letter ρ Growing Path */}
            {chap.id === 'rho' && (
              <g>
                {/* Left noisy Z/nZ path (Blue) */}
                <polyline
                  points="70,210 110,75 155,195 195,62 240,215 280,95"
                  fill="none"
                  stroke="#6fb8f0"
                  strokeWidth="1.4"
                  opacity="0.7"
                  strokeDasharray="820"
                  strokeDashoffset={820 * (1 - drawEase)}
                />
                <text x="175" y="248" textAnchor="middle" fill="#6fb8f0" fontSize="11" fontFamily="monospace">
                  Z/NZ · 攻击者混沌盲区
                </text>

                {/* Arrow translating to CRT Z/pZ */}
                <line x1="315" y1="140" x2="385" y2="140" stroke="#8a7440" strokeWidth="1.2" strokeDasharray="4 4" />
                <text x="350" y="128" textAnchor="middle" fill="#d4b06a" fontSize="10" fontFamily="monospace">CRT 透视</text>

                {/* Literal ρ tail + loop in Archival Gold */}
                <path
                  d="M 435 235 L 495 155 A 68 68 0 1 1 560 198 A 68 68 0 0 1 495 155"
                  fill="none"
                  stroke="#d4b06a"
                  strokeWidth="2.2"
                  strokeDasharray="600"
                  strokeDashoffset={600 * (1 - drawEase)}
                />
                <text x="550" y="135" textAnchor="middle" fill="#f2dda6" fontSize="14" fontFamily="Georgia, serif">
                  mod p 闭环 (λ)
                </text>
                {pulseOn && (
                  <g>
                    <circle cx="598" cy="175" r="14" fill="none" stroke="#b13a2c" strokeWidth="2.2" />
                    <circle cx="598" cy="175" r="4.5" fill="#d64536" />
                    <text x="646" y="180" fill="#d65142" fontSize="12" fontFamily="monospace">
                      gcd = p
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* CHAPTER 3: Dual Elliptic Curve Singularity to Infinity O */}
            {chap.id === 'ecm' && (
              <g>
                {/* Left smooth curve E(Fp) */}
                <path
                  d="M 160 195 C 125 140, 125 110, 160 95 C 195 80, 235 125, 290 68"
                  fill="none"
                  stroke="#d4b06a"
                  strokeWidth="2"
                  strokeDasharray="340"
                  strokeDashoffset={340 * (1 - drawEase)}
                />
                <path
                  d="M 160 195 C 195 210, 235 165, 290 222"
                  fill="none"
                  stroke="#d4b06a"
                  strokeWidth="2"
                  strokeDasharray="240"
                  strokeDashoffset={240 * (1 - drawEase)}
                />
                {/* Vertical tangent shooting up into Infinity O! */}
                <line
                  x1="218"
                  y1="190"
                  x2="218"
                  y2="34"
                  stroke={pulseOn ? '#b13a2c' : '#6fb8f0'}
                  strokeWidth={pulseOn ? 2.4 : 1.5}
                  strokeDasharray="170"
                  strokeDashoffset={170 * (1 - drawEase)}
                />
                <circle cx="218" cy="28" r="14" fill="none" stroke={pulseOn ? '#b13a2c' : '#d4b06a'} strokeWidth="1.8" />
                <text x="218" y="32" textAnchor="middle" fill={pulseOn ? '#f2dda6' : '#d4b06a'} fontSize="12" fontFamily="serif">𝒪_p</text>
                <text x="218" y="252" textAnchor="middle" fill="#d4b06a" fontSize="11" fontFamily="monospace">E(Fp) · 群阶光滑 → 撞入无穷远</text>

                {/* Right non-smooth curve E(Fq) */}
                <path
                  d="M 480 195 C 445 140, 445 110, 480 95 C 515 80, 555 125, 610 68"
                  fill="none"
                  stroke="#6fb8f0"
                  strokeWidth="1.8"
                  strokeDasharray="340"
                  strokeDashoffset={340 * (1 - drawEase)}
                />
                <path
                  d="M 480 195 C 515 210, 555 165, 610 222"
                  fill="none"
                  stroke="#6fb8f0"
                  strokeWidth="1.8"
                  strokeDasharray="240"
                  strokeDashoffset={240 * (1 - drawEase)}
                />
                <circle cx="545" cy="112" r="5.5" fill="#a8dcff" opacity={drawEase} />
                <text x="545" y="252" textAnchor="middle" fill="#6fb8f0" fontSize="11" fontFamily="monospace">E(Fq) · 停留有限点 → 分离素因子</text>
              </g>
            )}

            {/* CHAPTER 4: Batch GCD Key Network Fracture */}
            {chap.id === 'attacks' && (
              <g>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
                  const x = 380 + Math.cos(ang) * 105;
                  const y = 140 + Math.sin(ang) * 95;
                  const bad = i === 0 || i === 3 || i === 5;
                  return (
                    <g key={i} opacity={Math.min(1, drawEase * 1.4)}>
                      <circle
                        cx={x}
                        cy={y}
                        r={bad && pulseOn ? 9 : 6}
                        fill="none"
                        stroke={bad && pulseOn ? '#b13a2c' : '#d4b06a'}
                        strokeWidth={bad && pulseOn ? 2.2 : 1.4}
                      />
                      <text x={x} y={y + (y < 140 ? -14 : 20)} textAnchor="middle" fill="#8a8275" fontSize="10" fontFamily="monospace">
                        N_{i + 1}
                      </text>
                    </g>
                  );
                })}
                {/* Shared prime fracture chords */}
                {pulseOn && (
                  <g>
                    <line x1="380" y1="45" x2="454" y2="207" stroke="#b13a2c" strokeWidth="2" />
                    <line x1="454" y1="207" x2="306" y2="207" stroke="#b13a2c" strokeWidth="2" />
                    <line x1="380" y1="45" x2="306" y2="207" stroke="#b13a2c" strokeWidth="2" />
                    <text x="380" y="144" textAnchor="middle" fill="#f2dda6" fontSize="12" fontFamily="monospace">
                      gcd(N₁, N₄, N₆) = p
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* CHAPTER 5: Shor QFT Constructive Phasor Interference */}
            {chap.id === 'shor' && (
              <g>
                <circle cx="240" cy="140" r="82" fill="none" stroke="rgba(212,176,106,0.35)" strokeWidth="1.2" />
                {[0, 1, 2, 3, 4, 5].map((j) => {
                  // Animate phasors rotating from scattered angles into unified constructive alignment!
                  const scattered = (j / 6) * Math.PI * 2;
                  const aligned = -Math.PI / 5;
                  const t = Math.min(1, progress / 0.72);
                  const ang = scattered * (1 - t) + aligned * t;
                  const x2 = 240 + Math.cos(ang) * 76;
                  const y2 = 140 + Math.sin(ang) * 76;
                  return (
                    <line
                      key={j}
                      x1="240"
                      y1="140"
                      x2={x2}
                      y2={y2}
                      stroke={pulseOn ? '#a8dcff' : '#d4b06a'}
                      strokeWidth={pulseOn ? 2.2 : 1.4}
                    />
                  );
                })}
                {/* Rising QFT peak bars on right */}
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => {
                  const isPeak = k === 2 || k === 6 || k === 10;
                  const h = isPeak ? 128 * drawEase : 10;
                  return (
                    <rect
                      key={k}
                      x={415 + k * 24}
                      y={205 - h}
                      width="12"
                      height={h}
                      fill="none"
                      stroke={isPeak ? '#6fb8f0' : 'rgba(212,176,106,0.28)'}
                      strokeWidth={isPeak ? 2 : 1}
                    />
                  );
                })}
                <text x="550" y="232" textAnchor="middle" fill="#a8dcff" fontSize="11" fontFamily="monospace">
                  QFT 相长干涉峰 → 锁定周期 r
                </text>
              </g>
            )}
          </svg>

          {/* Subtle rotated Vermilion Square Seal in lower right of artwork */}
          <div
            className="vermilion-seal font-doc-serif absolute right-2 bottom-2 flex h-10 w-10 items-center justify-center rounded-[4px] text-base font-bold transition-opacity duration-500"
            style={{ opacity: pulseOn ? 0.92 : 0.2 }}
          >
            {chap.seal}
          </div>
        </div>

        {/* Subtitle Block — strictly separated via flex gap, zero overlap */}
        <p
          className="font-doc-serif max-w-2xl text-center text-base leading-relaxed tracking-wider text-[#e9e5dc] transition-opacity duration-300 md:text-lg"
          style={{ opacity: captionOpacity }}
        >
          {chap.caption}
        </p>
      </div>

      {/* Bottom Documentary Controls & Chapter Scrubber */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t border-[#d4b06a]/15 pt-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setChapIdx((c) => Math.max(0, c - 1));
              setProgress(0);
            }}
            className="rounded-lg border border-[#d4b06a]/25 p-1.5 text-[#d4b06a] hover:bg-[#d4b06a]/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="flex items-center gap-1.5 rounded-lg border border-[#d4b06a]/40 bg-[#d4b06a]/15 px-3 py-1.5 text-xs font-semibold text-[#f2dda6]"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? '暂停序幕' : '继续播放'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setChapIdx((c) => Math.min(CHAPTERS.length - 1, c + 1));
              setProgress(0);
            }}
            className="rounded-lg border border-[#d4b06a]/25 p-1.5 text-[#d4b06a] hover:bg-[#d4b06a]/10"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* 5 Chapter Timeline Bars */}
        <div className="flex flex-1 items-center gap-2">
          {CHAPTERS.map((c, i) => {
            const fillPct = i < chapIdx ? 100 : i === chapIdx ? Math.round(progress * 100) : 0;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setChapIdx(i);
                  setProgress(0);
                  setPlaying(true);
                }}
                className="group flex flex-1 flex-col gap-1 text-left"
              >
                <span className="font-mono-num text-[10px] text-[#8a8275] group-hover:text-[#f2dda6]">
                  {c.year} · {c.titleZh}
                </span>
                <div className="h-1 w-full overflow-hidden rounded-full bg-[#d4b06a]/15">
                  <div
                    className="h-full bg-gradient-to-r from-[#d4b06a] to-[#6fb8f0]"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            if (onJumpToAct) onJumpToAct(0);
          }}
          className="rounded-lg bg-[#d4b06a] px-4 py-1.5 text-xs font-bold text-[#05050a] transition hover:bg-[#f2dda6]"
        >
          切入实时实验台 →
        </button>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';

interface DocumentaryIntroProps {
  open: boolean;
  onClose: () => void;
  onJumpToAct?: (actIndex: number) => void;
}

interface Chapter {
  id: string;
  stamp: string;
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
    stamp: '引言',
    titleZh: '分解的形状：乘法易，分解难',
    latin: 'PROLOGUS · DE FORMA FACTORIZATIONIS',
    citation: 'Rivest, Shamir & Adleman · RSA (1977) · Comm. ACM 1978',
    seal: '序',
    caption: '给定两个大素数 p 与 q，计算乘积 N 只需微秒；但从 N 逆向还原 p 与 q，至今仍是公钥密码学的核心难题。',
    durationMs: 6800,
  },
  {
    id: 'rho',
    stamp: '1975',
    titleZh: 'Pollard ρ：随机序列为何在模 p 提前成环',
    latin: 'METHODUS RHO · COLLISIO MODULO P',
    citation: 'J. M. Pollard · BIT Numerical Mathematics, 1975',
    seal: '环',
    caption: '在模 N 视角下序列看似杂乱；经中国剩余定理投影到模 p 后，迭代路径约 √p 步便收口成环，差值取最大公约数即可分离因子。',
    durationMs: 7200,
  },
  {
    id: 'ecm',
    stamp: '1987',
    titleZh: 'Lenstra ECM：椭圆曲线求逆失败为何暴露因子',
    latin: 'CURVAE ELLIPTICAE · FRACTURA AD INFINITUM',
    citation: 'H. W. Lenstra Jr. · Annals of Mathematics, 1987',
    seal: '裂',
    caption: '当某条随机椭圆曲线在模 p 下群阶光滑、点乘撞入无穷远点 𝒪 时，斜率分母在模 p 为零而在模 q 非零，直接泄露素因子。',
    durationMs: 7200,
  },
  {
    id: 'shor',
    stamp: '1994',
    titleZh: 'Shor 算法：量子傅里叶变换如何提取周期',
    latin: 'TRANSFORMATA FOURIER QUANTICA',
    citation: 'Peter W. Shor · IEEE FOCS, 1994',
    seal: '量',
    caption: 'Shor 将整数分解转化为求模幂周期 r；量子傅里叶变换让周期频率处的复相量同向叠加，将求解代价降至多项式级。',
    durationMs: 7200,
  },
  {
    id: 'attacks',
    stamp: '2012',
    titleZh: 'Batch GCD：两把公钥共享素数如何直接破解',
    latin: 'MINING YOUR PS AND QS · ARBOR PRODUCTI',
    citation: 'N. Heninger et al. · USENIX Security, 2012',
    seal: '破',
    caption: '即便密钥长度达标，设备随机数熵不足也会导致不同公钥抽中同一素数，乘积树与余数树可在近线性时间内批量定位并破解私钥。',
    durationMs: 7000,
  },
];

/**
 * Pure-Code SVG Documentary Opener.
 * Responsive across 1920x1080 projectors (fills central viewport cleanly) and
 * compact 1024x576 classroom windows (zero bottom clipping). Supports Esc/Space/Arrows.
 */
export const DocumentaryIntro: React.FC<DocumentaryIntroProps> = ({ open, onClose, onJumpToAct }) => {
  const [chapIdx, setChapIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!open) return;
    setChapIdx(0);
    setProgress(0);
    setPlaying(true);
  }, [open]);

  // Keyboard support: Esc to close, Space to toggle play/pause, Left/Right to step chapters
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setChapIdx((c) => Math.min(CHAPTERS.length - 1, c + 1));
        setProgress(0);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setChapIdx((c) => Math.max(0, c - 1));
        setProgress(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
  const drawEase = Math.min(1, progress / 0.7);
  const pulseOn = progress > 0.6;
  const captionOpacity =
    progress < 0.1 ? progress / 0.1 : progress > 0.92 && chapIdx < CHAPTERS.length - 1 ? (1 - progress) / 0.08 : 1;

  return (
    <div
      id="documentary-intro-modal"
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#05050a] px-5 py-3.5 text-[#e9e5dc] md:px-10 md:py-6"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(212,176,106,0.07) 0%, rgba(5,5,10,0.98) 70%)',
      }}
    >
      {/* Top Chrome: Year Stamp + Paper Citation + Esc Exit */}
      <div className="mx-auto flex w-full max-w-[1440px] shrink-0 items-center justify-between gap-3 border-b border-[#d4b06a]/20 pb-2.5">
        <div className="flex items-center gap-3">
          <span className="font-mono-num text-sm font-bold tracking-[0.22em] text-[#e3c37f]">
            {chap.stamp}
          </span>
          <span className="h-3.5 w-px bg-[#d4b06a]/35" />
          <span className="font-latin-serif hidden text-xs tracking-[0.2em] text-[#a58e57] sm:inline">
            {chap.latin}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="font-latin-serif hidden text-xs italic tracking-wide text-[#a39b8e] lg:inline">
            {chap.citation}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d4b06a]/40 bg-[#d4b06a]/12 px-3 py-1 text-xs font-medium text-[#f2dda6] transition hover:bg-[#d4b06a]/24"
          >
            <span>进入交互观测台 (Esc)</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Central Elastic Stage: Scales smoothly from 1024x576 up to 1920x1080 projector */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1380px] flex-1 flex-col items-center justify-center gap-3 py-2 md:gap-5">
        {/* Title Row */}
        <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
          <h2 className="font-doc-serif text-[clamp(22px,3vw,46px)] font-bold tracking-[0.12em] text-[#f4e2b3]">
            {chap.titleZh}
          </h2>
          <div className="flex items-center gap-3">
            <span
              className="h-px bg-gradient-to-r from-transparent to-[#d4b06a]/80 transition-all duration-300"
              style={{ width: `${Math.round(40 + drawEase * 88)}px` }}
            />
            <span className="font-latin-serif text-[clamp(10px,1vw,13px)] tracking-[0.25em] text-[#a58e57]">
              {chap.latin}
            </span>
            <span
              className="h-px bg-gradient-to-l from-transparent to-[#d4b06a]/80 transition-all duration-300"
              style={{ width: `${Math.round(40 + drawEase * 88)}px` }}
            />
          </div>
        </div>

        {/* High-Contrast Responsive SVG Stage (fills ~45-52% viewport height on 1080p, shrinks cleanly on 576p) */}
        <div className="relative flex min-h-0 w-full max-w-[1160px] flex-1 items-center justify-center">
          <svg
            viewBox="0 0 880 340"
            preserveAspectRatio="xMidYMid meet"
            className="h-full max-h-[52vh] w-full overflow-visible"
          >
            {/* Subtle horizontal axis spine */}
            <line
              x1="28"
              y1="168"
              x2="852"
              y2="168"
              stroke="rgba(212, 176, 106, 0.2)"
              strokeWidth="1.2"
              strokeDasharray="5 7"
            />

            {/* PROLOGUE: RSA Trapdoor */}
            {chap.id === 'title' && (
              <g>
                <circle cx="155" cy="96" r="34" fill="none" stroke="#e3c37f" strokeWidth="2.4" strokeDasharray="220" strokeDashoffset={220 * (1 - drawEase)} />
                <text x="155" y="103" textAnchor="middle" fill="#f4e2b3" fontSize="24" fontFamily="Georgia, serif" fontStyle="italic">p</text>
                <circle cx="155" cy="240" r="34" fill="none" stroke="#e3c37f" strokeWidth="2.4" strokeDasharray="220" strokeDashoffset={220 * (1 - drawEase)} />
                <text x="155" y="247" textAnchor="middle" fill="#f4e2b3" fontSize="24" fontFamily="Georgia, serif" fontStyle="italic">q</text>

                <path d="M 192 100 C 310 100, 340 158, 415 164" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="290" strokeDashoffset={290 * (1 - drawEase)} />
                <path d="M 192 236 C 310 236, 340 178, 415 172" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="290" strokeDashoffset={290 * (1 - drawEase)} />
                <text x="302" y="84" textAnchor="middle" fill="#7dc4f8" fontSize="15" fontFamily="monospace">正向相乘：微秒级</text>

                <rect x="422" y="124" width="144" height="88" rx="6" fill="rgba(212,176,106,0.05)" stroke="#f4e2b3" strokeWidth="2.6" strokeDasharray="480" strokeDashoffset={480 * (1 - drawEase)} />
                <text x="494" y="176" textAnchor="middle" fill="#f4e2b3" fontSize="28" fontFamily="Georgia, serif" fontStyle="italic">N = p · q</text>

                <path d="M 574 168 L 722 168" fill="none" stroke={pulseOn ? '#d64536' : '#a58e57'} strokeWidth="2.4" strokeDasharray="8 7" opacity={drawEase} />
                <text x="648" y="150" textAnchor="middle" fill={pulseOn ? '#e87a6e' : '#a58e57'} fontSize="15" fontFamily="monospace">逆向分解：高壁垒</text>
                <circle cx="764" cy="168" r={pulseOn ? 40 : 32} fill="none" stroke={pulseOn ? '#d64536' : '#7dc4f8'} strokeWidth="2.4" opacity={drawEase} />
                <text x="764" y="175" textAnchor="middle" fill={pulseOn ? '#f4e2b3' : '#a8dcff'} fontSize="19" fontFamily="monospace">? × ?</text>
              </g>
            )}

            {/* 1975: Pollard rho */}
            {chap.id === 'rho' && (
              <g>
                <polyline
                  points="68,255 118,86 172,232 222,74 276,260 326,112"
                  fill="none"
                  stroke="#7dc4f8"
                  strokeWidth="2.2"
                  opacity="0.85"
                  strokeDasharray="1020"
                  strokeDashoffset={1020 * (1 - drawEase)}
                />
                <text x="196" y="302" textAnchor="middle" fill="#7dc4f8" fontSize="16" fontFamily="monospace">
                  模 N 视角：看似无序跳跃
                </text>

                <line x1="368" y1="168" x2="452" y2="168" stroke="#e3c37f" strokeWidth="2" strokeDasharray="5 5" />
                <text x="410" y="152" textAnchor="middle" fill="#e3c37f" fontSize="15" fontFamily="monospace">CRT 投影</text>

                <path
                  d="M 505 278 L 578 186 A 84 84 0 1 1 658 238 A 84 84 0 0 1 578 186"
                  fill="none"
                  stroke="#e3c37f"
                  strokeWidth="3"
                  strokeDasharray="760"
                  strokeDashoffset={760 * (1 - drawEase)}
                />
                <text x="646" y="160" textAnchor="middle" fill="#f4e2b3" fontSize="18" fontFamily="Georgia, serif">
                  模 p 闭环 (λ ≈ √p)
                </text>
                {pulseOn && (
                  <g>
                    <circle cx="705" cy="212" r="18" fill="rgba(214,69,54,0.16)" stroke="#d64536" strokeWidth="2.8" />
                    <circle cx="705" cy="212" r="6" fill="#d64536" />
                    <text x="734" y="218" fill="#f08275" fontSize="17" fontWeight="bold" fontFamily="monospace">
                      gcd = p
                    </text>
                  </g>
                )}
                <text x="640" y="302" textAnchor="middle" fill="#e3c37f" fontSize="16" fontFamily="monospace">
                  模 p 视角：形成“ρ”形碰撞闭环
                </text>
              </g>
            )}

            {/* 1987: Lenstra ECM */}
            {chap.id === 'ecm' && (
              <g>
                <path d="M 162 238 C 118 168, 118 128, 162 110 C 206 92, 256 148, 326 78" fill="none" stroke="#e3c37f" strokeWidth="2.8" strokeDasharray="440" strokeDashoffset={440 * (1 - drawEase)} />
                <path d="M 162 238 C 206 256, 256 200, 326 270" fill="none" stroke="#e3c37f" strokeWidth="2.8" strokeDasharray="300" strokeDashoffset={300 * (1 - drawEase)} />
                <line x1="238" y1="230" x2="238" y2="48" stroke={pulseOn ? '#d64536' : '#7dc4f8'} strokeWidth={pulseOn ? 3.2 : 2.2} strokeDasharray="210" strokeDashoffset={210 * (1 - drawEase)} />
                <circle cx="238" cy="34" r="19" fill="rgba(214,69,54,0.12)" stroke={pulseOn ? '#d64536' : '#e3c37f'} strokeWidth="2.4" />
                <text x="238" y="40" textAnchor="middle" fill="#f4e2b3" fontSize="16" fontFamily="serif">𝒪_p</text>
                <text x="238" y="306" textAnchor="middle" fill="#e3c37f" fontSize="16" fontFamily="monospace">E(Fp)：群阶光滑 → 撞入无穷远</text>

                <path d="M 552 238 C 508 168, 508 128, 552 110 C 596 92, 646 148, 716 78" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="440" strokeDashoffset={440 * (1 - drawEase)} />
                <path d="M 552 238 C 596 256, 646 200, 716 270" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="300" strokeDashoffset={300 * (1 - drawEase)} />
                <circle cx="634" cy="134" r="7.5" fill="#a8dcff" opacity={drawEase} />
                <text x="634" y="306" textAnchor="middle" fill="#7dc4f8" fontSize="16" fontFamily="monospace">E(Fq)：停留有限点 → 分离因子</text>
              </g>
            )}

            {/* 1994: Shor QFT */}
            {chap.id === 'shor' && (
              <g>
                <circle cx="255" cy="164" r="102" fill="none" stroke="rgba(212,176,106,0.42)" strokeWidth="1.8" />
                {[0, 1, 2, 3, 4, 5].map((j) => {
                  const scattered = (j / 6) * Math.PI * 2;
                  const aligned = -Math.PI / 6;
                  const t = Math.min(1, progress / 0.7);
                  const ang = scattered * (1 - t) + aligned * t;
                  const x2 = 255 + Math.cos(ang) * 94;
                  const y2 = 164 + Math.sin(ang) * 94;
                  return (
                    <line key={j} x1="255" y1="164" x2={x2} y2={y2} stroke={pulseOn ? '#a8dcff' : '#e3c37f'} strokeWidth={pulseOn ? 3.2 : 2.2} />
                  );
                })}
                <text x="255" y="302" textAnchor="middle" fill="#e3c37f" fontSize="16" fontFamily="monospace">
                  复相量同向相长叠加
                </text>

                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => {
                  const isPeak = k === 2 || k === 6 || k === 10;
                  const h = isPeak ? 164 * drawEase : 14;
                  return (
                    <rect
                      key={k}
                      x={468 + k * 29}
                      y={246 - h}
                      width="15"
                      height={h}
                      fill={isPeak ? 'rgba(125,196,248,0.22)' : 'none'}
                      stroke={isPeak ? '#7dc4f8' : 'rgba(212,176,106,0.35)'}
                      strokeWidth={isPeak ? 2.4 : 1.4}
                    />
                  );
                })}
                <text x="642" y="302" textAnchor="middle" fill="#7dc4f8" fontSize="16" fontFamily="monospace">
                  QFT 测量峰 → 提取周期 r
                </text>
              </g>
            )}

            {/* 2012: Batch GCD */}
            {chap.id === 'attacks' && (
              <g>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
                  const x = 440 + Math.cos(ang) * 130;
                  const y = 166 + Math.sin(ang) * 110;
                  const bad = i === 0 || i === 3 || i === 5;
                  return (
                    <g key={i} opacity={Math.min(1, drawEase * 1.4)}>
                      <circle
                        cx={x}
                        cy={y}
                        r={bad && pulseOn ? 12 : 8.5}
                        fill={bad && pulseOn ? 'rgba(214,69,54,0.22)' : 'rgba(212,176,106,0.08)'}
                        stroke={bad && pulseOn ? '#d64536' : '#e3c37f'}
                        strokeWidth={bad && pulseOn ? 2.8 : 2}
                      />
                      <text x={x} y={y + (y < 166 ? -18 : 26)} textAnchor="middle" fill="#c7bfb0" fontSize="14" fontFamily="monospace">
                        N_{i + 1}
                      </text>
                    </g>
                  );
                })}
                {pulseOn && (
                  <g>
                    <line x1="440" y1="56" x2="532" y2="244" stroke="#d64536" strokeWidth="2.8" />
                    <line x1="532" y1="244" x2="348" y2="244" stroke="#d64536" strokeWidth="2.8" />
                    <line x1="440" y1="56" x2="348" y2="244" stroke="#d64536" strokeWidth="2.8" />
                    <rect x="352" y="150" width="176" height="32" rx="4" fill="rgba(5,5,10,0.92)" stroke="#d64536" strokeWidth="1.4" />
                    <text x="440" y="171" textAnchor="middle" fill="#f4e2b3" fontSize="15" fontWeight="bold" fontFamily="monospace">
                      gcd(N₁, N₄, N₆) = p
                    </text>
                  </g>
                )}
              </g>
            )}
          </svg>

          {/* Subtle Vermilion Chapter Seal */}
          <div
            className="vermilion-seal font-doc-serif absolute right-2 bottom-2 flex h-10 w-10 items-center justify-center rounded-[4px] text-base font-bold transition-opacity duration-500"
            style={{ opacity: pulseOn ? 0.92 : 0.25 }}
          >
            {chap.seal}
          </div>
        </div>

        {/* Calm Academic Subtitle (text-balance prevents orphan single character) */}
        <p
          className="font-doc-serif max-w-4xl shrink-0 px-4 text-center text-[clamp(15px,1.5vw,23px)] leading-relaxed tracking-wide text-[#efeae0] transition-opacity duration-300 [text-wrap:balance]"
          style={{ opacity: captionOpacity }}
        >
          {chap.caption}
        </p>
      </div>

      {/* Bottom Controls & Chapter Progress (always visible even at 1024x576!) */}
      <div className="mx-auto flex w-full max-w-[1440px] shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#d4b06a]/20 pt-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setChapIdx((c) => Math.max(0, c - 1));
              setProgress(0);
            }}
            className="cursor-pointer rounded-lg border border-[#d4b06a]/30 p-1.5 text-[#e3c37f] hover:bg-[#d4b06a]/12"
            title="上一幕 (←)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d4b06a]/45 bg-[#d4b06a]/15 px-3 py-1.5 text-xs font-semibold text-[#f4e2b3]"
            title="播放/暂停 (Space)"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? '暂停' : '播放'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setChapIdx((c) => Math.min(CHAPTERS.length - 1, c + 1));
              setProgress(0);
            }}
            className="cursor-pointer rounded-lg border border-[#d4b06a]/30 p-1.5 text-[#e3c37f] hover:bg-[#d4b06a]/12"
            title="下一幕 (→)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Clean Timeline Bars (non-crowded labels) */}
        <div className="flex min-w-[260px] flex-1 items-center gap-2.5">
          {CHAPTERS.map((c, i) => {
            const fillPct = i < chapIdx ? 100 : i === chapIdx ? Math.round(progress * 100) : 0;
            const active = i === chapIdx;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setChapIdx(i);
                  setProgress(0);
                  setPlaying(true);
                }}
                className="group flex flex-1 cursor-pointer flex-col gap-1 text-left"
              >
                <span
                  className={`font-mono-num truncate text-[11px] transition ${
                    active ? 'font-bold text-[#f4e2b3]' : 'text-[#9d9486] group-hover:text-[#e3c37f]'
                  }`}
                >
                  {c.stamp}
                  <span className="hidden md:inline"> · {c.titleZh.split('：')[0]}</span>
                </span>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#d4b06a]/18">
                  <div
                    className="h-full bg-gradient-to-r from-[#e3c37f] to-[#7dc4f8]"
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
          className="cursor-pointer rounded-lg bg-[#e3c37f] px-4 py-1.5 text-xs font-bold text-[#05050a] transition hover:bg-[#f4e2b3]"
        >
          进入实验台 →
        </button>
      </div>
    </div>
  );
};

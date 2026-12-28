import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';

interface DocumentaryIntroProps {
  open: boolean;
  onClose: () => void;
  onJumpToAct?: (actIndex: number) => void;
}

interface Chapter {
  id: string;
  stamp: string;
  shortLabel: string;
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
    shortLabel: '引言',
    titleZh: '分解的形状：乘法易，分解难',
    latin: 'PROLOGUS · DE FORMA FACTORIZATIONIS',
    citation: 'Rivest, Shamir & Adleman · RSA (1977) · Comm. ACM 1978',
    seal: '序',
    caption: '已知两个大素数 p 与 q 时，计算乘积 N = p·q 的代价为多项式级；而由 N 逆向分解出 p 与 q，至今仍是公钥密码学的核心难题。',
    durationMs: 6800,
  },
  {
    id: 'rho',
    stamp: '1975',
    shortLabel: '1975',
    titleZh: 'Pollard ρ：迭代序列在模 p 下提前成环',
    latin: 'METHODUS RHO · COLLISIO MODULO P',
    citation: 'J. M. Pollard · BIT Numerical Mathematics, 1975',
    seal: '环',
    caption: '在模 N 视角下序列呈现近似随机跳跃；经中国剩余定理投影至模 p 后，序列通常在约 √p 步内进入循环，对差值求最大公约数可分离因子。',
    durationMs: 7200,
  },
  {
    id: 'ecm',
    stamp: '1987',
    shortLabel: '1987',
    titleZh: 'Lenstra ECM：椭圆曲线求逆失败暴露公因子',
    latin: 'CURVAE ELLIPTICAE · FRACTURA AD INFINITUM',
    citation: 'H. W. Lenstra Jr. · Annals of Mathematics, 1987',
    seal: '裂',
    caption: '当所选椭圆曲线在模 p 下的群阶光滑、点乘先到达无穷远点 𝒪 时，斜率分母在模 p 为零而在模 q 非零，求逆失败即可给出素因子。',
    durationMs: 7200,
  },
  {
    id: 'shor',
    stamp: '1994',
    shortLabel: '1994',
    titleZh: 'Shor 算法：量子傅里叶变换提取模幂周期',
    latin: 'TRANSFORMATA FOURIER QUANTICA',
    citation: 'Peter W. Shor · IEEE FOCS, 1994',
    seal: '量',
    caption: 'Shor 将整数分解归约为求 f(x) = aˣ mod N 的周期 r；量子傅里叶变换使周期频率处的复相量同向叠加，理论复杂度为多项式级。',
    durationMs: 7200,
  },
  {
    id: 'attacks',
    stamp: '2012',
    shortLabel: '2012',
    titleZh: 'Batch GCD：公钥共享素数导致批量泄露',
    latin: 'MINING YOUR PS AND QS · ARBOR PRODUCTI',
    citation: 'N. Heninger et al. · USENIX Security, 2012',
    seal: '破',
    caption: '若不同设备因随机数熵不足而生成共享同一素因子的 RSA 公钥，利用乘积树与余数树可在近线性时间内定位并还原对应私钥。',
    durationMs: 7000,
  },
];

/**
 * Pure-Code SVG Documentary Opener.
 * - Real playback progress (0..1) is strictly decoupled from static paused preview:
 *   switching to another chapter while paused resets real playback progress to 0% while
 *   keeping the chapter diagram and caption fully visible; no-op at boundaries or same chapter.
 * - Preserves keyboard focus inside the modal when Prev/Next buttons disable at boundaries.
 * - Responsive across 1920x1080 desktop, 853x480 compact, and 360x800/390x844/430x932 mobile.
 */
export const DocumentaryIntro: React.FC<DocumentaryIntroProps> = ({ open, onClose, onJumpToAct }) => {
  const [chapIdx, setChapIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [useCompactLabels, setUseCompactLabels] = useState(false);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const playBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const chapterBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const measureRowRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const isFinished = chapIdx === CHAPTERS.length - 1 && progress >= 1 && !playing;

  const handleClose = useCallback(() => {
    onClose();
    const prev = prevFocusRef.current;
    if (prev && typeof prev.focus === 'function') {
      requestAnimationFrame(() => prev.focus());
    }
  }, [onClose]);

  const goToChapter = useCallback(
    (targetIdx: number) => {
      const bounded = Math.max(0, Math.min(CHAPTERS.length - 1, targetIdx));
      // Boundary or same-chapter action: preserve current chapter, progress, and playback state untouched.
      if (bounded === chapIdx) return;

      // If Prev/Next button currently has focus and is about to become disabled at boundary,
      // transfer focus onto the newly selected chapter button inside the modal.
      const activeEl = document.activeElement;
      const willDisableNext = bounded === CHAPTERS.length - 1 && activeEl === nextBtnRef.current;
      const willDisablePrev = bounded === 0 && activeEl === prevBtnRef.current;

      setChapIdx(bounded);
      setProgress(0);

      if (willDisableNext || willDisablePrev) {
        requestAnimationFrame(() => {
          chapterBtnRefs.current[bounded]?.focus();
        });
      }
    },
    [chapIdx]
  );

  const handleTogglePlay = useCallback(() => {
    if (isFinished) {
      setChapIdx(0);
      setProgress(0);
      setPlaying(true);
      return;
    }
    setPlaying((p) => !p);
  }, [isFinished]);

  // Reset state, save previous focus, and move focus inside modal on open
  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    setChapIdx(0);
    setProgress(0);
    setPlaying(true);
    const id = requestAnimationFrame(() => {
      playBtnRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  // Measure actual rendered long-label width vs timeline slot width so labels switch cleanly
  // between full names and short labels without ever showing ellipsis in any font/mode.
  useEffect(() => {
    if (!open) return;
    const timelineEl = timelineRef.current;
    const measureEl = measureRowRef.current;
    if (!timelineEl || !measureEl) return;

    const recheckFit = () => {
      const spans = Array.from(measureEl.children) as HTMLElement[];
      if (!spans.length) return;
      const maxLongW = Math.max(...spans.map((el) => el.getBoundingClientRect().width));
      const style = window.getComputedStyle(timelineEl);
      const gap = parseFloat(style.columnGap || style.gap) || 8;
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const usableW = timelineEl.clientWidth - padX - gap * (CHAPTERS.length - 1);
      const slotW = usableW / CHAPTERS.length - 4;
      setUseCompactLabels(slotW < maxLongW + 2);
    };

    recheckFit();
    const rafId = requestAnimationFrame(recheckFit);
    const ro = new ResizeObserver(recheckFit);
    ro.observe(timelineEl);
    const mo = new MutationObserver(recheckFit);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-projector', 'style', 'class'] });
    window.addEventListener('resize', recheckFit);
    document.fonts?.ready?.then(recheckFit).catch(() => {});

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', recheckFit);
    };
  }, [open]);

  // Guard against auto-play or state update disabling the currently focused Prev/Next button
  useEffect(() => {
    if (!open) return;
    const container = modalRef.current;
    if (!container) return;
    const activeEl = document.activeElement as HTMLButtonElement | null;
    const lostToBody = !activeEl || activeEl === document.body || !container.contains(activeEl);
    const onDisabledBtn = Boolean(activeEl && activeEl.disabled);
    if (lostToBody || onDisabledBtn) {
      chapterBtnRefs.current[chapIdx]?.focus();
    }
  }, [open, chapIdx]);

  // Keyboard handling & strict modal Tab/Shift+Tab focus trap
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const container = modalRef.current;
      if (!container) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
        return;
      }

      if (e.key === 'Tab') {
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !container.contains(active)) {
          e.preventDefault();
          first.focus();
          return;
        }
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        goToChapter(chapIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        goToChapter(chapIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, chapIdx, goToChapter, handleTogglePlay, handleClose]);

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
          }
          setPlaying(false);
          return 1;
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
  // Decoupled visual state: when paused, show full static diagram & caption while real progress stays accurate.
  const drawEase = !playing ? 1 : Math.min(1, progress / 0.7);
  const pulseOn = !playing || progress > 0.6;
  const captionOpacity = !playing
    ? 1
    : progress < 0.1
    ? progress / 0.1
    : progress > 0.92 && chapIdx < CHAPTERS.length - 1
    ? (1 - progress) / 0.08
    : 1;

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4e2b3]';

  return (
    <div
      ref={modalRef}
      id="documentary-intro-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-chapter-title"
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#05050a] px-4 py-3 text-[#e9e5dc] md:px-10 md:py-6"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(212,176,106,0.07) 0%, rgba(5,5,10,0.98) 70%)',
      }}
    >
      {/* Top Chrome: Year Stamp + Chapter Counter + Citation + Close */}
      <div className="mx-auto flex w-full max-w-[1440px] shrink-0 items-center justify-between gap-2 border-b border-[#d4b06a]/20 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="font-mono-num shrink-0 text-sm font-bold tracking-[0.2em] text-[#e3c37f]">
            {chap.stamp}
          </span>
          <span className="h-3.5 w-px shrink-0 bg-[#d4b06a]/35" />
          <span className="font-mono-num hidden shrink-0 text-xs tracking-wider text-[#a58e57] sm:inline">
            第 {chapIdx + 1} / {CHAPTERS.length} 幕
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="font-latin-serif hidden text-xs italic tracking-wide text-[#a39b8e] lg:inline">
            {chap.citation}
          </span>
          <button
            type="button"
            onClick={handleClose}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d4b06a]/40 bg-[#d4b06a]/12 px-3 py-1 text-xs font-medium text-[#f2dda6] transition hover:bg-[#d4b06a]/24 ${focusRing}`}
          >
            <span>返回主界面 (Esc)</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Central Responsive Stage */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1380px] flex-1 flex-col items-center justify-center gap-2.5 py-2 md:gap-4">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <h2
            id="intro-chapter-title"
            className="font-doc-serif text-[clamp(18px,2.8vw,44px)] font-bold tracking-[0.08em] text-[#f4e2b3]"
          >
            {chap.titleZh}
          </h2>
          <div className="flex items-center gap-3">
            <span
              className="h-px bg-gradient-to-r from-transparent to-[#d4b06a]/80 transition-all duration-300"
              style={{ width: `${Math.round(32 + drawEase * 76)}px` }}
            />
            <span className="font-latin-serif text-[clamp(9px,0.95vw,13px)] tracking-[0.2em] text-[#a58e57]">
              {chap.latin}
            </span>
            <span
              className="h-px bg-gradient-to-l from-transparent to-[#d4b06a]/80 transition-all duration-300"
              style={{ width: `${Math.round(32 + drawEase * 76)}px` }}
            />
          </div>
        </div>

        {/* Responsive SVG Stage */}
        <div className="relative flex min-h-0 w-full max-w-[1160px] flex-1 items-center justify-center">
          <svg
            viewBox="0 0 880 340"
            preserveAspectRatio="xMidYMid meet"
            className="h-full max-h-[48vh] w-full overflow-visible"
          >
            <line
              x1="28"
              y1="168"
              x2="852"
              y2="168"
              stroke="rgba(212, 176, 106, 0.2)"
              strokeWidth="1.2"
              strokeDasharray="5 7"
            />

            {chap.id === 'title' && (
              <g>
                <circle cx="155" cy="96" r="34" fill="none" stroke="#e3c37f" strokeWidth="2.4" strokeDasharray="220" strokeDashoffset={220 * (1 - drawEase)} />
                <text x="155" y="103" textAnchor="middle" fill="#f4e2b3" fontSize="24" fontFamily="Georgia, serif" fontStyle="italic">p</text>
                <circle cx="155" cy="240" r="34" fill="none" stroke="#e3c37f" strokeWidth="2.4" strokeDasharray="220" strokeDashoffset={220 * (1 - drawEase)} />
                <text x="155" y="247" textAnchor="middle" fill="#f4e2b3" fontSize="24" fontFamily="Georgia, serif" fontStyle="italic">q</text>

                <path d="M 192 100 C 310 100, 340 158, 415 164" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="290" strokeDashoffset={290 * (1 - drawEase)} />
                <path d="M 192 236 C 310 236, 340 178, 415 172" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="290" strokeDashoffset={290 * (1 - drawEase)} />
                <text x="302" y="84" textAnchor="middle" fill="#7dc4f8" fontSize="15" fontFamily="monospace">正向相乘：多项式时间</text>

                <rect x="422" y="124" width="144" height="88" rx="6" fill="rgba(212,176,106,0.05)" stroke="#f4e2b3" strokeWidth="2.6" strokeDasharray="480" strokeDashoffset={480 * (1 - drawEase)} />
                <text x="494" y="176" textAnchor="middle" fill="#f4e2b3" fontSize="28" fontFamily="Georgia, serif" fontStyle="italic">N = p · q</text>

                <path d="M 574 168 L 722 168" fill="none" stroke={pulseOn ? '#d64536' : '#a58e57'} strokeWidth="2.4" strokeDasharray="8 7" opacity={drawEase} />
                <text x="648" y="150" textAnchor="middle" fill={pulseOn ? '#e87a6e' : '#a58e57'} fontSize="15" fontFamily="monospace">逆向分解：亚指数复杂度</text>
                <circle cx="764" cy="168" r={pulseOn ? 40 : 32} fill="none" stroke={pulseOn ? '#d64536' : '#7dc4f8'} strokeWidth="2.4" opacity={drawEase} />
                <text x="764" y="175" textAnchor="middle" fill={pulseOn ? '#f4e2b3' : '#a8dcff'} fontSize="19" fontFamily="monospace">? × ?</text>
              </g>
            )}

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
                  模 N 视角：近似无序跳跃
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
                  模 p 视角：形成“ρ”形闭环
                </text>
              </g>
            )}

            {chap.id === 'ecm' && (
              <g>
                <path d="M 162 238 C 118 168, 118 128, 162 110 C 206 92, 256 148, 326 78" fill="none" stroke="#e3c37f" strokeWidth="2.8" strokeDasharray="440" strokeDashoffset={440 * (1 - drawEase)} />
                <path d="M 162 238 C 206 256, 256 200, 326 270" fill="none" stroke="#e3c37f" strokeWidth="2.8" strokeDasharray="300" strokeDashoffset={300 * (1 - drawEase)} />
                <line x1="238" y1="230" x2="238" y2="48" stroke={pulseOn ? '#d64536' : '#7dc4f8'} strokeWidth={pulseOn ? 3.2 : 2.2} strokeDasharray="210" strokeDashoffset={210 * (1 - drawEase)} />
                <circle cx="238" cy="34" r="19" fill="rgba(214,69,54,0.12)" stroke={pulseOn ? '#d64536' : '#e3c37f'} strokeWidth="2.4" />
                <text x="238" y="39" textAnchor="middle" fill="#f4e2b3" fontSize="16" fontFamily="serif">
                  𝒪<tspan dy="4" fontSize="11">p</tspan>
                </text>
                <text x="238" y="306" textAnchor="middle" fill="#e3c37f" fontSize="16" fontFamily="monospace">
                  E(𝔽<tspan dy="3" fontSize="11">p</tspan><tspan dy="-3">)：群阶光滑 → 到达无穷远</tspan>
                </text>

                <path d="M 552 238 C 508 168, 508 128, 552 110 C 596 92, 646 148, 716 78" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="440" strokeDashoffset={440 * (1 - drawEase)} />
                <path d="M 552 238 C 596 256, 646 200, 716 270" fill="none" stroke="#7dc4f8" strokeWidth="2.6" strokeDasharray="300" strokeDashoffset={300 * (1 - drawEase)} />
                <circle cx="634" cy="134" r="7.5" fill="#a8dcff" opacity={drawEase} />
                <text x="634" y="306" textAnchor="middle" fill="#7dc4f8" fontSize="16" fontFamily="monospace">
                  E(𝔽<tspan dy="3" fontSize="11">q</tspan><tspan dy="-3">)：停留有限点 → 分离因子</tspan>
                </text>
              </g>
            )}

            {chap.id === 'shor' && (
              <g>
                <circle cx="255" cy="164" r="102" fill="none" stroke="rgba(212,176,106,0.42)" strokeWidth="1.8" />
                {[0, 1, 2, 3, 4, 5].map((j) => {
                  const scattered = (j / 6) * Math.PI * 2;
                  const aligned = -Math.PI / 6;
                  const t = drawEase;
                  const ang = scattered * (1 - t) + aligned * t;
                  const x2 = 255 + Math.cos(ang) * 94;
                  const y2 = 164 + Math.sin(ang) * 94;
                  return (
                    <line key={j} x1="255" y1="164" x2={x2} y2={y2} stroke={pulseOn ? '#a8dcff' : '#e3c37f'} strokeWidth={pulseOn ? 3.2 : 2.2} />
                  );
                })}
                <text x="255" y="302" textAnchor="middle" fill="#e3c37f" fontSize="16" fontFamily="monospace">
                  复相量同向叠加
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
                        N<tspan dy="3" fontSize="10">{i + 1}</tspan>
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

          <div
            className="vermilion-seal font-doc-serif absolute right-2 bottom-2 flex h-9 w-9 items-center justify-center rounded-[4px] text-sm font-bold transition-opacity duration-300"
            style={{ opacity: pulseOn ? 0.92 : 0.25 }}
          >
            {chap.seal}
          </div>
        </div>

        {/* Subtitle Block */}
        <p
          id="intro-chapter-caption"
          className="font-doc-serif max-w-4xl shrink-0 px-3 text-center text-[clamp(14px,1.45vw,22px)] leading-relaxed tracking-wide text-[#efeae0] transition-opacity duration-200 [text-wrap:balance]"
          style={{ opacity: captionOpacity }}
        >
          {chap.caption}
        </p>
      </div>

      {/* Bottom Controls: clean full-label or compact short-label strip with stable play-button width */}
      <div className="mx-auto flex w-full max-w-[1440px] shrink-0 flex-col gap-1.5 border-t border-[#d4b06a]/20 pt-2">
        {/* Compact-mode active chapter full title indicator (mobile & intermediate projector widths) */}
        {useCompactLabels && (
          <div className="flex items-center justify-between text-[11px] text-[#e3c37f]">
            <span className="font-mono-num">
              当前：第 {chapIdx + 1} / {CHAPTERS.length} 幕 · {chap.stamp} · {chap.titleZh.split('：')[0]}
            </span>
            <span className="font-mono-num text-[#9d9486]">{Math.round(progress * 100)}%</span>
          </div>
        )}

        <div className="grid w-full grid-cols-[1fr_auto] items-center gap-x-2 gap-y-2 sm:flex sm:items-center sm:justify-between">
          {/* Left: Playback Controls (play button reserves width for longest label "重新播放") */}
          <div className="order-3 flex shrink-0 items-center gap-1.5 sm:order-none">
            <button
              ref={prevBtnRef}
              id="intro-prev-btn"
              type="button"
              onClick={() => goToChapter(chapIdx - 1)}
              disabled={chapIdx === 0}
              className={`cursor-pointer rounded-lg border border-[#d4b06a]/30 p-1.5 text-[#e3c37f] transition hover:bg-[#d4b06a]/12 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
              title="上一幕 (←)"
              aria-label="上一幕"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              ref={playBtnRef}
              id="intro-play-btn"
              type="button"
              onClick={handleTogglePlay}
              className={`flex min-w-[5.7rem] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d4b06a]/45 bg-[#d4b06a]/15 px-2.5 py-1.5 text-xs font-semibold text-[#f4e2b3] transition hover:bg-[#d4b06a]/25 ${focusRing}`}
              title="播放/暂停 (Space)"
            >
              {playing ? (
                <Pause className="h-3.5 w-3.5 shrink-0" />
              ) : isFinished ? (
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Play className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{playing ? '暂停' : isFinished ? '重新播放' : '播放'}</span>
            </button>
            <button
              ref={nextBtnRef}
              id="intro-next-btn"
              type="button"
              onClick={() => goToChapter(chapIdx + 1)}
              disabled={chapIdx === CHAPTERS.length - 1}
              className={`cursor-pointer rounded-lg border border-[#d4b06a]/30 p-1.5 text-[#e3c37f] transition hover:bg-[#d4b06a]/12 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
              title="下一幕 (→)"
              aria-label="下一幕"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Center: 5 Chapter Timeline Bars (switches uniformly to short labels when full names would truncate) */}
          <div
            ref={timelineRef}
            id="intro-timeline-strip"
            className="relative col-span-2 order-2 flex min-w-0 flex-1 items-center gap-1.5 sm:order-none sm:gap-2 sm:px-1"
          >
            {/* Invisible exact-font measurement probe for the 5 full labels */}
            <div
              ref={measureRowRef}
              aria-hidden="true"
              className="pointer-events-none invisible fixed -top-[9999px] left-0 flex gap-2 whitespace-nowrap"
            >
              {CHAPTERS.map((c) => (
                <span key={c.id} className="font-mono-num text-[11px] font-bold">
                  {c.stamp} · {c.titleZh.split('：')[0]}
                </span>
              ))}
            </div>

            {CHAPTERS.map((c, i) => {
              const fillPct = i < chapIdx ? 100 : i === chapIdx ? Math.round(progress * 100) : 0;
              const active = i === chapIdx;
              const fullName = `${c.stamp} · ${c.titleZh.split('：')[0]}`;
              return (
                <button
                  key={c.id}
                  ref={(el) => {
                    chapterBtnRefs.current[i] = el;
                  }}
                  type="button"
                  aria-label={fullName}
                  title={fullName}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => goToChapter(i)}
                  className={`group flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded px-0.5 py-0.5 transition ${
                    useCompactLabels ? 'text-center' : 'text-left'
                  } ${focusRing}`}
                >
                  <span
                    className={`font-mono-num block w-full whitespace-nowrap text-[11px] transition ${
                      active ? 'font-bold text-[#f4e2b3]' : 'text-[#9d9486] group-hover:text-[#e3c37f]'
                    }`}
                  >
                    {useCompactLabels ? c.shortLabel : fullName}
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

          {/* Right: Enter Observatory */}
          <button
            type="button"
            onClick={() => {
              handleClose();
              if (onJumpToAct) onJumpToAct(0);
            }}
            className={`order-4 shrink-0 cursor-pointer justify-self-end whitespace-nowrap rounded-lg bg-[#e3c37f] px-3.5 py-1.5 text-xs font-bold text-[#05050a] transition hover:bg-[#f4e2b3] sm:order-none ${focusRing}`}
          >
            进入实验台
          </button>
        </div>
      </div>
    </div>
  );
};

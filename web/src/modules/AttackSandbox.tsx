import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Network,
  ShieldAlert,
  TrendingDown,
  Unlock,
  Zap,
} from 'lucide-react';
import type { BatchGcdResponse, WeakExploitResponse, WienerResponse } from '../lib/types';
import { runBatchGcd, runWeakExploit, runWiener, truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { SceneChrome } from '../components/SceneChrome';
import { useTheme } from '../lib/theme';

interface AttackSandboxProps {
  externalMode?: { nonce: number; submode: 'batch_gcd' | 'wiener' | 'weak' } | null;
}

export const AttackSandbox: React.FC<AttackSandboxProps> = ({ externalMode }) => {
  const { palette } = useTheme();
  const [submode, setSubmode] = useState<'batch_gcd' | 'wiener' | 'weak'>('batch_gcd');
  const [plaintext, setPlaintext] = useState('课程汇报定于周五下午三点举行。');
  const [seed, setSeed] = useState(42);
  const [fleetSize, setFleetSize] = useState(16);
  const [bits, setBits] = useState(64);
  const [weakness, setWeakness] = useState<'close' | 'smooth'>('close');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [batchRes, setBatchRes] = useState<BatchGcdResponse | null>(null);
  const [wienerRes, setWienerRes] = useState<WienerResponse | null>(null);
  const [weakRes, setWeakRes] = useState<WeakExploitResponse | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [treePhase, setTreePhase] = useState<'network' | 'tree'>('network');

  const networkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wienerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const reqIdRef = useRef(0);

  const executeActive = async (
    mode = submode,
    customSeed = seed,
    overrideWeakness?: 'close' | 'smooth'
  ) => {
    const reqId = ++reqIdRef.current;
    const safeFleet = Math.max(8, Math.min(20, Number.isFinite(fleetSize) && fleetSize >= 8 ? Math.round(fleetSize) : 16));
    const safeBits = Math.max(48, Math.min(128, Number.isFinite(bits) && bits >= 48 ? Math.round(bits) : 64));
    const effWeakness = overrideWeakness ?? weakness;
    setLoading(true);
    setError(null);
    try {
      if (mode === 'batch_gcd') {
        const res = await runBatchGcd({ fleet_size: safeFleet, bits: safeBits, seed: customSeed, plaintext });
        if (reqId !== reqIdRef.current) return;
        setBatchRes(res);
        setSelectedNodeId(res.intercept_demo?.target_id ?? null);
      } else if (mode === 'wiener') {
        const res = await runWiener({ bits: Math.max(64, safeBits), seed: customSeed, plaintext });
        if (reqId !== reqIdRef.current) return;
        setWienerRes(res);
      } else {
        const res = await runWeakExploit({ weakness: effWeakness, bits: Math.max(64, safeBits), seed: customSeed, plaintext });
        if (reqId !== reqIdRef.current) return;
        setWeakRes(res);
      }
    } catch (err: any) {
      if (reqId !== reqIdRef.current) return;
      setError(err?.message || '攻击演练执行失败');
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (externalMode) return;
    executeActive('batch_gcd', 42);
  }, []);

  useEffect(() => {
    if (!externalMode) return;
    setSubmode(externalMode.submode);
    executeActive(externalMode.submode, seed);
  }, [externalMode]);

  // Draw Batch GCD Collision Network Graph or Product/Remainder Tree
  useEffect(() => {
    const canvas = networkCanvasRef.current;
    if (!canvas || !batchRes || submode !== 'batch_gcd') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width);
    const H = Math.max(320, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (treePhase === 'network') {
      const cx = W * 0.5;
      const cy = H * 0.60;
      const rad = Math.min(W * 0.31, H * 0.27);
      const N = batchRes.nodes.length;

      // Subtle concentric radar circles
      [0.35, 0.7, 1.0].forEach((f) => {
        ctx.beginPath();
        ctx.arc(cx, cy, rad * f, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      const coords = batchRes.nodes.map((nd, i) => {
        const angle = (i / N) * Math.PI * 2 - Math.PI / 2;
        return {
          ...nd,
          x: cx + Math.cos(angle) * rad,
          y: cy + Math.sin(angle) * rad,
        };
      });

      // Draw blazing crimson shared-prime collision edges with collision-free badge placement!
      const placedBadges: Array<{ x: number; y: number }> = [];
      batchRes.edges.forEach((edge) => {
        const a = coords[edge.source];
        const b = coords[edge.target];
        if (!a || !b) return;
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, palette.alertColor);
        grad.addColorStop(0.5, '#fb7185');
        grad.addColorStop(1, palette.alertColor);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Search along Bezier curve t in [0.22..0.78] for a spot with zero overlap against placed badges
        const candidates = [0.24, 0.76, 0.34, 0.66, 0.44, 0.56];
        let bestX = (a.x + b.x) * 0.5;
        let bestY = (a.y + b.y) * 0.5;
        for (const t of candidates) {
          const inv = 1 - t;
          const tx = inv * inv * a.x + 2 * inv * t * cx + t * t * b.x;
          const ty = inv * inv * a.y + 2 * inv * t * cy + t * t * b.y;
          const collides = placedBadges.some((p) => Math.abs(p.x - tx) < 76 && Math.abs(p.y - ty) < 20);
          if (!collides) {
            bestX = tx;
            bestY = ty;
            break;
          }
        }
        placedBadges.push({ x: bestX, y: bestY });
        ctx.fillStyle = palette.isDoc ? 'rgba(10, 10, 16, 0.94)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(bestX - 36, bestY - 9, 72, 17);
        ctx.strokeStyle = palette.isDoc ? 'rgba(177, 58, 44, 0.75)' : 'rgba(244, 63, 94, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bestX - 36, bestY - 9, 72, 17);
        ctx.fillStyle = palette.isDoc ? '#f2dda6' : '#fda4af';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`共享 p (${edge.shared_bits}b)`, bestX, bestY + 3);
      });

      // Draw key nodes
      coords.forEach((nd) => {
        const isSel = nd.id === selectedNodeId;
        if (nd.compromised) {
          ctx.beginPath();
          ctx.arc(nd.x, nd.y, isSel ? 17 : 13, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(nd.x, nd.y, isSel ? 9 : 7, 0, Math.PI * 2);
        ctx.fillStyle = nd.compromised ? '#f43f5e' : '#10b981';
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : '#0f172a';
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.stroke();

        // Label outward from center
        const dx = nd.x - cx;
        const dy = nd.y - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const lx = nd.x + (dx / dist) * 20;
        const ly = nd.y + (dy / dist) * 16;
        ctx.fillStyle = nd.compromised ? '#fda4af' : '#94a3b8';
        ctx.font = nd.compromised ? 'bold 10px monospace' : '10px monospace';
        ctx.textAlign = Math.abs(dx) < 16 ? 'center' : dx > 0 ? 'left' : 'right';
        ctx.fillText(nd.label, lx, ly + 3);
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 12px system-ui';
      ctx.fillText(`Batch GCD 公钥共享素数关系图（演示样本）`, cx, 22);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px system-ui';
      ctx.fillText(`红线连接的两个公钥共享同一素因子 p，可通过最大公约数直接求得因子`, cx, 39);
      ctx.textAlign = 'left';
    } else {
      // Bernstein Product Tree -> Remainder Tree layered visualization!
      const levels = batchRes.tree_levels;
      const numLvls = levels.length;
      const padX = 28;
      const padT = 66;
      const padB = 42;
      const rowGap = (H - padT - padB) / Math.max(1, numLvls - 1);

      const nodePos: Array<Array<{ x: number; y: number }>> = [];
      levels.forEach((lvl, li) => {
        // Root at top, leaves at bottom!
        const y = H - padB - li * rowGap;
        const count = lvl.nodes.length;
        const arr: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < count; i++) {
          const x = padX + ((i + 0.5) / count) * (W - padX * 2);
          arr.push({ x, y });
        }
        nodePos.push(arr);
      });

      // Draw tree edges
      for (let li = 0; li < numLvls - 1; li++) {
        nodePos[li].forEach((child, i) => {
          const parent = nodePos[li + 1][Math.floor(i / 2)];
          if (!parent) return;
          ctx.beginPath();
          ctx.moveTo(child.x, child.y);
          ctx.lineTo(parent.x, parent.y);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        });
      }

      // Draw tree nodes with bit-length badges
      levels.forEach((lvl, li) => {
        lvl.nodes.forEach((nd, i) => {
          const pos = nodePos[li][i];
          const isLeafComp = li === 0 && nd.compromised;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, li === numLvls - 1 ? 11 : li === 0 ? 7 : 8.5, 0, Math.PI * 2);
          ctx.fillStyle = isLeafComp ? '#f43f5e' : li === numLvls - 1 ? '#a78bfa' : '#0ea5e9';
          ctx.fill();

          if (li >= numLvls - 2 || countSmall(lvl.nodes.length)) {
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`${nd.prod_bits}b`, pos.x, pos.y - 12);
          }
        });
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 12px system-ui';
      ctx.fillText(`Bernstein 乘积树 ↑ 与余数树 ↓（复杂度 O(M log² M)）`, W * 0.5, 22);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px system-ui';
      ctx.fillText(`自底向上合并乘积树 → 自顶向下计算 Rᵢ = P mod Nᵢ² → 叶节点 gcd(Rᵢ/Nᵢ, Nᵢ) 标红泄露素因子`, W * 0.5, H - 14);
      ctx.textAlign = 'left';
    }
  }, [batchRes, submode, selectedNodeId, treePhase, palette]);

  function countSmall(n: number) {
    return n <= 8;
  }

  // Draw Wiener Continued Fraction Convergence Ladder
  useEffect(() => {
    const canvas = wienerCanvasRef.current;
    if (!canvas || !wienerRes || submode !== 'wiener') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width);
    const H = Math.max(300, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const convs = wienerRes.convergents;
    if (!convs.length) return;

    const padL = 54;
    const padR = 24;
    const padT = 38;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = convs.flatMap((c) => [c.log10_error, c.legendre_bound_log10]);
    const yMax = Math.max(0, ...allVals);
    const yMin = Math.min(-10, ...allVals) - 2;
    const mapY = (v: number) => padT + ((yMax - v) / Math.max(1, yMax - yMin)) * plotH;
    const mapX = (i: number) => padL + (i / Math.max(1, convs.length - 1)) * plotW;

    // Horizontal log10 grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const val = yMax - (g / 4) * (yMax - yMin);
      const y = mapY(val);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.fillText(`10^${Math.round(val)}`, 6, y + 3);
    }

    // Legendre threshold curve: -log10(2 d^2)
    ctx.beginPath();
    convs.forEach((c, i) => {
      const x = mapX(i);
      const y = mapY(c.legendre_bound_log10);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);

    // Actual convergent error log10|e/N - k/d|
    ctx.beginPath();
    convs.forEach((c, i) => {
      const x = mapX(i);
      const y = mapY(c.log10_error);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Nodes
    convs.forEach((c, i) => {
      const x = mapX(i);
      const y = mapY(c.log10_error);
      const hit = c.status === 'cracked';
      ctx.beginPath();
      ctx.arc(x, y, hit ? 7.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = hit ? '#f43f5e' : '#38bdf8';
      ctx.fill();
      if (hit) {
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.strokeStyle = palette.alertColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        const labelText = `第 ${c.step} 阶渐近分数命中私钥 d = ${truncateBigInt(c.d, 12)}`;
        const boxW = Math.min(280, labelText.length * 7.5 + 18);
        const bx = Math.max(padL + 6, Math.min(W - padR - boxW, x - boxW - 14));
        const by = Math.max(padT + 8, y - 34);
        ctx.fillStyle = 'rgba(8, 10, 18, 0.92)';
        ctx.fillRect(bx, by, boxW, 22);
        ctx.strokeStyle = palette.alertColor;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx, by, boxW, 22);
        ctx.fillStyle = '#f4e2b3';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText(labelText, bx + 8, by + 15);
      }
    });

    ctx.fillStyle = palette.textMain;
    ctx.font = 'bold 12px system-ui';
    ctx.fillText('连分数渐近逼近误差 log₁₀|e/N − k/d| vs Legendre 定理上界 1/(2d²)', padL, 20);
  }, [wienerRes, submode, palette]);

  const activeDecryptDemo =
    submode === 'batch_gcd'
      ? batchRes?.intercept_demo
      : submode === 'wiener'
      ? wienerRes
      : weakRes;

  return (
    <div className="flex flex-col gap-3">
      {/* Mode Selector + Plaintext Message Input */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'batch_gcd' as const, icon: Network, label: 'Batch GCD · 公钥共享素数检测', badge: 'Heninger 2012', badgeTex: null },
              { id: 'wiener' as const, icon: TrendingDown, label: 'Wiener 攻击 · 小私钥连分数恢复', badge: null, badgeTex: 'd < N^{1/4}/3' },
              { id: 'weak' as const, icon: ShieldAlert, label: '弱素数参数分解与解密示例', badge: 'Fermat / p−1', badgeTex: null },
            ].map((m) => {
              const Icon = m.icon;
              const active = submode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSubmode(m.id);
                    executeActive(m.id, seed);
                  }}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-rose-500/20 text-rose-100 ring-1 ring-rose-400/60 shadow-[0_0_20px_rgba(244,63,94,0.2)]'
                      : 'bg-slate-900/80 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{m.label}</span>
                  {m.badgeTex ? (
                    <MathTex tex={m.badgeTex} className="text-[11px] opacity-85" />
                  ) : (
                    <span className="font-mono-num text-[10px] opacity-75">{m.badge}</span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              const nextSeed = seed + 1;
              setSeed(nextSeed);
              executeActive(submode, nextSeed);
            }}
            disabled={loading}
            className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-50 ${
              palette.isDoc
                ? 'bg-[#e3c37f] text-[#05050a]'
                : 'bg-gradient-to-r from-rose-500 to-amber-500 text-slate-950'
            }`}
          >
            <Zap className="h-3.5 w-3.5 fill-current" />
            {loading ? '正在运行示例…' : '重新生成并验证'}
          </button>
        </div>

        {/* Custom Plaintext Encrypt-Crack-Decrypt Bar */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="flex min-w-[260px] flex-1 items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2">
            <Lock className="h-3.5 w-3.5 text-amber-400" />
            <span className="whitespace-nowrap text-slate-400">待加密示例明文:</span>
            <input
              type="text"
              value={plaintext}
              onChange={(e) => setPlaintext(e.target.value)}
              className="w-full bg-transparent text-slate-100 outline-none"
            />
          </div>

          {submode === 'batch_gcd' && (
            <label className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-slate-300">
              设备密钥数
              <input
                type="number"
                min={8}
                max={20}
                value={fleetSize}
                onChange={(e) => setFleetSize(Number(e.target.value))}
                className="font-mono-num w-11 bg-transparent text-center text-cyan-300 outline-none"
              />
            </label>
          )}

          {submode === 'weak' && (
            <select
              value={weakness}
              onChange={(e) => {
                const nextW = e.target.value as 'close' | 'smooth';
                setWeakness(nextW);
                executeActive('weak', seed, nextW);
              }}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-slate-200 outline-none"
            >
              <option value="close">参数类型：相近素因子（适用 Fermat）</option>
              <option value="smooth">参数类型：p−1 光滑素数（适用 Pollard p−1）</option>
            </select>
          )}

          <label className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-slate-300">
            密钥位宽
            <input
              type="number"
              min={48}
              max={128}
              step={8}
              value={bits}
              onChange={(e) => setBits(Number(e.target.value))}
              className="font-mono-num w-12 bg-transparent text-center text-cyan-300 outline-none"
            />
            bit
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Documentary Academic Literature & Intuition Chrome */}
      <SceneChrome citationKey={submode} />

      {/* Main Split Stage: Attack Topology Visualization + Live Decryption Evidence Panel */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left 7 cols: Attack Geometry Stage */}
        <div className="stage-surface flex flex-col overflow-hidden rounded-2xl lg:col-span-7">
          {submode === 'batch_gcd' && batchRes && (
            <>
              <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-rose-300">
                    受影响公钥：{batchRes.compromised_count} / {batchRes.fleet_size}
                  </span>
                  <span className="font-mono-num text-slate-400">({batchRes.elapsed_ms} ms 完成全树检测)</span>
                </div>
                <div className="flex gap-1 rounded-lg bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTreePhase('network')}
                    className={`rounded-md px-2.5 py-1 transition ${treePhase === 'network' ? 'bg-rose-500/25 text-rose-200' : 'text-slate-400'}`}
                  >
                    密钥碰撞网络图
                  </button>
                  <button
                    type="button"
                    onClick={() => setTreePhase('tree')}
                    className={`rounded-md px-2.5 py-1 transition ${treePhase === 'tree' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
                  >
                    乘积树 / 余数树结构
                  </button>
                </div>
              </div>
              <div className="h-[360px] w-full">
                <canvas ref={networkCanvasRef} className="h-full w-full" />
              </div>
            </>
          )}

          {submode === 'wiener' && wienerRes && (
            <>
              <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 text-xs">
                <span className="font-bold text-cyan-200">
                  Wiener 连分数展开 ({wienerRes.convergents.length} 阶渐近分数)
                </span>
                <MathTex
                  tex={`d < \\frac{1}{3}N^{1/4} \\approx 2^{${wienerRes.wiener_bound_bits}}`}
                  className="text-amber-300"
                />
              </div>
              <div className="h-[360px] w-full">
                <canvas ref={wienerCanvasRef} className="h-full w-full" />
              </div>
            </>
          )}

          {submode === 'weak' && weakRes && (
            <div className="flex h-[400px] flex-col justify-center gap-4 p-6">
              <div className="text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300 ring-1 ring-rose-500/40">
                  <ShieldAlert className="h-4 w-4" />
                  弱参数结构检测：{weakRes.weakness === 'close' ? '两素因子间距过近' : 'p−1 为光滑合数'}
                </span>
                <h3 className="mt-3 text-lg font-bold text-slate-100">
                  本次示例用 <span className="font-mono-num text-rose-400">{weakRes.steps_taken}</span> 步（实测 {weakRes.elapsed_ms} ms）分解了 {weakRes.bits}-bit 教学模数
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  该示例说明：即使模数达到 {weakRes.bits} bit，若素数生成存在明显结构弱点（如间距过近或 p−1 仅含小素因子），专用算法仍可在本次教学规模内推导出私钥 d。
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono-num text-xs">
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3">
                  <div className="text-[10px] text-cyan-300">恢复素因子 p</div>
                  <div className="mt-1 break-all text-slate-100">{weakRes.recovered_p}</div>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
                  <div className="text-[10px] text-amber-300">恢复素因子 q</div>
                  <div className="mt-1 break-all text-slate-100">{weakRes.recovered_q}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: Live End-to-End Encrypt -> Crack -> Decrypt Evidence Card */}
        <div className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-4 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
                <KeyRound className="h-4 w-4 text-rose-400" />
                本次验证记录：加密 → 恢复私钥 → 解密核对
              </span>
              {activeDecryptDemo?.decryption_verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/40">
                  <CheckCircle2 className="h-3 w-3" /> 本次核对通过（两段文本一致）
                </span>
              )}
            </div>

            {activeDecryptDemo ? (
              <div className="mt-3 flex flex-col gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Lock className="h-3 w-3 text-amber-400" /> 1. 截获的 RSA 密文 (Hex)
                  </div>
                  <div className="font-mono-num mt-1 break-all text-[11px] text-amber-200/90">
                    {activeDecryptDemo.cipher_hex}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-rose-300">
                    <Zap className="h-3 w-3" /> 2. 攻击还原私钥指数 d
                  </div>
                  <div className="font-mono-num mt-1 break-all text-[11px] text-rose-100">
                    d = {truncateBigInt(
                      submode === 'wiener'
                        ? wienerRes?.recovered?.d
                        : submode === 'batch_gcd'
                        ? batchRes?.intercept_demo?.recovered_d
                        : weakRes?.recovered_d,
                      36
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    <Unlock className="h-3 w-3" /> 3. 使用还原私钥现场解密出的明文
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-emerald-100">
                    {activeDecryptDemo.decrypted_plaintext || '（未能解密）'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-slate-500">点击上方按钮运行攻击示例</p>
            )}
          </div>

          {/* Mathematical Takeaway */}
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-400 [text-wrap:pretty]">
            {submode === 'batch_gcd' && (
              <>
                <strong className="text-slate-200">原理说明：</strong> Heninger 等人在 2012 年研究中指出，部分设备因启动阶段随机数熵不足而生成共享素数 <MathTex tex="p" /> 的公钥。Bernstein 乘积树与余数树无需逐对求 GCD，可在近线性时间内筛出共享因子的密钥对。
              </>
            )}
            {submode === 'wiener' && (
              <>
                <strong className="text-slate-200">原理说明：</strong> 当私钥指数 <MathTex tex="d" /> 选得过小（满足 <MathTex tex="d < \frac{1}{3}N^{1/4}" /> 等条件）时，<MathTex tex="\frac{k}{d}" /> 会出现在 <MathTex tex="\frac{e}{N}" /> 的连分数渐近分数序列中，可在多项式时间内求解出 <MathTex tex="p, q" />。
              </>
            )}
            {submode === 'weak' && (
              <>
                <strong className="text-slate-200">原理说明：</strong> RSA 参数安全性不仅取决于模数总位宽，还需要双素数保持足够间距 <MathTex tex="|p-q|" /> 并避免 <MathTex tex="p\pm 1" /> 过于光滑；否则对应的专用分解算法可在本教学示例中以较少步数分解模数。
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

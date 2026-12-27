import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Compass,
  Flag,
  Layers,
  Mountain,
  Play,
  Shuffle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { AlgoId, AlgoMeta, LandscapeResponse, SampleResult } from '../lib/types';
import { fetchLandscape, generateSample, openArenaStream, truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { SceneChrome } from '../components/SceneChrome';
import { useTheme } from '../lib/theme';

interface ArenaChamberProps {
  algorithms: AlgoMeta[];
  externalSample?: { nonce: number; sample: SampleResult } | null;
}

interface RacerState {
  algorithm: AlgoId;
  name: string;
  status: 'idle' | 'running' | 'factored' | 'exhausted' | 'time_limit' | 'max_ops';
  ops: number;
  elapsed_ms: number;
  factors: string[];
  complexity: string;
}

const ALGO_COLORS: Record<string, number> = {
  gnfs: 0x8b5cf6,
  qs: 0x10b981,
  ecm: 0x22d3ee,
  rho: 0x38bdf8,
  fermat: 0xf43f5e,
  trial: 0xf59e0b,
};

export const ArenaChamber: React.FC<ArenaChamberProps> = ({ algorithms, externalSample }) => {
  const { palette } = useTheme();
  const [nInput, setNInput] = useState('');
  const [profile, setProfile] = useState('close');
  const [bits, setBits] = useState(48);
  const [seed, setSeed] = useState(42);
  const [racing, setRacing] = useState(false);
  const [winner, setWinner] = useState<RacerState | null>(null);
  const [racers, setRacers] = useState<Record<string, RacerState>>({});

  const [landscape, setLandscape] = useState<LandscapeResponse | null>(null);
  const [benchLoading, setBenchLoading] = useState(false);
  const [showShorPlane, setShowShorPlane] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);

  const streamCleanupRef = useRef<(() => void) | null>(null);
  const terrainMountRef = useRef<HTMLDivElement | null>(null);
  const threeRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    meshGroup: THREE.Group;
    autoRotate: boolean;
  } | null>(null);

  // Initialize racers table from registry
  const resetRacers = () => {
    const map: Record<string, RacerState> = {};
    algorithms.forEach((a) => {
      map[a.id] = {
        algorithm: a.id,
        name: a.name,
        status: 'idle',
        ops: 0,
        elapsed_ms: 0,
        factors: [],
        complexity: a.complexity,
      };
    });
    setRacers(map);
    setWinner(null);
  };

  const startRace = (targetN: string) => {
    if (!targetN.trim()) return;
    if (streamCleanupRef.current) streamCleanupRef.current();
    resetRacers();
    setRacing(true);

    const allIds = algorithms.map((a) => a.id);
    streamCleanupRef.current = openArenaStream(
      { n: targetN.trim(), algorithms: allIds, seed, time_limit: 2.5, max_ops: 180_000 },
      (ev) => {
        if (ev.type === 'algo_start') {
          setRacers((prev) => ({
            ...prev,
            [ev.algorithm]: {
              ...(prev[ev.algorithm] || { algorithm: ev.algorithm, name: ev.name, ops: 0, elapsed_ms: 0, factors: [], complexity: '' }),
              status: 'running',
            },
          }));
        } else if (ev.type === 'algo_progress') {
          setRacers((prev) => {
            const cur = prev[ev.algorithm];
            if (!cur || cur.status === 'factored') return prev;
            return {
              ...prev,
              [ev.algorithm]: { ...cur, ops: ev.ops, elapsed_ms: ev.elapsed_ms, status: 'running' },
            };
          });
        } else if (ev.type === 'algo_done') {
          setRacers((prev) => ({
            ...prev,
            [ev.algorithm]: {
              algorithm: ev.algorithm,
              name: ev.algorithm_name,
              status: ev.status,
              ops: ev.metrics?.total_ops ?? 0,
              elapsed_ms: ev.metrics?.elapsed_ms ?? 0,
              factors: ev.factors ?? [],
              complexity: ev.complexity ?? '',
            },
          }));
        } else if (ev.type === 'race_complete') {
          setRacing(false);
          if (ev.winner) {
            setWinner({
              algorithm: ev.winner.algorithm,
              name: ev.winner.algorithm_name,
              status: ev.winner.status,
              ops: ev.winner.metrics?.total_ops ?? 0,
              elapsed_ms: ev.winner.metrics?.elapsed_ms ?? 0,
              factors: ev.winner.factors ?? [],
              complexity: ev.winner.complexity ?? '',
            });
          }
        }
      },
      () => setRacing(false)
    );
  };

  // Load 3D complexity terrain + default race sample on mount
  useEffect(() => {
    fetchLandscape(false).then(setLandscape).catch(() => {});
    if (!externalSample) {
      generateSample(48, 'close', 42)
        .then((s) => {
          setNInput(s.n);
          if (algorithms.length > 0) startRace(s.n);
        })
        .catch(() => {});
    }
    return () => {
      if (streamCleanupRef.current) streamCleanupRef.current();
    };
  }, [algorithms.length]);

  useEffect(() => {
    if (!externalSample) return;
    setNInput(externalSample.sample.n);
    setBits(externalSample.sample.bits);
    setProfile(externalSample.sample.profile);
    startRace(externalSample.sample.n);
  }, [externalSample]);

  // Setup Three.js WebGL 3D Complexity & Vulnerability Phase-Space Terrain
  useEffect(() => {
    const container = terrainMountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(6.8, 5.4, 7.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 16;

    scene.add(new THREE.AmbientLight(0xcbd5e1, 0.95));
    const dir = new THREE.DirectionalLight(0x38bdf8, 1.3);
    dir.position.set(6, 10, 4);
    scene.add(dir);
    const warm = new THREE.PointLight(0xf43f5e, 1.2, 20);
    warm.position.set(-5, 4, 5);
    scene.add(warm);

    // Precision base coordinate grid
    const grid = new THREE.GridHelper(7.2, 14, 0x1e293b, 0x0f172a);
    grid.position.y = -1.1;
    scene.add(grid);

    const meshGroup = new THREE.Group();
    scene.add(meshGroup);

    threeRef.current = { scene, camera, renderer, controls, meshGroup, autoRotate: true };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const st = threeRef.current;
      if (st && st.autoRotate) {
        st.meshGroup.rotation.y += 0.0022;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (threeRef.current) threeRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  // Build vertex-colored 3D topographic complexity surface + Shor quantum plane + real measured pins
  useEffect(() => {
    const st = threeRef.current;
    if (!st || !landscape) return;

    while (st.meshGroup.children.length > 0) {
      const ch = st.meshGroup.children[0];
      st.meshGroup.remove(ch);
      if ((ch as any).geometry) (ch as any).geometry.dispose();
      if ((ch as any).material) (ch as any).material.dispose();
    }

    const rows = landscape.surface_mesh.length;
    const cols = landscape.vuln_steps;
    const width = 6.6;
    const depth = 5.4;
    const maxLog = 120; // RSA-2048 GNFS ~112 bits

    const mapX = (bi: number) => (bi / Math.max(1, rows - 1) - 0.5) * width;
    const mapZ = (vi: number) => (vi / Math.max(1, cols - 1) - 0.5) * depth;
    const mapY = (logOps: number) => -1.1 + Math.min(3.6, (logOps / maxLog) * 3.6);

    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let bi = 0; bi < rows; bi++) {
      for (let vi = 0; vi < cols; vi++) {
        const cell = landscape.surface_mesh[bi][vi];
        positions.push(mapX(bi), mapY(cell.best_log2_ops), mapZ(vi));
        const hex = ALGO_COLORS[cell.best_algo] ?? 0x38bdf8;
        const c = new THREE.Color(hex);
        colors.push(c.r, c.g, c.b);
      }
    }

    for (let bi = 0; bi < rows - 1; bi++) {
      for (let vi = 0; vi < cols - 1; vi++) {
        const a = bi * cols + vi;
        const b = (bi + 1) * cols + vi;
        const c = (bi + 1) * cols + (vi + 1);
        const d = bi * cols + (vi + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const surfaceMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.15,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });
    st.meshGroup.add(new THREE.Mesh(geom, surfaceMat));

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
    });
    st.meshGroup.add(new THREE.Mesh(geom, wireMat));

    // Translucent Violet Quantum Shor Plane near the floor!
    if (showShorPlane) {
      const sPos: number[] = [];
      const sIdx: number[] = [];
      for (let bi = 0; bi < rows; bi++) {
        const shorY = mapY(landscape.surface_mesh[bi][0].shor_log2_ops);
        sPos.push(mapX(bi), shorY, -depth * 0.5);
        sPos.push(mapX(bi), shorY, depth * 0.5);
      }
      for (let bi = 0; bi < rows - 1; bi++) {
        const a = bi * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        sIdx.push(a, c, b, c, d, b);
      }
      const sGeom = new THREE.BufferGeometry();
      sGeom.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
      sGeom.setIndex(sIdx);
      sGeom.computeVertexNormals();
      st.meshGroup.add(
        new THREE.Mesh(
          sGeom,
          new THREE.MeshBasicMaterial({
            color: 0xa78bfa,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
          })
        )
      );
    }

    // Drop glowing real measured benchmark pins onto the 3D terrain!
    const bitGrid = landscape.bit_grid;
    (landscape.measured_points || []).forEach((pt) => {
      // Find interpolated bi index
      let biFrac = 0;
      for (let i = 0; i < bitGrid.length - 1; i++) {
        if (pt.bits >= bitGrid[i] && pt.bits <= bitGrid[i + 1]) {
          biFrac = i + (pt.bits - bitGrid[i]) / Math.max(1, bitGrid[i + 1] - bitGrid[i]);
          break;
        }
      }
      const x = (biFrac / Math.max(1, rows - 1) - 0.5) * width;
      const z = (pt.vuln - 0.5) * depth;
      const y = mapY(pt.log2_ops);

      const pinGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, -1.1, z),
        new THREE.Vector3(x, y + 0.25, z),
      ]);
      st.meshGroup.add(new THREE.Line(pinGeom, new THREE.LineBasicMaterial({ color: 0xfde047 })));

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xeab308, emissiveIntensity: 1.0 })
      );
      orb.position.set(x, y + 0.25, z);
      st.meshGroup.add(orb);
    });

    // Crisp always-facing 3D Axis Labels anchored to the terrain floor edges!
    const makeAxisSprite = (label: string, color: string) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(6, 8, 16, 0.78)';
      g.fillRect(6, 10, 244, 44);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.strokeRect(6, 10, 244, 44);
      g.fillStyle = color;
      g.font = 'bold 24px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, 128, 33);
      const tex = new THREE.CanvasTexture(c);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
      sp.scale.set(1.55, 0.38, 1);
      return sp;
    };

    const labels: Array<[string, string, number, number, number]> = [
      ['32 bit', '#e3c37f', -width * 0.5, -1.25, depth * 0.5 + 0.55],
      ['256 bit', '#e3c37f', 0, -1.25, depth * 0.5 + 0.55],
      ['2048 bit', '#e3c37f', width * 0.5, -1.25, depth * 0.5 + 0.55],
      ['平衡强密钥', '#73bdf2', width * 0.5 + 0.85, -1.25, -depth * 0.5],
      ['结构弱缺陷', '#e87a6e', width * 0.5 + 0.85, -1.25, depth * 0.5],
      ['log₂(ops)', '#e2e8f0', -width * 0.5 - 0.55, 1.9, -depth * 0.5],
    ];
    labels.forEach(([txt, col, lx, ly, lz]) => {
      const sp = makeAxisSprite(txt, col);
      sp.position.set(lx, ly, lz);
      st.meshGroup.add(sp);
    });
  }, [landscape, showShorPlane]);

  const handleLoadMeasuredPins = async () => {
    setBenchLoading(true);
    try {
      const data = await fetchLandscape(true);
      setLandscape(data);
    } finally {
      setBenchLoading(false);
    }
  };

  const handleNewSampleAndRace = async () => {
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    const s = await generateSample(bits, profile, nextSeed);
    setNInput(s.n);
    startRace(s.n);
  };

  const sortedRacers = Object.values(racers).sort((a, b) => {
    const rank = (s: string) => (s === 'factored' ? 0 : s === 'running' ? 1 : 2);
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    return a.elapsed_ms - b.elapsed_ms;
  });

  const maxOpsSeen = Math.max(100, ...sortedRacers.map((r) => r.ops));

  return (
    <div className="flex flex-col gap-3">
      <SceneChrome citationKey="arena" />
      {/* Top Split: Live 7-Algorithm Concurrent Race Arena + 3D WebGL Complexity Landscape */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left 5 cols: Real-Time SSE Multi-Algorithm Race Track */}
        <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
              <Flag className="h-4 w-4 text-cyan-400" />
              方法比较：同一样本七种算法并发对照
            </span>
            {winner && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-400/50">
                <Trophy className="h-3 w-3" /> 本次最快：{winner.name}
              </span>
            )}
          </div>

          {/* Sample selector */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={profile}
              onChange={async (e) => {
                const nextP = e.target.value;
                setProfile(nextP);
                const nextB = nextP === 'balanced' ? 32 : nextP === 'close' ? 56 : 44;
                setBits(nextB);
                const s = await generateSample(nextB, nextP, seed);
                setNInput(s.n);
                startRace(s.n);
              }}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-slate-200 outline-none"
            >
              <option value="close">相近素因子（适合 Fermat）</option>
              <option value="smooth_minus">p−1 光滑（适合 Pollard p−1）</option>
              <option value="smooth_plus">p+1 光滑（适合 Williams p+1）</option>
              <option value="small">含较小因子（适合试除 / ρ / ECM）</option>
              <option value="balanced">平衡双素数（对比 ρ / QS）</option>
            </select>
            <button
              type="button"
              onClick={handleNewSampleAndRace}
              disabled={racing}
              className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
            >
              <Shuffle className="h-3.5 w-3.5" /> 换样本
            </button>
            <button
              type="button"
              onClick={() => startRace(nInput)}
              disabled={racing || !nInput}
              className={`flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 font-bold hover:brightness-110 disabled:opacity-50 ${
                palette.isDoc ? 'bg-[#e3c37f] text-[#05050a]' : 'bg-cyan-500 text-slate-950'
              }`}
            >
              <Play className="h-3 w-3 fill-current" /> {racing ? '运行中…' : '开始比较'}
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs">
            <span className="font-mono-num shrink-0 whitespace-nowrap text-cyan-400">N =</span>
            <input
              type="text"
              value={nInput}
              onChange={(e) => setNInput(e.target.value.replace(/[^0-9]/g, ''))}
              className="font-mono-num w-full bg-transparent text-slate-100 outline-none"
            />
          </div>

          {/* Live Race Lanes */}
          <div className="flex flex-1 flex-col gap-2">
            {sortedRacers.map((r, rankIdx) => {
              const won = r.status === 'factored';
              const isFirst = won && rankIdx === 0;
              const pct = won ? 100 : Math.min(92, Math.max(8, (r.ops / maxOpsSeen) * 90));
              return (
                <div
                  key={r.algorithm}
                  className={`rounded-xl border px-3 py-2 text-xs transition ${
                    isFirst
                      ? 'border-amber-400/60 bg-amber-500/10'
                      : won
                      ? 'border-emerald-500/35 bg-emerald-950/20'
                      : 'border-slate-800/80 bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-100">{r.name}</span>
                      {r.complexity && (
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
                            } as Record<string, string>)[r.algorithm] || r.complexity
                          }
                          className="text-[11px] text-slate-400"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono-num text-[11px]">
                      <span className="text-slate-400">{r.ops.toLocaleString()} ops</span>
                      <span className={won ? 'font-bold text-emerald-300' : 'text-slate-400'}>
                        {r.elapsed_ms.toFixed(1)} ms
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          isFirst
                            ? 'bg-amber-400/25 text-amber-200'
                            : won
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : r.status === 'running'
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {isFirst ? '本次最快' : won ? '已分解' : r.status === 'running' ? '运行中' : '超预算'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        isFirst
                          ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                          : won
                          ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                          : r.status === 'running'
                          ? 'bg-cyan-500/70'
                          : 'bg-slate-700'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 7 cols: WebGL 3D Cryptographic Complexity & Vulnerability Phase-Space Terrain */}
        <div className="stage-surface relative flex h-[540px] flex-col overflow-hidden rounded-2xl lg:col-span-7">
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 bg-gradient-to-b from-slate-950/95 via-slate-950/60 to-transparent px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <Mountain className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-bold text-slate-100">
                  WebGL 3D 密码学复杂度与密钥脆弱性相空间地形
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                X 轴：模数位宽 (32 → 2048 bit) · Z 轴：密钥结构缺陷度 (平衡强密钥 → 弱结构) · 高度：有效攻破代价 log₂(ops)
              </p>
            </div>
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={handleLoadMeasuredPins}
                disabled={benchLoading}
                className="flex items-center gap-1 rounded-lg border border-yellow-400/40 bg-yellow-500/15 px-2.5 py-1 font-semibold text-yellow-200 transition hover:bg-yellow-500/25 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {benchLoading ? '正在本机实测…' : '叠加本机实测金针'}
              </button>
              <button
                type="button"
                onClick={() => setShowShorPlane((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 transition ${
                  showShorPlane
                    ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                    : 'border-slate-700 bg-slate-900/80 text-slate-400'
                }`}
              >
                <Layers className="h-3 w-3" />
                Shor 量子平面
              </button>
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 transition ${
                  autoRotate ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200' : 'border-slate-700 bg-slate-900/80 text-slate-400'
                }`}
              >
                <Compass className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div ref={terrainMountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

          {/* Bottom Legend & Milestones */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-transparent px-4 py-3 text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1 text-violet-300"><i className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> GNFS 主导区 (L[1/3])</span>
              <span className="flex items-center gap-1 text-emerald-300"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> QS 主导区 (L[1/2])</span>
              <span className="flex items-center gap-1 text-cyan-300"><i className="h-2.5 w-2.5 rounded-sm bg-cyan-400" /> ECM / ρ 主导区</span>
              <span className="flex items-center gap-1 text-rose-300"><i className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Fermat / 光滑优势区</span>
              <span className="flex items-center gap-1 text-yellow-300"><i className="h-2.5 w-2.5 rounded-full bg-yellow-300" /> 本机实测点</span>
            </div>
            <MathTex tex="L_N[\alpha, c] = \exp(c(\ln N)^\alpha (\ln\ln N)^{1-\alpha})" className="text-slate-300" />
          </div>
        </div>
      </div>
    </div>
  );
};

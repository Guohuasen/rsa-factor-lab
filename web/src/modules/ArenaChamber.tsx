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
  status: 'idle' | 'running' | 'factored' | 'prime' | 'exhausted' | 'time_limit' | 'max_ops';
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

interface TerrainAxisAnchor {
  id: string;
  label: string;
  color: string;
  pos: THREE.Vector3;
}

const TERRAIN_AXIS_ANCHORS: TerrainAxisAnchor[] = [
  { id: 'bits-min', label: '32 bit', color: '#e3c37f', pos: new THREE.Vector3(-3.3, -1.12, 2.75) },
  { id: 'bits-max', label: '2048 bit', color: '#e3c37f', pos: new THREE.Vector3(2.85, -1.12, 2.95) },
  { id: 'vuln-low', label: '平衡强密钥', color: '#73bdf2', pos: new THREE.Vector3(3.45, -1.12, -2.55) },
  { id: 'vuln-high', label: '结构弱缺陷', color: '#e87a6e', pos: new THREE.Vector3(3.45, -1.12, 2.1) },
  { id: 'log-ops', label: 'log₂(ops)', color: '#e2e8f0', pos: new THREE.Vector3(-3.3, 2.35, -2.7) },
];

export const ArenaChamber: React.FC<ArenaChamberProps> = ({ algorithms, externalSample }) => {
  const { palette } = useTheme();
  const [nInput, setNInput] = useState('');
  const [profile, setProfile] = useState('close');
  const [bits, setBits] = useState(48);
  const [seed, setSeed] = useState(42);
  const [racing, setRacing] = useState(false);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [winner, setWinner] = useState<RacerState | null>(null);
  const [racers, setRacers] = useState<Record<string, RacerState>>({});

  const [landscape, setLandscape] = useState<LandscapeResponse | null>(null);
  const [benchLoading, setBenchLoading] = useState(false);
  const [showShorPlane, setShowShorPlane] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);

  const streamCleanupRef = useRef<(() => void) | null>(null);
  const terrainMountRef = useRef<HTMLDivElement | null>(null);
  const labelPillRefs = useRef<Array<HTMLDivElement | null>>([]);
  const leaderLineRefs = useRef<Array<SVGLineElement | null>>([]);
  const anchorDotRefs = useRef<Array<SVGCircleElement | null>>([]);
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
    const cleaned = targetN.trim();
    if (!cleaned) return;
    if (streamCleanupRef.current) streamCleanupRef.current();
    setRaceError(null);
    if (!/^\d+$/.test(cleaned) || (cleaned.length < 3 && Number(cleaned) < 6)) {
      setRaceError('请输入 ≥ 6 的有效十进制整数');
      return;
    }
    resetRacers();
    setRacing(true);

    const allIds = algorithms.map((a) => a.id);
    streamCleanupRef.current = openArenaStream(
      { n: cleaned, algorithms: allIds, seed, time_limit: 2.5, max_ops: 180_000 },
      (ev) => {
        if (ev.type === 'error') {
          setRacing(false);
          setRaceError(ev.error || '并发比较执行失败');
        } else if (ev.type === 'algo_start') {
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
      (msg) => {
        setRacing(false);
        setRaceError(msg);
      }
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
    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(7.6, 5.9, 8.8);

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

    const smoothed = TERRAIN_AXIS_ANCHORS.map(() => ({ x: 0, y: 0, ready: false }));
    const tmpVec = new THREE.Vector3();

    const clampBox = (pt: { x: number; y: number }, w: number, h: number, W: number, H: number) => {
      const pad = 10;
      pt.x = Math.max(w * 0.5 + pad, Math.min(W - w * 0.5 - pad, pt.x));
      pt.y = Math.max(h * 0.5 + pad, Math.min(H - h * 0.5 - pad, pt.y));
    };

    const separateBoxes = (
      boxes: Array<{ x: number; y: number; ax: number; ay: number; w: number; h: number }>,
      W: number,
      H: number,
      passes: number
    ) => {
      const gapX = 8;
      const gapY = 6;
      for (let pass = 0; pass < passes; pass++) {
        let moved = false;
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const reqX = (a.w + b.w) * 0.5 + gapX;
            const reqY = (a.h + b.h) * 0.5 + gapY;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const ovX = reqX - Math.abs(dx);
            const ovY = reqY - Math.abs(dy);
            if (ovX > 0 && ovY > 0) {
              moved = true;
              if (ovY <= ovX * 1.2) {
                const dir = Math.abs(dy) > 1.5 ? Math.sign(dy) : b.ay >= a.ay ? 1 : -1;
                const push = ovY * 0.52;
                a.y -= dir * push;
                b.y += dir * push;
              } else {
                const dir = Math.abs(dx) > 1.5 ? Math.sign(dx) : b.ax >= a.ax ? 1 : -1;
                const push = ovX * 0.52;
                a.x -= dir * push;
                b.x += dir * push;
              }
              clampBox(a, a.w, a.h, W, H);
              clampBox(b, b.w, b.h, W, H);
            }
          }
        }
        if (!moved) break;
      }
    };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      smoothed.forEach((s) => {
        s.ready = false;
      });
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

      // Project 3D axis anchors into 2D screen-space callouts with deterministic anti-overlap
      const W = container.clientWidth;
      const H = container.clientHeight;
      if (W > 40 && H > 40) {
        meshGroup.updateWorldMatrix(true, false);
        const cx = W * 0.5;
        const cy = H * 0.5;
        const targets = TERRAIN_AXIS_ANCHORS.map((anchor, idx) => {
          tmpVec.copy(anchor.pos).applyMatrix4(meshGroup.matrixWorld).project(camera);
          const ax = (tmpVec.x * 0.5 + 0.5) * W;
          const ay = (-tmpVec.y * 0.5 + 0.5) * H;
          const pill = labelPillRefs.current[idx];
          const w = pill?.offsetWidth || 78;
          const h = pill?.offsetHeight || 24;
          const ox = ax - cx;
          const oy = ay - cy;
          const olen = Math.hypot(ox, oy) || 1;
          const shift = anchor.id === 'log-ops' ? 14 : 18;
          const box = {
            x: ax + (ox / olen) * shift,
            y: ay + (oy / olen) * shift,
            ax,
            ay,
            w,
            h,
          };
          clampBox(box, w, h, W, H);
          return box;
        });

        separateBoxes(targets, W, H, 14);

        const rendered = targets.map((t, idx) => {
          const s = smoothed[idx];
          if (!s.ready) {
            s.x = t.x;
            s.y = t.y;
            s.ready = true;
          } else {
            s.x += (t.x - s.x) * 0.26;
            s.y += (t.y - s.y) * 0.26;
          }
          return { x: s.x, y: s.y, ax: t.ax, ay: t.ay, w: t.w, h: t.h };
        });

        // Final light separation on damped positions prevents mid-transition cross-over
        separateBoxes(rendered, W, H, 4);

        rendered.forEach((b, idx) => {
          smoothed[idx].x = b.x;
          smoothed[idx].y = b.y;
          const pill = labelPillRefs.current[idx];
          if (pill) {
            pill.style.transform = `translate3d(${(b.x - b.w * 0.5).toFixed(1)}px, ${(b.y - b.h * 0.5).toFixed(1)}px, 0)`;
            pill.style.opacity = '1';
          }
          const clampedAx = Math.max(4, Math.min(W - 4, b.ax));
          const clampedAy = Math.max(4, Math.min(H - 4, b.ay));
          const dot = anchorDotRefs.current[idx];
          if (dot) {
            dot.setAttribute('cx', clampedAx.toFixed(1));
            dot.setAttribute('cy', clampedAy.toFixed(1));
          }
          const line = leaderLineRefs.current[idx];
          if (line) {
            const dist = Math.hypot(b.x - clampedAx, b.y - clampedAy);
            line.setAttribute('x1', clampedAx.toFixed(1));
            line.setAttribute('y1', clampedAy.toFixed(1));
            line.setAttribute('x2', b.x.toFixed(1));
            line.setAttribute('y2', b.y.toFixed(1));
            line.setAttribute('opacity', dist > 10 ? '0.7' : '0');
          }
        });
      }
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
    setRaceError(null);
    try {
      const s = await generateSample(bits, profile, nextSeed);
      setNInput(s.n);
      startRace(s.n);
    } catch (err: any) {
      setRaceError(err?.message || '样本生成失败');
    }
  };

  const sortedRacers = Object.values(racers).sort((a, b) => {
    const rank = (s: string) => (s === 'factored' ? 0 : s === 'running' ? 1 : s === 'prime' ? 2 : 3);
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    return a.elapsed_ms - b.elapsed_ms;
  });
  const allPrime = sortedRacers.length > 0 && sortedRacers.every((r) => r.status === 'prime');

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
                setRaceError(null);
                try {
                  const s = await generateSample(nextB, nextP, seed);
                  setNInput(s.n);
                  startRace(s.n);
                } catch (err: any) {
                  setRaceError(err?.message || '样本生成失败');
                }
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
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nInput && !racing) {
                  startRace(nInput);
                }
              }}
              className="font-mono-num w-full bg-transparent text-slate-100 outline-none"
            />
          </div>

          {raceError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200">
              {raceError}
            </div>
          )}

          {allPrime && (
            <div className="rounded-xl border border-sky-500/35 bg-sky-950/35 px-3 py-1.5 text-[11px] text-sky-200">
              当前输入 N 为素数，所有分解算法均通过素性检验直接返回，无需分解。
            </div>
          )}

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
                            : r.status === 'prime'
                            ? 'bg-sky-500/20 text-sky-200'
                            : r.status === 'running'
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {isFirst
                          ? '本次最快'
                          : won
                          ? '已分解'
                          : r.status === 'prime'
                          ? '输入为素数'
                          : r.status === 'running'
                          ? '运行中'
                          : r.status === 'exhausted'
                          ? '未命中'
                          : '超预算'}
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

        {/* Right 7 cols: WebGL 3D Complexity Surface with dedicated non-overlapping header & legend */}
        <div className="stage-surface flex h-[540px] flex-col overflow-hidden rounded-2xl lg:col-span-7">
          <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-slate-800/75 bg-slate-950/90 px-4 py-2.5">
            <div>
              <div className="flex items-center gap-2">
                <Mountain className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-bold text-slate-100">
                  WebGL 3D 密码学复杂度与密钥结构相空间曲面
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                X 轴：模数位宽 (32 → 2048 bit) · Z 轴：密钥结构缺陷度 (平衡强密钥 → 弱结构) · 高度：理论计算代价 log₂(ops)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={handleLoadMeasuredPins}
                disabled={benchLoading}
                className="flex cursor-pointer items-center gap-1 rounded-lg border border-yellow-400/40 bg-yellow-500/15 px-2.5 py-1 font-semibold text-yellow-200 transition hover:bg-yellow-500/25 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {benchLoading ? '正在本机实测…' : '叠加本机实测点'}
              </button>
              <button
                type="button"
                onClick={() => setShowShorPlane((v) => !v)}
                className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 transition ${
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
                className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 transition ${
                  autoRotate ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200' : 'border-slate-700 bg-slate-900/80 text-slate-400'
                }`}
              >
                <Compass className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="relative min-h-0 w-full flex-1 overflow-hidden">
            <div ref={terrainMountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
            {/* Projected 2D Axis Callouts with hairline leader connectors (anti-overlap across 360° orbit) */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible"
            >
              {TERRAIN_AXIS_ANCHORS.map((a, idx) => (
                <g key={a.id}>
                  <line
                    ref={(el) => {
                      leaderLineRefs.current[idx] = el;
                    }}
                    stroke={a.color}
                    strokeWidth="1.2"
                    strokeDasharray="3 2.5"
                    opacity="0"
                  />
                  <circle
                    ref={(el) => {
                      anchorDotRefs.current[idx] = el;
                    }}
                    r="3"
                    fill={a.color}
                    stroke="#060810"
                    strokeWidth="1"
                  />
                </g>
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
              {TERRAIN_AXIS_ANCHORS.map((a, idx) => (
                <div
                  key={a.id}
                  data-terrain-label={a.id}
                  ref={(el) => {
                    labelPillRefs.current[idx] = el;
                  }}
                  style={{ borderColor: a.color, color: a.color, opacity: 0 }}
                  className="font-mono-num absolute top-0 left-0 whitespace-nowrap rounded-md border bg-[#060810]/88 px-2 py-0.5 text-[11px] font-bold shadow-sm will-change-transform"
                >
                  {a.label}
                </div>
              ))}
            </div>
          </div>

          {/* Dedicated In-Flow Bottom Legend (never overlapped by rotating 3D axis sprites) */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800/75 bg-slate-950/92 px-4 py-2.5 text-[11px]">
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

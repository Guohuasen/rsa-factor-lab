import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Eye, Sparkles, Compass } from 'lucide-react';
import type { FactorResult } from '../lib/types';
import { truncateBigInt } from '../lib/api';
import { MathTex } from '../components/MathTex';
import { TimelineBar } from '../components/TimelineBar';
import { useTheme } from '../lib/theme';

interface RhoTheaterProps {
  result: FactorResult;
  xrayMode: boolean;
}

export const RhoTheater: React.FC<RhoTheaterProps> = ({ result, xrayMode }) => {
  const { palette } = useTheme();
  const steps: any[] = result.viz?.steps ?? [];
  const rhoGraph = result.viz?.crt_rho_graph;
  const canXray = xrayMode && result.crt_available && steps.some((s) => s.crt);

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState(110);
  const [autoRotate, setAutoRotate] = useState(true);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const rhoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    dynamicGroup: THREE.Group;
    torusGroup: THREE.Group;
    blindGroup: THREE.Group;
    autoRotate: boolean;
  } | null>(null);

  useEffect(() => {
    setIdx(0);
    setPlaying(steps.length > 1);
  }, [result.n, result.seed, result.viz?.variant, steps.length]);

  const current = steps[Math.min(idx, Math.max(0, steps.length - 1))];

  // Helper: map (u in [0,1), v in [0,1)) onto 3D Torus S1_p x S1_q
  const torusPoint = (u_q: number, v_p: number, R = 2.35, r = 0.88): THREE.Vector3 => {
    const theta = u_q * Math.PI * 2;
    const phi = v_p * Math.PI * 2;
    const x = (R + r * Math.cos(phi)) * Math.cos(theta);
    const y = r * Math.sin(phi);
    const z = (R + r * Math.cos(phi)) * Math.sin(theta);
    return new THREE.Vector3(x, y, z);
  };

  // Helper: map scalar x_norm in Z/nZ onto a chaotic 3D modular helix-sphere (Attacker Blind View)
  const blindPoint = (norm: number, stepIdx: number): THREE.Vector3 => {
    const angle = norm * Math.PI * 2;
    const elev = ((stepIdx * 0.6180339) % 1) * 2 - 1;
    const rad = 2.15 * Math.sqrt(Math.max(0.05, 1 - elev * elev));
    return new THREE.Vector3(rad * Math.cos(angle), elev * 1.85, rad * Math.sin(angle));
  };

  // Initialize Three.js WebGL Observatory Stage once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.set(0, 3.4, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 12;

    scene.add(new THREE.AmbientLight(0x94a3b8, 0.9));
    const keyLight = new THREE.PointLight(0x22d3ee, 2.4, 24);
    keyLight.position.set(5, 6, 5);
    scene.add(keyLight);
    const warmLight = new THREE.PointLight(0xf59e0b, 1.8, 24);
    warmLight.position.set(-5, -3, -4);
    scene.add(warmLight);

    // Static CRT Torus Manifold wireframe + translucent glass shell
    const torusGroup = new THREE.Group();
    const torusGeom = new THREE.TorusGeometry(2.35, 0.88, 28, 72);
    torusGeom.rotateX(Math.PI / 2);
    const torusShell = new THREE.Mesh(
      torusGeom,
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.09,
        roughness: 0.25,
        metalness: 0.1,
        side: THREE.DoubleSide,
      })
    );
    const torusWire = new THREE.Mesh(
      torusGeom,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.13,
      })
    );
    torusGroup.add(torusShell, torusWire);

    // Subtle q-equator ring (amber) & reference p-meridian ring (cyan)
    const eqGeom = new THREE.RingGeometry(3.21, 3.24, 96);
    eqGeom.rotateX(Math.PI / 2);
    const eqMesh = new THREE.Mesh(
      eqGeom,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    torusGroup.add(eqMesh);
    scene.add(torusGroup);

    // Static Blind-View Z/nZ Wireframe Sphere
    const blindGroup = new THREE.Group();
    const sphereGeom = new THREE.IcosahedronGeometry(2.2, 2);
    const sphereWire = new THREE.Mesh(
      sphereGeom,
      new THREE.MeshBasicMaterial({ color: 0x64748b, wireframe: true, transparent: true, opacity: 0.18 })
    );
    blindGroup.add(sphereWire);
    scene.add(blindGroup);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    threeStateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      dynamicGroup,
      torusGroup,
      blindGroup,
      autoRotate: true,
    };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const st = threeStateRef.current;
      if (st && st.autoRotate) {
        st.torusGroup.rotation.y += 0.0028;
        st.blindGroup.rotation.y += 0.0028;
        st.dynamicGroup.rotation.y += 0.0028;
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
      threeStateRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (threeStateRef.current) {
      threeStateRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  // Update 3D Trajectories & Collision Laser Chord whenever idx or xrayMode changes
  useEffect(() => {
    const st = threeStateRef.current;
    if (!st) return;
    st.torusGroup.visible = canXray;
    st.blindGroup.visible = !canXray;

    // Clear previous dynamic meshes
    while (st.dynamicGroup.children.length > 0) {
      const child = st.dynamicGroup.children[0];
      st.dynamicGroup.remove(child);
      if ((child as any).geometry) (child as any).geometry.dispose();
      if ((child as any).material) {
        const mat = (child as any).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }

    if (steps.length === 0) return;
    const upto = Math.min(idx, steps.length - 1);
    const slice = steps.slice(Math.max(0, upto - 120), upto + 1);

    const xPts: THREE.Vector3[] = [];
    const yPts: THREE.Vector3[] = [];

    slice.forEach((s, localI) => {
      const globalI = Math.max(0, upto - 120) + localI;
      if (canXray && s.crt) {
        xPts.push(torusPoint(s.crt.tx_q, s.crt.tx_p));
        yPts.push(torusPoint(s.crt.ty_q, s.crt.ty_p));
      } else {
        xPts.push(blindPoint(s.x_norm ?? 0, globalI));
        yPts.push(blindPoint(s.y_norm ?? 0, globalI + 7));
      }
    });

    // Helper to create a clean latitude ring at constant p-meridian angle phi on the torus surface
    const makeMeridianRing = (phiNorm: number, colorHex: number, opacity: number, radiusOffset = 0.015) => {
      const phi = phiNorm * Math.PI * 2;
      const ringPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 96; k++) {
        const theta = (k / 96) * Math.PI * 2;
        const R = 2.35;
        const r = 0.88 + radiusOffset;
        ringPts.push(
          new THREE.Vector3(
            (R + r * Math.cos(phi)) * Math.cos(theta),
            r * Math.sin(phi),
            (R + r * Math.cos(phi)) * Math.sin(theta)
          )
        );
      }
      return new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity })
      );
    };

    if (canXray) {
      // Clean surface dots only (no tangled interior chords cutting across the donut hole!)
      const xDotGeom = new THREE.BufferGeometry().setFromPoints(xPts);
      st.dynamicGroup.add(
        new THREE.Points(
          xDotGeom,
          new THREE.PointsMaterial({ color: palette.pHex, size: 0.095, transparent: true, opacity: 0.82 })
        )
      );
      const yDotGeom = new THREE.BufferGeometry().setFromPoints(yPts);
      st.dynamicGroup.add(
        new THREE.Points(
          yDotGeom,
          new THREE.PointsMaterial({ color: palette.qHex, size: 0.075, transparent: true, opacity: 0.6 })
        )
      );
    } else if (xPts.length >= 2) {
      // Attacker Blind Mode: keep full interior chaotic lines to contrast with CRT order!
      const xGeom = new THREE.BufferGeometry().setFromPoints(xPts);
      st.dynamicGroup.add(
        new THREE.Line(xGeom, new THREE.LineBasicMaterial({ color: palette.pHex, transparent: true, opacity: 0.72 }))
      );
      const yGeom = new THREE.BufferGeometry().setFromPoints(yPts);
      st.dynamicGroup.add(
        new THREE.Line(yGeom, new THREE.LineBasicMaterial({ color: palette.qHex, transparent: true, opacity: 0.55 }))
      );
    }

    const lastX = xPts[xPts.length - 1];
    const lastY = yPts[yPts.length - 1];
    if (lastX && lastY) {
      const curStep = steps[upto];
      const hitFactor = curStep && curStep.g !== '1' && curStep.g !== result.n;
      const collidedP = Boolean(canXray && curStep?.crt?.collided_p);

      // Two clean surface meridian rings showing Tortoise θ_p and Hare θ_p aligning on the torus!
      if (canXray && curStep?.crt) {
        if (hitFactor || collidedP) {
          st.dynamicGroup.add(makeMeridianRing(curStep.crt.tx_p, palette.alertHex, 0.98, 0.025));
        } else {
          st.dynamicGroup.add(makeMeridianRing(curStep.crt.tx_p, palette.pHex, 0.78, 0.015));
          st.dynamicGroup.add(makeMeridianRing(curStep.crt.ty_p, palette.qHex, 0.65, 0.015));
        }
      }

      const tortoiseMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 20, 20),
        new THREE.MeshStandardMaterial({ color: palette.pHex, emissive: palette.pHex, emissiveIntensity: 0.7 })
      );
      tortoiseMesh.position.copy(lastX);
      st.dynamicGroup.add(tortoiseMesh);

      const hareMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 20, 20),
        new THREE.MeshStandardMaterial({ color: palette.qHex, emissive: palette.qHex, emissiveIntensity: 0.7 })
      );
      hareMesh.position.copy(lastY);
      st.dynamicGroup.add(hareMesh);

      // Draw connecting chord only at collision (or faint reference in blind mode)
      if (hitFactor || collidedP || !canXray) {
        const chordGeom = new THREE.BufferGeometry().setFromPoints([lastX, lastY]);
        const chordMat = new THREE.LineBasicMaterial({
          color: hitFactor || collidedP ? palette.alertHex : 0x64748b,
          transparent: true,
          opacity: hitFactor || collidedP ? 0.95 : 0.3,
        });
        st.dynamicGroup.add(new THREE.Line(chordGeom, chordMat));
      }
    }
  }, [idx, steps, canXray, result.n, palette]);

  // Draw the exact 2D literal Greek letter ρ Functional Graph in Z/pZ
  useEffect(() => {
    const canvas = rhoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(260, rect.width);
    const H = Math.max(260, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 24; x < W; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 24; y < H; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    if (steps.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      const emptyMsg =
        result.status === 'prime'
          ? '输入整数为素数，无需执行 Pollard ρ 迭代。'
          : result.viz?.variant === 'even' || result.viz?.trivial_reason === 'even'
          ? '预处理已直接分离偶数因子 2，无需构造迭代序列。'
          : '暂无可绘制的迭代轨迹。';
      ctx.fillText(emptyMsg, W * 0.5, H * 0.5);
      ctx.textAlign = 'left';
      return;
    }

    if (!canXray || !rhoGraph || !rhoGraph.nodes_p?.length) {
      // Attacker Blind View: modular phase scatter (shows why attacker sees noise)
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui';
      ctx.fillText('仅模 N 视角：仅见模 N 伪随机跳跃（开启 CRT 投影即可观察模 p 的 ρ 环）', 14, 24);
      const upto = Math.min(idx, steps.length - 1);
      const pad = 34;
      const plotW = W - pad * 2;
      const plotH = H - pad * 2 - 14;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.strokeRect(pad, pad + 10, plotW, plotH);

      for (let i = 0; i <= upto; i++) {
        const s = steps[i];
        const px = pad + (s.x_norm ?? 0) * plotW;
        const py = pad + 10 + (1 - (s.y_norm ?? 0)) * plotH;
        const isLast = i === upto;
        ctx.beginPath();
        ctx.arc(px, py, isLast ? 5.5 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = isLast && s.g !== '1' ? '#f43f5e' : isLast ? '#22d3ee' : 'rgba(56, 189, 248, 0.45)';
        ctx.fill();
      }
      return;
    }

    const nodes: string[] = rhoGraph.nodes_p;
    const isUnclosed = Boolean(rhoGraph.truncated) || !rhoGraph.cycle_length;
    const isLargeCycle = Boolean(rhoGraph.large_cycle) && Number(rhoGraph.cycle_length) > 0;

    // Regime 3: Cycle did not close within search window (e.g. 120-bit unfactored sample) -> show real mod-p phase scatter
    if (isUnclosed) {
      ctx.fillStyle = palette.pColor;
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(`隐藏同余环 Z/${truncateBigInt(rhoGraph.p, 10)}Z 模 p 相位散点`, 12, 20);
      ctx.fillStyle = palette.textMuted;
      ctx.font = '11px system-ui';
      ctx.fillText(
        `前 ${(rhoGraph.checked_steps ?? 480).toLocaleString()} 步尚未闭合（大素因子预期成环步数约 O(√p)）`,
        12,
        38
      );
      const pad = 34;
      const plotW = W - pad * 2;
      const plotH = H - pad * 2 - 22;
      const topY = pad + 18;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.strokeRect(pad, topY, plotW, plotH);
      // Diagonal x ≡ y (mod p) collision line
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(214, 69, 54, 0.35)';
      ctx.beginPath();
      ctx.moveTo(pad, topY + plotH);
      ctx.lineTo(pad + plotW, topY);
      ctx.stroke();
      ctx.setLineDash([]);

      const upto = Math.min(idx, steps.length - 1);
      for (let i = 0; i <= upto; i++) {
        const crt = steps[i]?.crt;
        if (!crt) continue;
        const px = pad + (crt.tx_p ?? 0) * plotW;
        const py = topY + (1 - (crt.ty_p ?? 0)) * plotH;
        const isLast = i === upto;
        ctx.beginPath();
        ctx.arc(px, py, isLast ? 5.5 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = isLast ? palette.pColor : 'rgba(212, 176, 106, 0.45)';
        ctx.fill();
      }
      return;
    }

    const mu: number = Number(rhoGraph.tail_length ?? 0);
    const lam: number = Math.max(1, Number(rhoGraph.cycle_length ?? 1));
    const total = nodes.length;

    // Layout the literal Greek letter ρ:
    // Circle center in upper-right; tail descending cleanly down-left!
    const radius = Math.min(W * 0.30, H * 0.28, 108);
    const cx = W * 0.54;
    const cy = H * 0.42;
    const entryAngle = Math.PI * 0.78; // bottom-left of circle where tail connects

    const posMap = new Map<string, { x: number; y: number }>();
    const pts: Array<{ x: number; y: number; val: string; isCycle: boolean }> = [];

    const entryX = cx + radius * Math.cos(entryAngle);
    const entryY = cy + radius * Math.sin(entryAngle);
    const tailEndX = Math.max(30, entryX - radius * 0.78);
    const tailEndY = Math.min(H - 28, entryY + radius * 1.15);

    const posForIter = (iterCount: number): { x: number; y: number } => {
      if (mu > 0 && iterCount < mu) {
        const t = (mu - iterCount) / Math.max(1, mu);
        return {
          x: entryX + (tailEndX - entryX) * t,
          y: entryY + (tailEndY - entryY) * t,
        };
      }
      const k = Math.max(0, iterCount - mu) % lam;
      const theta = entryAngle - (k / lam) * Math.PI * 2;
      return {
        x: cx + radius * Math.cos(theta),
        y: cy + radius * Math.sin(theta),
      };
    };

    if (isLargeCycle) {
      // Regime 2: Exact (mu, lam) known for large prime (e.g. 64-bit) -> crisp scaled ρ curve + phase-exact tortoise/hare!
      // Draw tail line
      ctx.beginPath();
      ctx.moveTo(tailEndX, tailEndY);
      ctx.lineTo(entryX, entryY);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Draw smooth closed cycle ring
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = palette.pColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Draw subtle tick markers along ring & tail to indicate scaled node density
      for (let s = 0; s < 24; s++) {
        const a = entryAngle - (s / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + radius * Math.cos(a), cy + radius * Math.sin(a), 1.8, 0, Math.PI * 2);
        ctx.fillStyle = palette.pColor;
        ctx.fill();
      }
      // Start node (slate dot) & cycle entry junction μ (hollow diamond — distinct from blue Hare pointer y!)
      ctx.beginPath();
      ctx.arc(tailEndX, tailEndY, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fill();

      ctx.save();
      ctx.translate(entryX, entryY);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#090b12';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px system-ui';
      ctx.textAlign = 'right';
      ctx.fillText('入环点 μ', entryX - 10, entryY - 6);
      ctx.textAlign = 'left';
    } else {
      // Regime 1: Small exact node-by-node ρ functional graph (mu + lam <= 480)
      for (let i = 0; i < total; i++) {
        let x = 0;
        let y = 0;
        const isCycle = i >= mu;
        if (i < mu) {
          const t = mu > 0 ? (mu - i) / Math.max(1, mu) : 0;
          x = entryX + (tailEndX - entryX) * t;
          y = entryY + (tailEndY - entryY) * t;
        } else {
          const k = i - mu;
          const theta = entryAngle - (k / lam) * Math.PI * 2;
          x = cx + radius * Math.cos(theta);
          y = cy + radius * Math.sin(theta);
        }
        pts.push({ x, y, val: nodes[i], isCycle });
        posMap.set(nodes[i], { x, y });
      }

      // Draw edges of ρ graph
      ctx.lineWidth = 1.6;
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = p2.isCycle ? palette.pColor : 'rgba(148, 163, 184, 0.42)';
        ctx.stroke();
      }
      if (pts.length > mu) {
        const last = pts[pts.length - 1];
        const entry = pts[mu];
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(entry.x, entry.y);
        ctx.strokeStyle = palette.pColor;
        ctx.stroke();
      }

      // Draw nodes (entry node μ rendered as distinct hollow diamond, never blue Hare color)
      const nodeR = total > 90 ? 2.2 : total > 40 ? 3.2 : 4.5;
      pts.forEach((pt, i) => {
        if (i === mu) {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = '#090b12';
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.6;
          ctx.fillRect(-4, -4, 8, 8);
          ctx.strokeRect(-4, -4, 8, 8);
          ctx.restore();
          return;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, nodeR, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#94a3b8' : pt.isCycle ? palette.pColor : '#57534e';
        ctx.fill();
      });
    }

    // Draw current Tortoise (x mod p) & Hare (y mod p) on the literal ρ graph!
    const curCrt = current?.crt;
    if (curCrt) {
      const tPos = isLargeCycle
        ? posForIter(Number(current?.x_iter ?? current?.iter ?? 0))
        : posMap.get(curCrt.xp);
      const hPos = isLargeCycle
        ? posForIter(Number(current?.y_iter ?? current?.iter ?? 0))
        : posMap.get(curCrt.yp);
      const collided = curCrt.collided_p || (current.g !== '1' && current.g !== result.n);

      if (tPos && hPos && !collided) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(tPos.x, tPos.y);
        ctx.lineTo(hPos.x, hPos.y);
        ctx.strokeStyle = palette.qDim;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (hPos) {
        ctx.beginPath();
        ctx.arc(hPos.x, hPos.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = palette.qDim;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hPos.x, hPos.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = palette.qColor;
        ctx.fill();
      }
      if (tPos) {
        ctx.beginPath();
        ctx.arc(tPos.x, tPos.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = palette.pDim;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tPos.x, tPos.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = palette.pColor;
        ctx.fill();
      }

      if (collided && tPos) {
        ctx.beginPath();
        ctx.arc(tPos.x, tPos.y, 18, 0, Math.PI * 2);
        ctx.strokeStyle = palette.alertColor;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = 'rgba(214, 69, 54, 0.22)';
        ctx.fill();

        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 11px system-ui';
        ctx.fillText('模 p 碰撞：gcd = p', Math.min(W - 130, tPos.x + 14), Math.max(24, tPos.y - 12));
      }
    }

    // Center cycle annotation
    ctx.fillStyle = palette.textMain;
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`λ = ${Number(rhoGraph.cycle_length).toLocaleString()}`, cx, cy - 4);
    ctx.fillStyle = palette.textMuted;
    ctx.font = '11px monospace';
    ctx.fillText(`尾长 μ = ${mu.toLocaleString()}`, cx, cy + 14);
    ctx.textAlign = 'left';

    // Top-left Legend
    ctx.fillStyle = palette.pColor;
    ctx.font = 'bold 11px system-ui';
    ctx.fillText(
      isLargeCycle
        ? `隐藏同余环 Z/${truncateBigInt(rhoGraph.p, 10)}Z 真实 ρ 拓扑（大周期缩放）`
        : `隐藏同余环 Z/${truncateBigInt(rhoGraph.p, 10)}Z 真实 ρ 拓扑`,
      12,
      20
    );
  }, [canXray, rhoGraph, idx, steps, current, result.n, result.status, result.viz?.variant, result.viz?.trivial_reason, palette]);

  const activeMeta = result.viz?.active_attempt;

  return (
    <div className="flex flex-col gap-3">
      {/* Main Split Stage: 3D WebGL Torus + 2D Literal ρ Functional Graph */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* 3D WebGL CRT Torus */}
        <div className="stage-surface relative flex h-[430px] flex-col overflow-hidden rounded-2xl lg:col-span-7">
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-slate-950/90 to-transparent px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    canXray
                      ? palette.isDoc
                        ? 'bg-[#d4b06a]/18 text-[#f4e2b3] ring-1 ring-[#d4b06a]/45'
                        : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                      : 'bg-slate-800 text-slate-300 ring-1 ring-slate-700'
                  }`}
                >
                  <Eye className="h-3 w-3 shrink-0" />
                  {canXray ? (
                    <span className="inline-flex items-center gap-1">
                      <span>CRT 投影 · 3D 环面</span>
                      <MathTex tex="S^1_p \times S^1_q" />
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <span>模 N 视角 ·</span>
                      <MathTex tex="\mathbb{Z}/n\mathbb{Z}" />
                    </span>
                  )}
                </span>
                <span className="rounded-full bg-slate-900/90 px-2 py-0.5 font-mono-num text-[11px] text-slate-400">
                  {result.viz?.variant || 'Brent'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {canXray
                  ? '青色管壁经线 = mod p · 琥珀主环纬线 = mod q · 鼠标左键拖拽旋转 3D 环面'
                  : result.status === 'prime'
                  ? '输入整数为素数，不存在非平凡因子，无法构建 CRT 环面'
                  : !result.crt_available
                  ? '当前输入尚未分解为两个互素素因子（或因子未知），仅展示模 N 视角'
                  : '当前为仅模 N 视角，点击右上角可开启 CRT 事后投影视图'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`pointer-events-auto flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                autoRotate
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-700 bg-slate-900/80 text-slate-400'
              }`}
            >
              <Compass className="h-3 w-3" />
              {autoRotate ? '自动巡航' : '手动视角'}
            </button>
          </div>

          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

          {/* Bottom live legend strip */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-slate-950/95 to-transparent px-4 py-2.5 text-[11px]">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5" style={{ color: palette.pColor }}>
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: palette.pColor }} /> 龟指针 x (<MathTex tex="\theta_p" /> 环)
              </span>
              <span className="flex items-center gap-1.5" style={{ color: palette.qColor }}>
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: palette.qColor }} /> 兔指针 y (<MathTex tex="\theta_p" /> 环)
              </span>
              <span className="flex items-center gap-1.5" style={{ color: palette.alertColor }}>
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: palette.alertColor }} /> 模 p 经线重合碰撞
              </span>
            </div>
            {activeMeta && (
              <MathTex
                tex={`f(x)=x^2+${truncateBigInt(activeMeta.c, 8)}\\pmod N`}
                className="text-slate-300"
              />
            )}
          </div>
        </div>

        {/* Right 2D Exact ρ Functional Graph & State Telemetry */}
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="stage-surface relative h-[285px] overflow-hidden rounded-2xl">
            <canvas ref={rhoCanvasRef} className="h-full w-full" />
          </div>

          {/* Live Algebraic State Inspector */}
          <div className="glass-panel flex-1 rounded-2xl p-3.5 text-xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span>当前迭代状态 (帧 {current?.step ?? 0} · 迭代 #{(current?.iter ?? 0).toLocaleString()})</span>
                {result.viz?.variant === 'Brent' && current?.r && (
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono-num text-[10px] font-normal text-slate-400 ring-1 ring-slate-800">
                    窗口 r={Number(current.r).toLocaleString()} · {current.phase === 'advance' ? '锚点重置后推进 y' : current.phase === 'backtrack' ? '回溯定位' : '批量检测'}
                  </span>
                )}
              </span>
              {current?.g && current.g !== '1' && current.g !== result.n ? (
                <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 font-mono-num font-bold text-rose-300 ring-1 ring-rose-500/40">
                  gcd = {truncateBigInt(current.g, 14)} ✓
                </span>
              ) : (
                <span className="font-mono-num text-slate-400">gcd(|x−y|, N) = {current?.g ?? '1'}</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono-num">
              <div className="rounded-lg border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">攻击者可见 x, y (mod N)</div>
                <div className="mt-0.5" style={{ color: palette.pColor }}>x = {truncateBigInt(current?.x, 14)}</div>
                <div style={{ color: palette.qColor }}>y = {truncateBigInt(current?.y, 14)}</div>
              </div>
              <div className={`rounded-lg border px-2.5 py-1.5 ${canXray ? 'border-cyan-500/30 bg-cyan-950/20' : 'border-slate-800/70 bg-slate-950/50 opacity-60'}`}>
                <div className="text-[10px] text-cyan-300/80">CRT 隐藏投影 (mod p / mod q)</div>
                {canXray && current?.crt ? (
                  <>
                    <div
                      className={`mt-0.5 ${current.crt.collided_p ? 'font-bold' : ''}`}
                      style={{ color: current.crt.collided_p ? palette.alertColor : palette.pColor }}
                    >
                      mod p: {truncateBigInt(current.crt.xp, 7)} {current.crt.collided_p ? '≡' : '≠'} {truncateBigInt(current.crt.yp, 7)}
                    </div>
                    <div style={{ color: palette.qColor }}>
                      mod q: {truncateBigInt(current.crt.xq, 7)} {current.crt.collided_q ? '≡' : '≠'} {truncateBigInt(current.crt.yq, 7)}
                    </div>
                  </>
                ) : (
                  <div className="mt-1 text-[11px] text-slate-500">已隐藏（仅模 N 视角）</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Timeline Scrubber */}
      <TimelineBar
        total={steps.length}
        index={idx}
        playing={playing}
        speedMs={speedMs}
        onIndexChange={setIdx}
        onPlayingChange={setPlaying}
        onSpeedChange={setSpeedMs}
        label={
          rhoGraph && canXray
            ? rhoGraph.cycle_length
              ? `隐藏环 Z/pZ：尾长 μ=${Number(rhoGraph.tail_length).toLocaleString()}，环长 λ=${Number(rhoGraph.cycle_length).toLocaleString()}（${rhoGraph.q_closed_within_window ? 'Z/qZ 亦已在窗口内成环' : 'Z/qZ 尚未成环'}）`
              : `隐藏环 Z/pZ：前 ${(rhoGraph.checked_steps ?? 480).toLocaleString()} 步尚未闭合（大素因子周期较长）`
            : undefined
        }
      />
    </div>
  );
};

import type {
  AlgoId,
  BatchGcdResponse,
  FactorResult,
  HealthResponse,
  LandscapeResponse,
  SampleResult,
  ShorResponse,
  WeakExploitResponse,
  WienerResponse,
} from './types';

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('无法连接后端计算引擎');
  return res.json();
}

export function generateSample(bits: number, profile: string, seed: number): Promise<SampleResult> {
  return postJson('/api/sample', { bits, profile, seed });
}

export function runFactor(payload: {
  n: string;
  algorithm: AlgoId;
  params?: Record<string, unknown>;
  seed?: number;
  time_limit?: number;
  max_ops?: number;
  known_p?: string | null;
  known_q?: string | null;
}): Promise<FactorResult> {
  return postJson('/api/factor', payload);
}

export function runBatchGcd(payload: {
  fleet_size: number;
  bits: number;
  seed: number;
  plaintext: string;
  custom_moduli?: string[];
}): Promise<BatchGcdResponse> {
  return postJson('/api/attack/batch-gcd', payload);
}

export function runWiener(payload: {
  bits: number;
  seed: number;
  plaintext: string;
  custom_n?: string;
  custom_e?: string;
}): Promise<WienerResponse> {
  return postJson('/api/attack/wiener', payload);
}

export function runWeakExploit(payload: {
  weakness: 'close' | 'smooth';
  bits: number;
  seed: number;
  plaintext: string;
}): Promise<WeakExploitResponse> {
  return postJson('/api/attack/weak', payload);
}

export function runShor(payload: {
  n: number;
  a: number;
  q_bits?: number;
  x0?: number;
}): Promise<ShorResponse> {
  return postJson('/api/shor', payload);
}

export async function fetchLandscape(benchmark = false): Promise<LandscapeResponse> {
  const res = await fetch(`/api/landscape?benchmark=${benchmark ? '1' : '0'}`);
  if (!res.ok) throw new Error('无法加载 3D 复杂度地形');
  return res.json();
}

export function openArenaStream(
  params: { n: string; algorithms: AlgoId[]; seed: number; time_limit: number; max_ops: number },
  onEvent: (ev: any) => void,
  onError: (msg: string) => void
): () => void {
  const q = new URLSearchParams({
    n: params.n,
    algorithms: params.algorithms.join(','),
    seed: String(params.seed),
    time_limit: String(params.time_limit),
    max_ops: String(params.max_ops),
  });
  const es = new EventSource(`/api/arena/stream?${q.toString()}`);
  let closedCleanly = false;
  es.onmessage = (e) => {
    try {
      const parsed = JSON.parse(e.data);
      if (parsed.type === 'race_complete' || parsed.type === 'error') {
        closedCleanly = true;
        es.close();
      }
      onEvent(parsed);
    } catch {
      // ignore malformed frames
    }
  };
  es.onerror = () => {
    es.close();
    if (!closedCleanly) {
      onError('并发比较连接中断，请检查输入是否为 ≥ 6 的有效整数');
    }
  };
  return () => {
    closedCleanly = true;
    es.close();
  };
}

export function truncateBigInt(val: string | number | null | undefined, max = 18): string {
  if (val === null || val === undefined) return '—';
  const s = String(val);
  if (s.length <= max) return s;
  const side = Math.max(4, Math.floor((max - 3) / 2));
  return `${s.slice(0, side)}…${s.slice(-side)}`;
}

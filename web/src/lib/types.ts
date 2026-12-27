export type AlgoId = 'rho' | 'ecm' | 'qs' | 'fermat' | 'pminus1' | 'pplus1' | 'trial';

export type ObservatoryTab = 'theater' | 'sandbox' | 'arena' | 'shor';

export interface AlgoMeta {
  id: AlgoId;
  name: string;
  subtitle: string;
  complexity: string;
  sweet_spot: string;
}

export interface SampleResult {
  n: string;
  p: string;
  q: string;
  bits: number;
  p_bits: number;
  q_bits: number;
  gap: string;
  gap_bits: number;
  profile: string;
  seed: number;
  p_minus_1_factors: [number, number][];
  p_minus_1_smooth: boolean;
  p_plus_1_factors: [number, number][];
  p_plus_1_smooth: boolean;
}

export interface FactorMetrics {
  total_ops: number;
  elapsed_ms: number;
  arithmetic_ms: number;
  peak_bits: number;
  counts: Record<string, number>;
  mul_sqr_ops: number;
}

export interface FactorResult {
  status: string;
  budget_reason?: string | null;
  algorithm: AlgoId;
  algorithm_name: string;
  n: string;
  bits: number;
  seed: number;
  factors: string[];
  verified: boolean;
  crt_available: boolean;
  crt_source?: string | null;
  crt_p?: string | null;
  crt_q?: string | null;
  metrics: FactorMetrics;
  viz: Record<string, any>;
  trace: Array<{
    op_id: number;
    op: string;
    a_bits: number;
    b_bits: number;
    res_bits: number;
    dt_us: number;
    t_ms: number;
  }>;
}

export interface DefenseAct {
  act: number;
  id: string;
  tab: ObservatoryTab;
  algorithm?: AlgoId;
  submode?: string;
  title: string;
  tagline: string;
  narration: string;
  params?: Record<string, any>;
  sample?: SampleResult;
  shor_params?: { n: number; a: number };
  xray_default: boolean;
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  algorithms: AlgoMeta[];
  defense_acts: DefenseAct[];
}

export interface BatchGcdResponse {
  attack: string;
  elapsed_ms: number;
  fleet_size: number;
  compromised_count: number;
  shared_cluster_count: number;
  nodes: Array<{
    id: number;
    label: string;
    n: string;
    bits: number;
    e: string;
    compromised: boolean;
    p?: string;
    q?: string;
    shared_factor?: string;
    recovered_d?: string;
  }>;
  edges: Array<{
    source: number;
    target: number;
    shared_prime: string;
    shared_bits: number;
  }>;
  tree_levels: Array<{
    level: number;
    nodes: Array<{
      index: number;
      prod_bits: number;
      rem_bits: number;
      compromised: boolean;
      label: string;
    }>;
  }>;
  intercept_demo: {
    target_label: string;
    target_id: number;
    n: string;
    e: string;
    recovered_d: string;
    shared_prime: string;
    plaintext: string;
    cipher_hex: string;
    decrypted_plaintext: string;
    decryption_verified: boolean;
  } | null;
}

export interface WienerResponse {
  attack: string;
  elapsed_ms: number;
  n: string;
  bits: number;
  e: string;
  wiener_bound_d: string;
  wiener_bound_bits: number;
  cracked: boolean;
  recovered: {
    p: string;
    q: string;
    d: string;
    k: string;
    phi: string;
    convergent_step: number;
  } | null;
  convergents: Array<{
    step: number;
    a_i: string;
    k: string;
    d: string;
    d_bits: number;
    log10_error: number;
    legendre_bound_log10: number;
    inside_legendre: boolean;
    status: string;
  }>;
  plaintext: string;
  cipher_hex: string;
  decrypted_plaintext: string | null;
  decryption_verified: boolean;
}

export interface WeakExploitResponse {
  attack: string;
  weakness: string;
  elapsed_ms: number;
  steps_taken: number;
  n: string;
  bits: number;
  e: string;
  cracked: boolean;
  recovered_p: string | null;
  recovered_q: string | null;
  recovered_d: string | null;
  plaintext: string;
  cipher_hex: string;
  decrypted_plaintext: string | null;
  decryption_verified: boolean;
}

export interface ShorResponse {
  n: number;
  a: number;
  lucky_gcd?: number;
  message?: string;
  q_bits?: number;
  q_size?: number;
  period_r?: number;
  x0?: number;
  y_measured?: number;
  collapsed_xs?: number[];
  fx_preview?: number[];
  spectrum?: Array<{
    k: number;
    prob: number;
    re: number;
    im: number;
    phase: number;
    is_peak: boolean;
  }>;
  top_peaks?: Array<{
    k: number;
    prob: number;
    k_over_q: number;
    cf_candidates: Array<{ s: number; r_candidate: number; approx: number }>;
  }>;
  r_even?: boolean;
  a_half_mod_n?: number | null;
  nontrivial_root?: boolean;
  factors: number[];
  success?: boolean;
  good_bases?: number[];
}

export interface LandscapeResponse {
  bit_grid: number[];
  vuln_steps: number;
  surface_mesh: Array<
    Array<{
      bits: number;
      vuln: number;
      best_algo: string;
      best_log2_ops: number;
      gnfs_log2_ops: number;
      qs_log2_ops: number;
      ecm_log2_ops: number;
      rho_log2_ops: number;
      shor_log2_ops: number;
    }>
  >;
  curves: {
    bits: number[];
    trial: number[];
    rho: number[];
    ecm: number[];
    qs: number[];
    gnfs: number[];
    shor: number[];
  };
  measured_points: Array<{
    bits: number;
    profile: string;
    algorithm: string;
    vuln: number;
    status: string;
    ops: number;
    log2_ops: number;
    elapsed_ms: number;
    n: string;
  }>;
  milestones: Array<{ label: string; bits: number; log2_ops: number }>;
}

"""Multi-Algorithm Live Race Arena, 3D Complexity/Vulnerability Landscape, & Guided Defense Presets."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import math
import threading
import time
from typing import Any, Callable

from .algorithms import ALGO_REGISTRY, execute_factorization
from .primes import generate_semiprime


def run_arena_race(
    n_str: str,
    algorithms: list[str],
    seed: int = 42,
    time_limit: float = 3.0,
    max_ops: int = 250_000,
    params: dict[str, Any] | None = None,
    event_cb: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """Race multiple factorization algorithms concurrently on the exact same integer N."""
    valid_algos = [a for a in algorithms if a in ALGO_REGISTRY]
    if not valid_algos:
        valid_algos = ["trial", "fermat", "rho", "pminus1", "pplus1", "ecm", "qs"]

    t0 = time.perf_counter()
    lock = threading.Lock()
    results: dict[str, dict[str, Any]] = {}
    winner: dict[str, Any] | None = None

    def emit(ev: dict[str, Any]) -> None:
        if event_cb:
            with lock:
                event_cb(ev)

    emit({"type": "race_start", "n": str(n_str), "bits": int(n_str).bit_length(), "algorithms": valid_algos})

    def worker(algo_id: str) -> dict[str, Any]:
        emit({"type": "algo_start", "algorithm": algo_id, "name": ALGO_REGISTRY[algo_id]["name"]})

        def on_prog(p: dict[str, Any]) -> None:
            emit({"type": "algo_progress", **p})

        res = execute_factorization(
            n_str=n_str,
            algorithm=algo_id,
            params=params or {},
            seed=seed,
            time_limit=time_limit,
            max_ops=max_ops,
            progress_cb=on_prog,
        )
        # Strip heavy viz arrays for race summary while keeping metrics & factors
        compact = {
            "algorithm": algo_id,
            "algorithm_name": res["algorithm_name"],
            "status": res["status"],
            "factors": res["factors"],
            "verified": res["verified"],
            "metrics": res["metrics"],
            "complexity": ALGO_REGISTRY[algo_id]["complexity"],
        }
        emit({"type": "algo_done", **compact})
        return compact

    with ThreadPoolExecutor(max_workers=min(7, len(valid_algos))) as pool:
        futures = {pool.submit(worker, a): a for a in valid_algos}
        for fut in as_completed(futures):
            compact = fut.result()
            results[compact["algorithm"]] = compact
            if compact["status"] == "factored":
                if winner is None or compact["metrics"]["elapsed_ms"] < winner["metrics"]["elapsed_ms"]:
                    winner = compact

    ranked = sorted(
        results.values(),
        key=lambda r: (0 if r["status"] == "factored" else 1, r["metrics"]["elapsed_ms"]),
    )
    summary = {
        "type": "race_complete",
        "n": str(n_str),
        "bits": int(n_str).bit_length(),
        "total_wall_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "winner": winner,
        "rankings": ranked,
    }
    emit(summary)
    return summary


# ---------------------------------------------------------------------------
# 3D Complexity & Cryptographic Vulnerability Phase-Space Landscape
# ---------------------------------------------------------------------------
def _ln_subexp_log2(bits: float, alpha: float, c: float) -> float:
    """Compute log2(L_N[alpha, c]) where N = 2^bits."""
    ln_n = max(2.0, bits * math.log(2.0))
    ln_ln_n = max(0.5, math.log(ln_n))
    exponent = c * (ln_n ** alpha) * (ln_ln_n ** (1.0 - alpha))
    return exponent / math.log(2.0)


def compute_complexity_landscape(run_live_benchmarks: bool = False) -> dict[str, Any]:
    """Generate the 3D Complexity Phase-Space Surface and optional real measured points.

    X-axis: Key bit length (32 .. 2048 bits, log-spaced for visual clarity)
    Y-axis: Structural Vulnerability Index (0 = Balanced Strong RSA, 1 = Close Primes,
            2 = Smooth p-1/p+1, 3 = Unbalanced Small Factor)
    Z-axis: Effective Attack Complexity log2(operations) & Dominant Algorithm!
    """
    bit_grid = [32, 48, 64, 80, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048]
    # Vulnerability continuum: 0.0 (perfectly balanced) -> 1.0 (severe structural flaw)
    # We compute 4 named structural slices + continuous surface mesh (14 x 11)
    vuln_steps = 11
    surface_mesh: list[list[dict[str, Any]]] = []

    for bi, bits in enumerate(bit_grid):
        row = []
        for vi in range(vuln_steps):
            v = vi / (vuln_steps - 1)  # 0.0 = Strong Balanced RSA, 1.0 = Severe Weak Structure
            # Compute theoretical log2(ops) for each family at (bits, vulnerability v)
            # As v increases, effective smallest-factor / gap / smoothness exponent drops!
            p_bits_eff = bits * (0.5 - 0.32 * v)          # effective smallest factor / smoothness scale
            gap_bits_eff = bits * (0.5 - 0.44 * v)        # effective |p-q| scale
            trial_c = p_bits_eff
            fermat_c = max(4.0, 2.0 * gap_bits_eff - bits * 0.5)
            rho_c = 0.5 * p_bits_eff
            ecm_c = _ln_subexp_log2(max(16.0, p_bits_eff), 0.5, math.sqrt(2.0))
            qs_c = _ln_subexp_log2(bits, 0.5, 1.0)
            gnfs_c = _ln_subexp_log2(bits, 1.0 / 3.0, (64.0 / 9.0) ** (1.0 / 3.0))
            shor_c = 3.0 * math.log2(max(8.0, bits)) + 4.0

            classical_map = {
                "trial": trial_c,
                "fermat": fermat_c,
                "rho": rho_c,
                "ecm": ecm_c,
                "qs": qs_c,
                "gnfs": gnfs_c,
            }
            best_algo = min(classical_map, key=classical_map.get)  # type: ignore[arg-type]
            best_cost = classical_map[best_algo]
            row.append({
                "bits": bits,
                "vuln": round(v, 2),
                "best_algo": best_algo,
                "best_log2_ops": round(best_cost, 2),
                "gnfs_log2_ops": round(gnfs_c, 2),
                "qs_log2_ops": round(qs_c, 2),
                "ecm_log2_ops": round(ecm_c, 2),
                "rho_log2_ops": round(rho_c, 2),
                "shor_log2_ops": round(shor_c, 2),
            })
        surface_mesh.append(row)

    # Pure theoretical asymptotic curves over bit-length for balanced RSA (v = 0)
    curves = {
        "bits": bit_grid,
        "trial": [round(b * 0.5, 2) for b in bit_grid],
        "rho": [round(b * 0.25, 2) for b in bit_grid],
        "ecm": [round(_ln_subexp_log2(b * 0.5, 0.5, math.sqrt(2.0)), 2) for b in bit_grid],
        "qs": [round(_ln_subexp_log2(b, 0.5, 1.0), 2) for b in bit_grid],
        "gnfs": [round(_ln_subexp_log2(b, 1.0 / 3.0, (64.0 / 9.0) ** (1.0 / 3.0)), 2) for b in bit_grid],
        "shor": [round(3.0 * math.log2(b) + 4.0, 2) for b in bit_grid],
    }

    measured_points: list[dict[str, Any]] = []
    if run_live_benchmarks:
        # Run a quick real-time structural probe across 4 key structures to overlay genuine measurements!
        probes = [
            (28, "balanced", "rho", 0.0),
            (36, "balanced", "rho", 0.0),
            (40, "balanced", "qs", 0.0),
            (64, "close", "fermat", 0.92),
            (96, "close", "fermat", 0.95),
            (64, "smooth_minus", "pminus1", 0.85),
            (80, "smooth_minus", "pminus1", 0.88),
            (64, "small", "ecm", 0.72),
            (80, "small", "rho", 0.74),
        ]
        for b_len, prof, algo, v_pos in probes:
            sample = generate_semiprime(b_len, prof, seed=42)
            res = execute_factorization(sample["n"], algo, time_limit=0.8, max_ops=80_000, seed=42)
            ops = max(1, res["metrics"]["total_ops"])
            measured_points.append({
                "bits": b_len,
                "profile": prof,
                "algorithm": algo,
                "vuln": v_pos,
                "status": res["status"],
                "ops": ops,
                "log2_ops": round(math.log2(ops), 2),
                "elapsed_ms": res["metrics"]["elapsed_ms"],
                "n": sample["n"],
            })

    return {
        "bit_grid": bit_grid,
        "vuln_steps": vuln_steps,
        "surface_mesh": surface_mesh,
        "curves": curves,
        "measured_points": measured_points,
        "milestones": [
            {"label": "RSA-250 (829 bit, 2020 GNFS 世界纪录)", "bits": 829, "log2_ops": round(_ln_subexp_log2(829, 1/3, (64/9)**(1/3)), 1)},
            {"label": "RSA-1024 (已淘汰边界)", "bits": 1024, "log2_ops": round(_ln_subexp_log2(1024, 1/3, (64/9)**(1/3)), 1)},
            {"label": "RSA-2048 (现行安全标准 ~112-bit 经典安全)", "bits": 2048, "log2_ops": round(_ln_subexp_log2(2048, 1/3, (64/9)**(1/3)), 1)},
        ],
    }


# ---------------------------------------------------------------------------
# Curated 6-Act Guided Defense Tour Presets (Guaranteed fast & visually dazzling)
# ---------------------------------------------------------------------------
DEFENSE_ACTS: list[dict[str, Any]] = [
    {
        "act": 1,
        "id": "rho_torus",
        "tab": "theater",
        "algorithm": "rho",
        "title": "第一幕 · Pollard ρ：3D CRT 环面与模 p 碰撞",
        "tagline": "对比仅模 N 视角与 CRT 事后投影视角，观察序列在模 p 下先行收口成环。",
        "narration": "切换『仅模 N 视角 ⇄ CRT 投影』，对比伪随机跳跃与环面经线对齐：当龟兔指针在模 p 处重合而模 q 仍相异时，gcd(|x−y|, N) = p 分离出素因子。",
        "params": {"brent": False, "batch": 8},
        "sample_spec": {"bits": 24, "profile": "visual_small", "seed": 42},
        "xray_default": True,
    },
    {
        "act": 2,
        "id": "ecm_fracture",
        "tab": "theater",
        "algorithm": "ecm",
        "title": "第二幕 · Lenstra ECM：双椭圆曲线与无穷远点",
        "tagline": "对比失败曲线与命中曲线的群阶因子分解，观察求逆失败如何给出素因子。",
        "narration": "在命中曲线上，光滑群阶使标量乘率先到达无穷远点 𝒪，另一侧有限域仍停留在有限点，导致斜率分母在模 N 下不可逆并暴露公因子。",
        "sample_spec": {"bits": 22, "profile": "visual_small", "seed": 17},
        "params": {"B1": 60, "curves": 20},
        "xray_default": True,
    },
    {
        "act": 3,
        "id": "qs_alchemy",
        "tab": "theater",
        "algorithm": "qs",
        "title": "第三幕 · 二次筛法 QS：抛物线筛分与 GF(2) 消元",
        "tagline": "从 Q(x)=x²−N 中筛选 B-光滑关系，通过模 2 高斯消元构造平方同余。",
        "narration": "上区展示因子基素数逐波削减 log₂Q(x) 筛选光滑关系；下区展示奇偶矩阵异或消元得出零向量，合成 X² ≡ Y² (mod N) 完成分解。",
        "sample_spec": {"bits": 26, "profile": "balanced", "seed": 9},
        "params": {"B": 75, "interval": 140},
        "xray_default": True,
    },
    {
        "act": 4,
        "id": "rsa_sandbox",
        "tab": "sandbox",
        "submode": "batch_gcd",
        "title": "第四幕 · RSA 攻击示例：Batch GCD 与 Wiener 攻击",
        "tagline": "对自定义明文执行真实 RSA 加密，演示共享素数批量检测与连分数私钥还原。",
        "narration": "展示乘积树与余数树如何定位共享素数公钥，以及连分数渐近逼近如何还原小私钥 d，并现场核验解密后的明文。",
        "xray_default": True,
    },
    {
        "act": 5,
        "id": "arena_3d",
        "tab": "arena",
        "title": "第五幕 · 多算法并发对照与 3D 复杂度相空间",
        "tagline": "同一样本并发评测七种算法，在三维曲面中观察位宽与密钥结构对分解代价的影响。",
        "narration": "左侧实时对比七种算法的算术操作与耗时；右侧三维曲面展示不同缺陷落入的算法优势区，并可叠加本机实测样本与 Shor 量子平面。",
        "sample_spec": {"bits": 48, "profile": "close", "seed": 42},
        "xray_default": False,
    },
    {
        "act": 6,
        "id": "shor_quantum",
        "tab": "shor",
        "title": "第六幕 · Shor 算法：QFT 相量叠加与周期提取",
        "tagline": "对比经典亚指数壁垒与量子傅里叶变换的周期发现机制。",
        "narration": "移动频率探针 k 观察复平面首尾相接的相量累加路径：非周期处首尾回绕相消，周期频率处同向叠加形成主峰，经连分数提取周期 r。",
        "shor_params": {"n": 21, "a": 2},
        "xray_default": False,
    },
]


def get_defense_acts() -> list[dict[str, Any]]:
    """Return curated defense acts with deterministically generated real semiprimes."""
    out = []
    for act in DEFENSE_ACTS:
        item = dict(act)
        spec = act.get("sample_spec")
        if spec:
            sample = generate_semiprime(spec["bits"], spec["profile"], spec["seed"])
            item["sample"] = sample
        out.append(item)
    return out

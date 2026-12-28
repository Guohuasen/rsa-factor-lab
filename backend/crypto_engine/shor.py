"""Exact Shor's Algorithm QFT Period-Finding Engine (Quantum Epilogue).

Computes exact modular exponentiation sequences f(x) = a^x mod N, exact
post-measurement periodic state |x0 + j*r>, exact Discrete Quantum Fourier
Transform amplitudes alpha_k and probabilities P(k) = |alpha_k|^2, plus exact
continued-fraction period extraction and factor recovery gcd(a^(r/2) +- 1, N).
"""
from __future__ import annotations

import cmath
import math
from typing import Any

from .primes import is_prime


def _cf_period_candidates(k: int, q_size: int, n: int) -> list[dict[str, Any]]:
    """Run continued fractions on k / Q to extract period candidates r < N."""
    if k == 0:
        return []
    num, den = k, q_size
    h_prev, h = 0, 1
    k_prev, d = 1, 0
    out: list[dict[str, Any]] = []
    while den > 0:
        q_cf, rem = divmod(num, den)
        num, den = den, rem
        h_prev, h = h, q_cf * h + h_prev
        k_prev, d = d, q_cf * d + k_prev
        if d > 0 and d < n:
            out.append({"s": h, "r_candidate": d, "approx": round(h / d, 5)})
        if d >= n:
            break
    return out


def run_shor_simulation(n: int = 15, a: int = 7, q_bits: int | None = None, x0: int = 0) -> dict[str, Any]:
    """Run exact mathematical Shor period-finding simulation for teaching semiprimes."""
    n = int(n)
    a = int(a)
    if n < 15 or n > 511 or n % 2 == 0 or is_prime(n):
        raise ValueError("教学量子模拟请选择 15 到 511 之间的奇合数（如 15, 21, 33, 35, 55, 77, 91, 143）")
    if a <= 1 or a >= n:
        raise ValueError("底数 a 需满足 1 < a < N")

    g0 = math.gcd(a, n)
    if g0 > 1:
        return {
            "n": n,
            "a": a,
            "lucky_gcd": g0,
            "factors": sorted([g0, n // g0]),
            "message": f"直接命中 gcd({a}, {n}) = {g0}，无需量子周期查找！请换一个与 N 互素的底数 a。",
        }

    # Exact period r of f(x) = a^x mod N
    seq_period: list[int] = []
    val = 1
    r = 0
    for step in range(1, n + 1):
        seq_period.append(val)
        val = (val * a) % n
        if val == 1:
            r = step
            break

    # Choose Q = 2^m register size for crisp exact QFT spectrum (64..256 bins)
    if q_bits is None:
        m = max(6, min(8, (2 * n.bit_length())))
    else:
        m = max(5, min(9, int(q_bits)))
    q_size = 1 << m

    # Full modular exponentiation table for x = 0..Q-1
    fx_values = [pow(a, x, n) for x in range(q_size)]
    x0 = int(x0) % r
    y_measured = pow(a, x0, n)

    # Post-measurement periodic superposition positions: x = x0 + j*r < Q
    collapsed_xs = list(range(x0, q_size, r))
    m_count = len(collapsed_xs)

    # Exact QFT amplitudes alpha_k = (1 / sqrt(Q * M)) * sum_{x in collapsed_xs} exp(2*pi*i * x * k / Q)
    norm = 1.0 / math.sqrt(q_size * m_count)
    spectrum: list[dict[str, Any]] = []
    top_peaks: list[dict[str, Any]] = []
    two_pi_over_q = 2.0 * math.pi / q_size

    for k in range(q_size):
        amp = 0j
        for x in collapsed_xs:
            amp += cmath.rect(1.0, two_pi_over_q * x * k)
        amp *= norm
        prob = (amp.real * amp.real) + (amp.imag * amp.imag)
        phase = math.atan2(amp.imag, amp.real)
        item = {
            "k": k,
            "prob": round(prob, 6),
            "re": round(amp.real, 5),
            "im": round(amp.imag, 5),
            "phase": round(phase, 4),
            "is_peak": prob > (0.35 / r),
        }
        spectrum.append(item)
        if k > 0 and prob > (0.35 / r):
            top_peaks.append({
                "k": k,
                "prob": round(prob, 5),
                "k_over_q": round(k / q_size, 5),
                "cf_candidates": _cf_period_candidates(k, q_size, n),
            })

    top_peaks.sort(key=lambda item: item["prob"], reverse=True)

    # Classical post-processing from period r
    r_even = (r % 2 == 0)
    half_pow = pow(a, r // 2, n) if r_even else None
    nontrivial = r_even and (half_pow != n - 1) and (half_pow != 1)
    f1 = math.gcd(half_pow - 1, n) if nontrivial and half_pow is not None else None
    f2 = math.gcd(half_pow + 1, n) if nontrivial and half_pow is not None else None
    factors = sorted([f for f in (f1, f2) if f and 1 < f < n])

    # Precompute coprime bases a that yield even period r and nontrivial square roots
    def _order_mod(base: int, mod: int) -> int:
        cur = 1
        for step_i in range(1, mod + 1):
            cur = (cur * base) % mod
            if cur == 1:
                return step_i
        return 0

    factoring_bases: list[int] = []
    coprime_fallback: list[int] = []
    for cand in range(2, min(n, 64)):
        if math.gcd(cand, n) == 1:
            coprime_fallback.append(cand)
            rc = _order_mod(cand, n)
            if rc > 0 and rc % 2 == 0:
                hp = pow(cand, rc // 2, n)
                if hp not in (1, n - 1):
                    g1 = math.gcd(hp - 1, n)
                    g2 = math.gcd(hp + 1, n)
                    if (1 < g1 < n) or (1 < g2 < n):
                        factoring_bases.append(cand)
        if len(factoring_bases) >= 10:
            break
    good_bases = factoring_bases if factoring_bases else coprime_fallback[:10]

    return {
        "n": n,
        "a": a,
        "q_bits": m,
        "q_size": q_size,
        "period_r": r,
        "x0": x0,
        "y_measured": y_measured,
        "collapsed_xs": collapsed_xs,
        "fx_preview": fx_values[:min(96, q_size)],
        "spectrum": spectrum,
        "top_peaks": top_peaks[:8],
        "r_even": r_even,
        "a_half_mod_n": half_pow,
        "nontrivial_root": nontrivial,
        "factors": factors,
        "success": len(factors) == 2 and factors[0] * factors[1] == n,
        "good_bases": good_bases,
    }

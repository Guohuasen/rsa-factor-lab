"""Prime generation, primality testing, and structured semiprime synthesis.

Supports deterministic Miller-Rabin (< 2^64) and 24-round Miller-Rabin (>= 2^64),
plus 6 pedagogically distinct RSA semiprime profiles so every factorization
algorithm's mathematical sweet spot and blind spot can be studied cleanly.
"""
from __future__ import annotations

import math
import random
from typing import Any


def primes_up_to(limit: int) -> list[int]:
    limit = int(limit)
    if limit < 2:
        return []
    sieve = bytearray(b"\x01") * (limit + 1)
    sieve[:2] = b"\x00\x00"
    for p in range(2, math.isqrt(limit) + 1):
        if sieve[p]:
            start = p * p
            sieve[start:limit + 1:p] = b"\x00" * ((limit - start) // p + 1)
    return [i for i, v in enumerate(sieve) if v]


def is_prime(n: int, seed: int = 42) -> bool:
    n = int(n)
    if n < 2:
        return False
    for p in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37):
        if n % p == 0:
            return n == p
    d = n - 1
    s = 0
    while d % 2 == 0:
        d //= 2
        s += 1
    if n < 2**64:
        bases = (2, 325, 9375, 28178, 450775, 9780504, 1795265022)
    else:
        rng = random.Random(int(seed) ^ n)
        bases = tuple(rng.randrange(2, n - 1) for _ in range(24))
    for base in bases:
        a = base % n
        if a < 2:
            continue
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = (x * x) % n
            if x == n - 1:
                break
        else:
            return False
    return True


def small_factorize(m: int, bound: int = 100_000) -> tuple[list[tuple[int, int]], int]:
    """Factor out prime powers up to `bound` for pedagogical analysis (e.g. p-1, p+1, #E(F_p))."""
    m = abs(int(m))
    if m <= 1:
        return [], m
    factors: list[tuple[int, int]] = []
    d = 2
    while d * d <= m and d <= bound:
        if m % d == 0:
            exp = 0
            while m % d == 0:
                m //= d
                exp += 1
            factors.append((d, exp))
        d = 3 if d == 2 else d + 2
    if m > 1 and is_prime(m):
        factors.append((m, 1))
        m = 1
    return factors, m


def _random_prime(bits: int, rng: random.Random) -> int:
    bits = max(3, int(bits))
    while True:
        cand = rng.getrandbits(bits) | (1 << (bits - 1)) | 1
        if is_prime(cand):
            return cand


def _next_prime(n: int) -> int:
    n = max(3, int(n) | 1)
    while not is_prime(n):
        n += 2
    return n


def _smooth_shifted_prime(bits: int, shift: int, rng: random.Random, max_prime: int = 67, max_power: int = 400) -> int:
    """Generate a prime p of `bits` bits such that p + shift (shift = -1 or +1) is B-smooth."""
    small = primes_up_to(max_prime)
    if bits < 9:
        for _ in range(5000):
            p = _random_prime(bits, rng)
            facs, rem = small_factorize(p + shift, max_prime)
            if rem == 1 and all(pr <= max_prime for pr, _ in facs):
                return p
        return _random_prime(bits, rng)

    for _ in range(30_000):
        val = 2
        powers = {2: 2}
        while val.bit_length() < bits - 4:
            choices = [pr for pr in small if powers.get(pr, 1) * pr <= max_power]
            if not choices:
                break
            pr = rng.choice(choices)
            val *= pr
            powers[pr] = powers.get(pr, 1) * pr
        while val.bit_length() < bits:
            choices = [pr for pr in (2, 2, 3, 5) if powers.get(pr, 1) * pr <= max_power]
            if not choices:
                break
            pr = rng.choice(choices)
            val *= pr
            powers[pr] = powers.get(pr, 1) * pr
        candidate = val - shift  # if shift == -1, p = val + 1 so p-1 = val; if shift == +1, p = val - 1 so p+1 = val
        if candidate > 3 and candidate.bit_length() == bits and is_prime(candidate):
            return candidate
    raise RuntimeError(f"无法生成 {bits} 位 (p{'+' if shift > 0 else '-'}1) 光滑素数")


def generate_semiprime(bits: int, profile: str = "balanced", seed: int = 42) -> dict[str, Any]:
    """Generate a reproducible semiprime with structural metadata."""
    bits, seed = int(bits), int(seed)
    if not 12 <= bits <= 256:
        raise ValueError("位宽需在 12 到 256 bit 之间")
    valid = {"balanced", "close", "small", "smooth_minus", "smooth_plus", "visual_small"}
    if profile not in valid:
        raise ValueError(f"不支持的样本结构: {profile}")

    rng = random.Random(seed)
    if profile == "visual_small":
        # Crisp small-to-medium teaching semiprimes ideal for full CRT lattice/curve inspection
        bits = min(max(bits, 14), 28)

    for _ in range(30_000):
        if profile == "close":
            lower = math.isqrt(1 << (bits - 1)) + 1
            upper = math.isqrt((1 << bits) - 1)
            span = max(4, upper - lower)
            # Scale prime gap to ~11..17 * N^(1/4) when bit width allows, clamped safely for small bits (12..22b)
            fourth_root = max(2, math.isqrt(lower))
            gap_cap = max(4, span // 2)
            max_gap = min(gap_cap, max(6, 17 * fourth_root))
            min_gap = min(max(2, max_gap // 2), max(2, 11 * fourth_root))
            if max_gap <= min_gap:
                max_gap = min_gap + 2
            p_hi = max(lower + 2, upper - max_gap)
            p_lo = lower if p_hi > lower + 1 else max(3, lower - gap_cap // 2)
            p = _next_prime(rng.randrange(p_lo, max(p_lo + 2, p_hi)))
            q = _next_prime(p + rng.randrange(min_gap, max_gap + 1))
        elif profile == "small":
            pbits = max(6, min(18, bits // 3))
            qbits = bits - pbits
            p = _random_prime(pbits, rng)
            q = _random_prime(qbits, rng)
        elif profile == "smooth_minus":
            pbits = max(10, min(64, bits // 2))
            qbits = bits - pbits
            p = _smooth_shifted_prime(pbits, -1, rng)
            q = _random_prime(qbits, rng)
        elif profile == "smooth_plus":
            pbits = max(10, min(64, bits // 2))
            qbits = bits - pbits
            p = _smooth_shifted_prime(pbits, +1, rng)
            q = _random_prime(qbits, rng)
        else:  # balanced or visual_small
            pbits = bits // 2
            qbits = bits - pbits
            p = _random_prime(pbits, rng)
            q = _random_prime(qbits, rng)

        n = p * q
        if p != q and n.bit_length() == bits:
            if profile not in ("smooth_minus", "smooth_plus"):
                p, q = sorted((p, q))
            p_minus_facs, p_minus_rem = small_factorize(p - 1, 2000)
            p_plus_facs, p_plus_rem = small_factorize(p + 1, 2000)
            return {
                "n": str(n),
                "p": str(p),
                "q": str(q),
                "bits": bits,
                "p_bits": p.bit_length(),
                "q_bits": q.bit_length(),
                "gap": str(abs(q - p)),
                "gap_bits": abs(q - p).bit_length(),
                "profile": profile,
                "seed": seed,
                "p_minus_1_factors": [[pr, ex] for pr, ex in p_minus_facs],
                "p_minus_1_smooth": p_minus_rem == 1,
                "p_plus_1_factors": [[pr, ex] for pr, ex in p_plus_facs],
                "p_plus_1_smooth": p_plus_rem == 1,
            }
    raise RuntimeError("未能生成满足指定位宽与结构的半素数，请尝试更改种子或位宽")


def ratio_float(value: int, modulus: int) -> float:
    """Convert arbitrary-precision (value % modulus) / modulus safely to [0, 1) float."""
    if modulus <= 0:
        return 0.0
    v = value % modulus
    # Scale down cleanly if modulus exceeds IEEE-754 float range (~10^308)
    shift = max(0, modulus.bit_length() - 53)
    if shift > 0:
        return (v >> shift) / max(1, (modulus >> shift))
    return v / modulus

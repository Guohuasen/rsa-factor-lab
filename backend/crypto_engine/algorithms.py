"""Seven deeply instrumented classical integer factorization engines.

Every algorithm runs genuine big-integer arithmetic through ArithmeticMeter
without ever accessing p or q during execution. After execution (when factors
are discovered, or for a teaching sample with known factors), a strictly
separate CRT X-Ray post-processor projects the recorded execution trace onto
Z/pZ x Z/qZ to reveal the hidden algebraic geometry behind each algorithm.
"""
from __future__ import annotations

import math
from typing import Any, Callable

from .primes import is_prime, primes_up_to, ratio_float, small_factorize
from .telemetry import ArithmeticMeter, BudgetExceeded


def _param(params: dict[str, Any], key: str, default: int, lo: int = 1, hi: int = 200_000) -> int:
    try:
        return max(lo, min(hi, int(params.get(key, default))))
    except (TypeError, ValueError):
        return default


def _prime_powers(bound: int):
    for p in primes_up_to(bound):
        pw = p
        while pw * p <= bound:
            pw *= p
        yield p, pw


def _legendre(a: int, p: int) -> int:
    """Legendre symbol (a/p) for odd prime p."""
    if p == 2:
        return a & 1
    r = pow(a % p, (p - 1) // 2, p)
    return -1 if r == p - 1 else r


def _tonelli_shanks(meter: ArithmeticMeter, n: int, p: int) -> int | None:
    v = meter.mod(n, p)
    if v == 0:
        return 0
    if p == 2:
        return v
    if meter.powmod(v, (p - 1) // 2, p) != 1:
        return None
    if p % 4 == 3:
        return meter.powmod(v, (p + 1) // 4, p)
    q, s = p - 1, 0
    while q % 2 == 0:
        q //= 2
        s += 1
    z = 2
    while meter.powmod(z, (p - 1) // 2, p) != p - 1:
        z += 1
    c = meter.powmod(z, q, p)
    r = meter.powmod(v, (q + 1) // 2, p)
    t = meter.powmod(v, q, p)
    m = s
    while t != 1:
        i, sq = 0, t
        while sq != 1 and i < m:
            sq = meter.sqrmod(sq, p)
            i += 1
        if i == m:
            return None
        b = meter.powmod(c, 1 << (m - i - 1), p)
        r = meter.mulmod(r, b, p)
        c = meter.sqrmod(b, p)
        t = meter.mulmod(t, c, p)
        m = i
    return r


def _merge_step_samples(
    samples: list[dict[str, Any]],
    tail_buf: list[dict[str, Any]],
    limit: int = 360,
) -> list[dict[str, Any]]:
    """Combine uniformly downsampled full-run frames with the final approach tail (for Trial / Fermat)."""
    by_step: dict[int, dict[str, Any]] = {}
    for rec in samples:
        by_step[rec["step"]] = rec
    for rec in tail_buf:
        by_step[rec["step"]] = rec
    merged = sorted(by_step.values(), key=lambda r: r["step"])
    if len(merged) > limit:
        tail_keep = min(32, len(merged) // 3)
        head_pool = merged[:-tail_keep]
        target_head = max(1, limit - tail_keep)
        if len(head_pool) > target_head:
            picked = [head_pool[int(i * (len(head_pool) - 1) / max(1, target_head - 1))] for i in range(target_head)]
        else:
            picked = head_pool
        merged = picked + merged[-tail_keep:]
    return merged


# ---------------------------------------------------------------------------
# 1. Trial Division
# ---------------------------------------------------------------------------
def _run_trial(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    steps: list[dict[str, Any]] = []
    if n > 2 and meter.mod(n, 2) == 0:
        steps.append({"step": 1, "divisor": "2", "remainder": "0", "norm_rem": 0.0, "hit": True, "op_id": meter.total_ops})
        return 2, {"steps": steps, "total_iterations": 1, "sqrt_n": str(meter.isqrt(n)), "trivial_reason": "even"}

    bound = meter.isqrt(n)
    d = 3
    it = 0
    stride = 1
    sample_tick = 0
    tail_buf: list[dict[str, Any]] = []
    found: int | None = None
    try:
        while d <= bound:
            rem = meter.mod(n, d)
            it += 1
            sample_tick += 1
            rec = {
                "step": it,
                "divisor": str(d),
                "remainder": str(rem),
                "norm_rem": round(rem / d, 5) if d > 0 else 0.0,
                "hit": rem == 0,
                "op_id": meter.total_ops,
            }
            if rem == 0 or sample_tick % stride == 0:
                steps.append(rec)
                if len(steps) >= 560:
                    kept = steps[::2]
                    if kept[-1] is not steps[-1]:
                        kept.append(steps[-1])
                    steps[:] = kept
                    stride *= 2
            tail_buf.append(rec)
            if len(tail_buf) > 36:
                tail_buf.pop(0)
            if rem == 0:
                found = d
                break
            d = meter.add(d, 2)
    except BudgetExceeded as exc:
        merged = _merge_step_samples(steps, tail_buf)
        setattr(exc, "partial_viz", {"steps": merged, "total_iterations": it, "sqrt_n": str(bound)})
        raise

    merged = _merge_step_samples(steps, tail_buf)
    return found, {"steps": merged, "total_iterations": it, "sqrt_n": str(bound)}


# ---------------------------------------------------------------------------
# 2. Fermat's Difference of Squares
# ---------------------------------------------------------------------------
def _run_fermat(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"steps": [], "sqrt_n": str(meter.isqrt(n)), "trivial_even": True, "trivial_reason": "even"}
    root = meter.isqrt(n)
    a0 = root if meter.sqr(root) == n else meter.add(root, 1)
    a = a0
    steps: list[dict[str, Any]] = []
    tail_buf: list[dict[str, Any]] = []
    stride = 1
    sample_tick = 0
    found: int | None = None
    it = 0
    try:
        while True:
            delta = meter.sub(meter.sqr(a), n)
            b = meter.isqrt(delta)
            b_sq = meter.sqr(b)
            is_sq = b_sq == delta
            residual = delta - b_sq
            # Fractional part of sqrt(delta) shows how close delta is to a perfect square
            frac = (residual / max(1, 2 * b + 1)) if delta > 0 else 0.0
            rec = {
                "step": it,
                "a": str(a),
                "a_offset": it,
                "delta": str(delta),
                "b": str(b),
                "residual": str(residual),
                "sqrt_frac": round(min(1.0, max(0.0, frac)), 5),
                "is_square": is_sq,
                "op_id": meter.total_ops,
            }
            sample_tick += 1
            if is_sq or sample_tick % stride == 0:
                steps.append(rec)
                if len(steps) >= 560:
                    kept = steps[::2]
                    if kept[-1] is not steps[-1]:
                        kept.append(steps[-1])
                    steps[:] = kept
                    stride *= 2
            tail_buf.append(rec)
            if len(tail_buf) > 36:
                tail_buf.pop(0)
            if is_sq:
                p_cand = meter.sub(a, b)
                if 1 < p_cand < n:
                    found = p_cand
                break
            a = meter.add(a, 1)
            it += 1
            meter.check()
    except BudgetExceeded as exc:
        merged = _merge_step_samples(steps, tail_buf)
        final_step = merged[-1] if merged else None
        setattr(exc, "partial_viz", {
            "sqrt_n": str(a0),
            "steps": merged,
            "total_iterations": it + 1,
            "final_a": final_step["a"] if final_step else str(a),
            "final_b": final_step["b"] if final_step else "0",
        })
        raise

    merged = _merge_step_samples(steps, tail_buf)
    final_step = merged[-1] if merged else None
    return found, {
        "sqrt_n": str(a0),
        "steps": merged,
        "total_iterations": it + 1,
        "final_a": final_step["a"] if final_step else str(a),
        "final_b": final_step["b"] if final_step else "0",
    }


def _merge_rho_samples(
    samples: list[dict[str, Any]],
    tail_buf: list[dict[str, Any]],
    limit: int = 360,
) -> list[dict[str, Any]]:
    """Combine uniformly downsampled full-run frames with the final approach tail, re-indexing step 1..K."""
    by_iter: dict[tuple[int, int, str], dict[str, Any]] = {}
    for rec in samples:
        by_iter[(rec["iter"], rec.get("y_iter", rec["iter"]), rec["phase"])] = rec
    for rec in tail_buf:
        by_iter[(rec["iter"], rec.get("y_iter", rec["iter"]), rec["phase"])] = rec
    merged = sorted(by_iter.values(), key=lambda r: (r["iter"], r.get("y_iter", r["iter"])))
    if len(merged) > limit:
        # Keep head + evenly spaced middle + intact final 32 frames approaching collision
        tail_keep = min(32, len(merged) // 3)
        head_pool = merged[:-tail_keep]
        target_head = max(1, limit - tail_keep)
        if len(head_pool) > target_head:
            picked = [head_pool[int(i * (len(head_pool) - 1) / max(1, target_head - 1))] for i in range(target_head)]
        else:
            picked = head_pool
        merged = picked + merged[-tail_keep:]
    for idx, rec in enumerate(merged, start=1):
        rec["step"] = idx
    return merged


# ---------------------------------------------------------------------------
# 3. Pollard's Rho (Floyd & Brent)
# ---------------------------------------------------------------------------
def _run_rho(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"variant": "even", "trivial_reason": "even", "attempts": [], "steps": []}

    use_brent = bool(params.get("brent", True))
    batch = _param(params, "batch", 16, 1, 256)
    retries = _param(params, "retries", 10, 1, 50)
    max_iters = _param(params, "iterations", 500_000, 50, 5_000_000)

    attempts_meta: list[dict[str, Any]] = []
    winning_steps: list[dict[str, Any]] = []
    last_steps: list[dict[str, Any]] = []
    active_steps: list[dict[str, Any]] = []
    active_tail: list[dict[str, Any]] = []
    found: int | None = None
    winning_attempt = 1

    try:
        for attempt in range(1, retries + 1):
            y0 = meter.rng.randrange(1, n)
            c = meter.rng.randrange(1, n)
            if c == n - 2:
                c = 1
            it = 0
            steps: list[dict[str, Any]] = []
            tail_buf: list[dict[str, Any]] = []
            active_steps = steps
            active_tail = tail_buf
            stride = 1
            sample_tick = 0
            raw_x_seq: list[int] = [y0]
            attempts_meta.append({"attempt": attempt, "c": str(c), "seed_point": str(y0)})

            def record_step(rec: dict[str, Any], force: bool = False) -> None:
                nonlocal stride, sample_tick
                sample_tick += 1
                if force or sample_tick % stride == 0:
                    steps.append(rec)
                    if len(steps) >= 640:
                        # Halve uniformly so samples span the entire trajectory from iter 1 to end
                        kept = steps[::2]
                        if kept[-1] is not steps[-1]:
                            kept.append(steps[-1])
                        steps[:] = kept
                        stride *= 2
                tail_buf.append(rec)
                if len(tail_buf) > 36:
                    tail_buf.pop(0)

            def f(val: int) -> int:
                nonlocal it
                it += 1
                nxt = meter.mod(meter.add(meter.sqrmod(val), c))
                if len(raw_x_seq) < 420:
                    raw_x_seq.append(nxt)
                return nxt

            if not use_brent:
                x = y0
                y = y0
                x_step = 0
                y_step = 0
                while it < max_iters:
                    x = f(x)
                    x_step += 1
                    y = f(f(y))
                    y_step += 2
                    diff = abs(meter.sub(x, y))
                    g = meter.gcd(diff)
                    record_step({
                        "step": 0,
                        "iter": it,
                        "x_iter": x_step,
                        "y_iter": y_step,
                        "attempt": attempt,
                        "phase": "floyd",
                        "x": str(x),
                        "y": str(y),
                        "x_norm": round(ratio_float(x, n), 6),
                        "y_norm": round(ratio_float(y, n), 6),
                        "g": str(g),
                        "op_id": meter.total_ops,
                    }, force=(g != 1))
                    if 1 < g < n:
                        found = g
                        winning_attempt = attempt
                        winning_steps = _merge_rho_samples(steps, tail_buf)
                        break
                    if g == n:
                        break
                last_steps = _merge_rho_samples(steps, tail_buf)
                if found:
                    break
            else:
                r, g = 1, 1
                x = ys = y = y0
                x_step = 0
                y_step = 0
                ys_step = 0
                while g == 1 and it < max_iters:
                    x = y
                    x_step = y_step
                    for adv_i in range(1, r + 1):
                        if it >= max_iters:
                            break
                        y = f(y)
                        y_step += 1
                        if adv_i == 1 or adv_i % batch == 0 or adv_i == r or (it <= 64 and it % 2 == 0):
                            record_step({
                                "step": 0,
                                "iter": it,
                                "x_iter": x_step,
                                "y_iter": y_step,
                                "attempt": attempt,
                                "phase": "advance",
                                "r": r,
                                "x": str(x),
                                "y": str(y),
                                "x_norm": round(ratio_float(x, n), 6),
                                "y_norm": round(ratio_float(y, n), 6),
                                "g": "1",
                                "op_id": meter.total_ops,
                            })
                    k = 0
                    while k < r and g == 1 and it < max_iters:
                        ys = y
                        ys_step = y_step
                        prod = 1
                        blk = min(batch, r - k)
                        for _ in range(blk):
                            y = f(y)
                            y_step += 1
                            diff = abs(meter.sub(x, y))
                            prod = meter.mulmod(prod, diff)
                        g = meter.gcd(prod)
                        if 1 < g < n:
                            # Locate the exact step inside this <=16-step batch where gcd(|x - y_k|, n) hits
                            y_exact = ys
                            y_exact_step = ys_step
                            for _ in range(blk):
                                y_exact = (y_exact * y_exact + c) % n
                                y_exact_step += 1
                                g_step = math.gcd(abs(x - y_exact), n)
                                if 1 < g_step < n:
                                    y = y_exact
                                    y_step = y_exact_step
                                    g = g_step
                                    break
                        record_step({
                            "step": 0,
                            "iter": it,
                            "x_iter": x_step,
                            "y_iter": y_step,
                            "attempt": attempt,
                            "phase": "batch",
                            "r": r,
                            "batch": blk,
                            "x": str(x),
                            "y": str(y),
                            "x_norm": round(ratio_float(x, n), 6),
                            "y_norm": round(ratio_float(y, n), 6),
                            "g": str(g),
                            "op_id": meter.total_ops,
                        }, force=(g != 1))
                        k += blk
                    r *= 2
                if g == n:
                    while it < max_iters:
                        ys = f(ys)
                        ys_step += 1
                        g = meter.gcd(abs(meter.sub(x, ys)))
                        record_step({
                            "step": 0,
                            "iter": it,
                            "x_iter": x_step,
                            "y_iter": ys_step,
                            "attempt": attempt,
                            "phase": "backtrack",
                            "r": r,
                            "x": str(x),
                            "y": str(ys),
                            "x_norm": round(ratio_float(x, n), 6),
                            "y_norm": round(ratio_float(ys, n), 6),
                            "g": str(g),
                            "op_id": meter.total_ops,
                        }, force=True)
                        if g > 1:
                            break
                last_steps = _merge_rho_samples(steps, tail_buf)
                if 1 < g < n:
                    found = g
                    winning_attempt = attempt
                    winning_steps = last_steps
                    break
    except BudgetExceeded as exc:
        chosen_steps = winning_steps or _merge_rho_samples(active_steps, active_tail) or last_steps
        chosen_meta = attempts_meta[-1] if attempts_meta else {"attempt": 1, "c": "1", "seed_point": "2"}
        setattr(exc, "partial_viz", {
            "variant": "Brent" if use_brent else "Floyd",
            "batch": batch,
            "attempts": attempts_meta,
            "active_attempt": chosen_meta,
            "steps": chosen_steps,
        })
        raise

    chosen_steps = winning_steps if winning_steps else last_steps
    chosen_meta = attempts_meta[winning_attempt - 1] if attempts_meta else {"attempt": 1, "c": "1", "seed_point": "2"}
    return found, {
        "variant": "Brent" if use_brent else "Floyd",
        "batch": batch,
        "attempts": attempts_meta,
        "active_attempt": chosen_meta,
        "steps": chosen_steps,
    }


def _enrich_rho_crt(viz: dict[str, Any], p: int, q: int) -> None:
    """Project Pollard rho iterates onto Z/pZ x Z/qZ and build exact rho functional graph."""
    steps = viz.get("steps", [])
    for s in steps:
        xv = int(s["x"])
        yv = int(s["y"])
        xp, xq = xv % p, xv % q
        yp, yq = yv % p, yv % q
        s["crt"] = {
            "xp": str(xp),
            "xq": str(xq),
            "yp": str(yp),
            "yq": str(yq),
            "tx_p": round(ratio_float(xp, p), 6),
            "tx_q": round(ratio_float(xq, q), 6),
            "ty_p": round(ratio_float(yp, p), 6),
            "ty_q": round(ratio_float(yq, q), 6),
            "collided_p": xp == yp,
            "collided_q": xq == yq,
        }

    meta = viz.get("active_attempt")
    if not meta:
        return
    c_mod_p = int(meta["c"]) % p
    u0 = int(meta["seed_point"]) % p
    u = u0
    seen: dict[int, int] = {}
    nodes: list[str] = []
    tail_len: int | None = 0
    cycle_len: int | None = 0
    truncated = False
    large_cycle = False
    checked_steps = 0
    max_graph_nodes = 480
    while u not in seen and len(nodes) < max_graph_nodes:
        seen[u] = len(nodes)
        nodes.append(str(u))
        u = (u * u + c_mod_p) % p
    if u in seen:
        tail_len = seen[u]
        cycle_len = len(nodes) - tail_len
        checked_steps = len(nodes)
    else:
        # Cycle length > 480: measure exact true (mu, lambda) in O(1) memory via Brent's cycle detector!
        max_brent = 260_000
        power = 1
        lam = 1
        tort = u0
        hare = (u0 * u0 + c_mod_p) % p
        steps_done = 1
        while tort != hare and steps_done < max_brent:
            if power == lam:
                tort = hare
                power <<= 1
                lam = 0
            hare = (hare * hare + c_mod_p) % p
            lam += 1
            steps_done += 1
        checked_steps = steps_done
        if tort == hare:
            # Find exact tail length mu
            mu = 0
            tort = u0
            hare = u0
            for _ in range(lam):
                hare = (hare * hare + c_mod_p) % p
            while tort != hare and mu < max_brent:
                tort = (tort * tort + c_mod_p) % p
                hare = (hare * hare + c_mod_p) % p
                mu += 1
            tail_len = mu
            cycle_len = lam
            large_cycle = True
            truncated = False
        else:
            truncated = True
            tail_len = None
            cycle_len = None

    # Also build first 60 steps in Z/qZ to show q has not closed into a small cycle yet
    c_mod_q = int(meta["c"]) % q
    vq = int(meta["seed_point"]) % q
    q_seen: dict[int, int] = {}
    q_nodes: list[str] = []
    q_closed = False
    for _ in range(min(max(len(nodes) + 12, 48), 200)):
        if vq in q_seen:
            q_closed = True
            break
        q_seen[vq] = len(q_nodes)
        q_nodes.append(str(vq))
        vq = (vq * vq + c_mod_q) % q

    collision_node = None
    for s in reversed(steps):
        if s.get("crt", {}).get("collided_p"):
            collision_node = s["crt"]["xp"]
            break

    viz["crt_rho_graph"] = {
        "p": str(p),
        "q": str(q),
        "c_mod_p": str(c_mod_p),
        "nodes_p": nodes,
        "tail_length": tail_len,
        "cycle_length": cycle_len,
        "large_cycle": large_cycle,
        "truncated": truncated,
        "checked_steps": checked_steps,
        "collision_node": collision_node,
        "q_steps_checked": len(q_nodes),
        "q_closed_within_window": q_closed,
    }


# ---------------------------------------------------------------------------
# 4. Pollard p - 1
# ---------------------------------------------------------------------------
def _run_pminus1(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"B1": 2, "trivial_reason": "even", "steps": []}

    bound = _param(params, "B1", 1200, 5, 50_000)
    retries = _param(params, "retries", 4, 1, 20)
    pp_list = list(_prime_powers(bound))
    steps: list[dict[str, Any]] = []
    active_attempt_steps: list[dict[str, Any]] = []
    found: int | None = None

    try:
        for attempt in range(1, retries + 1):
            base = 2 if attempt == 1 else meter.rng.randrange(2, n)
            g = meter.gcd(base)
            if 1 < g < n:
                hit_step = {
                    "step": 0,
                    "attempt": attempt,
                    "base": str(base),
                    "prime": 1,
                    "power": 1,
                    "value": str(base % n),
                    "val_norm": round(ratio_float(base, n), 6),
                    "g": str(g),
                    "op_id": meter.total_ops,
                }
                return g, {"B1": bound, "prime_count": len(pp_list), "steps": [hit_step], "trivial_reason": "base_gcd"}
            val = base % n
            steps_attempt: list[dict[str, Any]] = [{
                "step": 0,
                "attempt": attempt,
                "base": str(base),
                "prime": 1,
                "power": 1,
                "value": str(val),
                "val_norm": round(ratio_float(val, n), 6),
                "g": "1",
                "op_id": meter.total_ops,
            }]
            active_attempt_steps = steps_attempt
            for idx, (pr, pw) in enumerate(pp_list, start=1):
                val = meter.powmod(val, pw)
                g = meter.gcd(meter.sub(val, 1))
                if idx <= 90 or idx % 4 == 0 or g != 1:
                    steps_attempt.append({
                        "step": idx,
                        "attempt": attempt,
                        "base": str(base),
                        "prime": pr,
                        "power": pw,
                        "value": str(val),
                        "val_norm": round(ratio_float(val, n), 6),
                        "g": str(g),
                        "op_id": meter.total_ops,
                    })
                if 1 < g < n:
                    found = g
                    steps = steps_attempt
                    break
                if g == n:
                    steps = steps_attempt
                    break
                meter.check()
            if found:
                break
            steps = steps_attempt
    except BudgetExceeded as exc:
        setattr(exc, "partial_viz", {"B1": bound, "prime_count": len(pp_list), "steps": active_attempt_steps or steps})
        raise

    return found, {"B1": bound, "prime_count": len(pp_list), "steps": steps}


def _enrich_pminus1_crt(viz: dict[str, Any], p: int, q: int) -> None:
    """Track multiplicative group order collapse in (Z/pZ)* vs (Z/qZ)*."""
    pm1_factors, pm1_rem = small_factorize(p - 1, 50_000)
    qm1_factors, qm1_rem = small_factorize(q - 1, 50_000)
    remaining_p = p - 1
    remaining_q = q - 1
    log_p_init = math.log2(max(2, p - 1))
    log_q_init = math.log2(max(2, q - 1))

    for s in viz.get("steps", []):
        val = int(s["value"])
        pw = int(s["power"])
        if pw > 1:
            g_p = math.gcd(remaining_p, pw)
            remaining_p //= g_p
            g_q = math.gcd(remaining_q, pw)
            remaining_q //= g_q
        vp = val % p
        vq = val % q
        # Radial collapse: 1.0 = full group order remaining, 0.0 = collapsed to identity (1 mod p)
        rad_p = 0.0 if vp == 1 else (math.log2(max(1, remaining_p)) / log_p_init)
        rad_q = 0.0 if vq == 1 else (math.log2(max(1, remaining_q)) / log_q_init)
        s["crt"] = {
            "vp": str(vp),
            "vq": str(vq),
            "angle_p": round(ratio_float(vp, p), 6),
            "angle_q": round(ratio_float(vq, q), 6),
            "radius_p": round(max(0.0, min(1.0, rad_p)), 5),
            "radius_q": round(max(0.0, min(1.0, rad_q)), 5),
            "remaining_p_bits": remaining_p.bit_length() if remaining_p > 1 else 0,
            "remaining_q_bits": remaining_q.bit_length() if remaining_q > 1 else 0,
            "collapsed_p": vp == 1,
            "collapsed_q": vq == 1,
        }

    viz["crt_group"] = {
        "p": str(p),
        "q": str(q),
        "p_minus_1_factors": [[pr, ex] for pr, ex in pm1_factors],
        "p_minus_1_unfactored": str(pm1_rem),
        "q_minus_1_factors": [[pr, ex] for pr, ex in qm1_factors],
        "q_minus_1_unfactored": str(qm1_rem),
    }


# ---------------------------------------------------------------------------
# 5. Williams p + 1
# ---------------------------------------------------------------------------
def _lucas_v(meter: ArithmeticMeter, param_p: int, k: int) -> int:
    left, right = 2, meter.mod(param_p)
    for bit in bin(k)[2:]:
        cross = meter.mod(meter.sub(meter.mulmod(left, right), param_p))
        if bit == "0":
            left = meter.mod(meter.sub(meter.sqrmod(left), 2))
            right = cross
        else:
            right = meter.mod(meter.sub(meter.sqrmod(right), 2))
            left = cross
    return left


def _run_pplus1(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"B1": 2, "trivial_reason": "even", "steps": []}

    bound = _param(params, "B1", 1200, 5, 50_000)
    retries = _param(params, "retries", 6, 1, 25)
    pp_list = list(_prime_powers(bound))
    steps: list[dict[str, Any]] = []
    active_attempt_steps: list[dict[str, Any]] = []
    attempts_meta: list[dict[str, Any]] = []
    found: int | None = None

    try:
        for attempt in range(1, retries + 1):
            seed_p = 3 + 2 * (attempt - 1) if attempt <= 3 else meter.rng.randrange(3, max(5, n))
            disc = meter.sub(meter.sqr(seed_p), 4)
            g = meter.gcd(disc)
            attempts_meta.append({"attempt": attempt, "P": str(seed_p)})
            if 1 < g < n:
                hit_step = {
                    "step": 0,
                    "attempt": attempt,
                    "P": str(seed_p),
                    "prime": 1,
                    "power": 1,
                    "value": str(seed_p % n),
                    "val_norm": round(ratio_float(seed_p, n), 6),
                    "g": str(g),
                    "op_id": meter.total_ops,
                }
                return g, {"B1": bound, "attempts": attempts_meta, "steps": [hit_step], "trivial_reason": "discriminant_hit"}
            if g == n:
                continue
            val = seed_p % n
            steps_attempt: list[dict[str, Any]] = [{
                "step": 0,
                "attempt": attempt,
                "P": str(seed_p),
                "prime": 1,
                "power": 1,
                "value": str(val),
                "val_norm": round(ratio_float(val, n), 6),
                "g": "1",
                "op_id": meter.total_ops,
            }]
            active_attempt_steps = steps_attempt
            for idx, (pr, pw) in enumerate(pp_list, start=1):
                val = _lucas_v(meter, val, pw)
                g = meter.gcd(meter.sub(val, 2))
                if idx <= 90 or idx % 4 == 0 or g != 1:
                    steps_attempt.append({
                        "step": idx,
                        "attempt": attempt,
                        "P": str(seed_p),
                        "prime": pr,
                        "power": pw,
                        "value": str(val),
                        "val_norm": round(ratio_float(val, n), 6),
                        "g": str(g),
                        "op_id": meter.total_ops,
                    })
                if 1 < g < n:
                    found = g
                    steps = steps_attempt
                    break
                if g == n:
                    steps = steps_attempt
                    break
                meter.check()
            if found:
                break
            steps = steps_attempt
    except BudgetExceeded as exc:
        setattr(exc, "partial_viz", {"B1": bound, "attempts": attempts_meta, "steps": active_attempt_steps or steps})
        raise

    return found, {"B1": bound, "attempts": attempts_meta, "steps": steps}


def _enrich_pplus1_crt(viz: dict[str, Any], p: int, q: int) -> None:
    steps = viz.get("steps", [])
    if not steps:
        return
    seed_p = int(steps[0]["P"])
    disc = seed_p * seed_p - 4
    leg_p = _legendre(disc, p) if p > 2 else 1
    leg_q = _legendre(disc, q) if q > 2 else 1
    order_p = (p - leg_p) if leg_p in (-1, 1) else p
    order_q = (q - leg_q) if leg_q in (-1, 1) else q
    rem_p = order_p
    rem_q = order_q
    log_p = math.log2(max(2, order_p))
    log_q = math.log2(max(2, order_q))

    for s in steps:
        val = int(s["value"])
        pw = int(s["power"])
        if pw > 1:
            rem_p //= math.gcd(rem_p, pw)
            rem_q //= math.gcd(rem_q, pw)
        vp = val % p
        vq = val % q
        rad_p = 0.0 if vp == 2 % p else (math.log2(max(1, rem_p)) / log_p)
        rad_q = 0.0 if vq == 2 % q else (math.log2(max(1, rem_q)) / log_q)
        s["crt"] = {
            "vp": str(vp),
            "vq": str(vq),
            "angle_p": round(ratio_float(vp, p), 6),
            "angle_q": round(ratio_float(vq, q), 6),
            "radius_p": round(max(0.0, min(1.0, rad_p)), 5),
            "radius_q": round(max(0.0, min(1.0, rad_q)), 5),
            "collapsed_p": vp == (2 % p),
            "collapsed_q": vq == (2 % q),
        }

    fac_p, rem_fp = small_factorize(order_p, 50_000)
    fac_q, rem_fq = small_factorize(order_q, 50_000)
    viz["crt_lucas"] = {
        "p": str(p),
        "q": str(q),
        "P": str(seed_p),
        "legendre_p": leg_p,
        "legendre_q": leg_q,
        "branch_p": "p + 1 (二次扩域)" if leg_p == -1 else "p - 1 (分裂域)",
        "branch_q": "q + 1 (二次扩域)" if leg_q == -1 else "q - 1 (分裂域)",
        "order_p_factors": [[pr, ex] for pr, ex in fac_p],
        "order_p_unfactored": str(rem_fp),
        "order_q_factors": [[pr, ex] for pr, ex in fac_q],
        "order_q_unfactored": str(rem_fq),
    }


# ---------------------------------------------------------------------------
# 6. Lenstra Elliptic Curve Method (ECM Stage 1)
# ---------------------------------------------------------------------------
class _CurveFactor(Exception):
    def __init__(self, factor: int, denom: int):
        self.factor = factor
        self.denom = denom


class _CurveFail(Exception):
    pass


def _ec_add(meter: ArithmeticMeter, p1, p2, a: int):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    x1, y1 = p1
    x2, y2 = p2
    if x1 == x2:
        if meter.mod(meter.add(y1, y2)) == 0:
            return None
        if y1 != y2:
            denom = meter.sub(y1, y2)
            g = meter.gcd(denom)
            if 1 < g < meter.n:
                raise _CurveFactor(g, denom)
            raise _CurveFail()
        num = meter.add(meter.mul(3, meter.sqr(x1)), a)
        denom = meter.mul(2, y1)
    else:
        num = meter.sub(y2, y1)
        denom = meter.sub(x2, x1)
    g = meter.gcd(denom)
    if 1 < g < meter.n:
        raise _CurveFactor(g, denom)
    if g == meter.n:
        raise _CurveFail()
    lam = meter.mulmod(num, meter.inv(denom))
    x3 = meter.mod(meter.sub(meter.sub(meter.sqrmod(lam), x1), x2))
    y3 = meter.mod(meter.sub(meter.mulmod(lam, meter.sub(x1, x3)), y1))
    return (x3, y3)


def _ec_mul(meter: ArithmeticMeter, pt, k: int, a: int):
    res = None
    for bit in bin(k)[2:]:
        meter.check()
        res = _ec_add(meter, res, res, a)
        if bit == "1":
            res = _ec_add(meter, res, pt, a)
    return res


def _run_ecm(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"B1": 2, "trivial_reason": "even", "curves": []}

    bound = _param(params, "B1", 250, 5, 20_000)
    max_curves = _param(params, "curves", 24, 1, 150)
    pp_list = list(_prime_powers(bound))
    curves_log: list[dict[str, Any]] = []
    current_curve: dict[str, Any] | None = None
    found: int | None = None

    try:
        for cid in range(1, max_curves + 1):
            meter.check()
            x0 = meter.rng.randrange(1, n)
            y0 = meter.rng.randrange(1, n)
            a = meter.rng.randrange(1, n)
            b = meter.mod(meter.sub(meter.sub(meter.sqrmod(y0), meter.mulmod(meter.sqrmod(x0), x0)), meter.mulmod(a, x0)))
            disc = meter.add(meter.mul(4, meter.mul(meter.sqr(a), a)), meter.mul(27, meter.sqr(b)))
            g = meter.gcd(disc)
            c_entry: dict[str, Any] = {
                "curve": cid,
                "a": str(a),
                "b": str(b),
                "x0": str(x0),
                "y0": str(y0),
                "status": "running",
                "factor": None,
                "fail_denom": None,
                "fail_prime": None,
                "steps": [{
                    "step": 0,
                    "prime": 1,
                    "power": 1,
                    "x": str(x0),
                    "y": str(y0),
                    "x_norm": round(ratio_float(x0, n), 6),
                    "y_norm": round(ratio_float(y0, n), 6),
                    "infinity": False,
                    "fracture": False,
                    "op_id": meter.total_ops,
                }],
            }
            current_curve = c_entry
            if 1 < g < n:
                c_entry["status"] = "factor_discriminant"
                c_entry["factor"] = str(g)
                curves_log.append(c_entry)
                current_curve = None
                found = g
                break
            if g == n:
                c_entry["status"] = "singular"
                curves_log.append(c_entry)
                current_curve = None
                continue

            pt = (x0, y0)
            prev_pt = pt
            last_p, last_pw = 1, 1
            try:
                for idx, (pr, pw) in enumerate(pp_list, start=1):
                    last_p, last_pw = pr, pw
                    prev_pt = pt
                    pt = _ec_mul(meter, pt, pw, a)
                    if len(c_entry["steps"]) < 90 or pt is None:
                        c_entry["steps"].append({
                            "step": idx,
                            "prime": pr,
                            "power": pw,
                            "x": str(pt[0]) if pt else None,
                            "y": str(pt[1]) if pt else None,
                            "x_norm": round(ratio_float(pt[0], n), 6) if pt else None,
                            "y_norm": round(ratio_float(pt[1], n), 6) if pt else None,
                            "infinity": pt is None,
                            "fracture": False,
                            "op_id": meter.total_ops,
                        })
                    if pt is None:
                        c_entry["status"] = "infinity_mod_n"
                        break
                else:
                    c_entry["status"] = "exhausted"
            except _CurveFactor as cf:
                c_entry["status"] = "factor_found"
                c_entry["factor"] = str(cf.factor)
                c_entry["fail_denom"] = str(cf.denom)
                c_entry["fail_prime"] = last_p
                c_entry["steps"].append({
                    "step": len(c_entry["steps"]),
                    "prime": last_p,
                    "power": last_pw,
                    "x": None,
                    "y": None,
                    "prev_x": str(prev_pt[0]) if prev_pt else None,
                    "prev_y": str(prev_pt[1]) if prev_pt else None,
                    "x_norm": None,
                    "y_norm": None,
                    "infinity": False,
                    "fracture": True,
                    "fail_denom": str(cf.denom),
                    "factor": str(cf.factor),
                    "op_id": meter.total_ops,
                })
                curves_log.append(c_entry)
                current_curve = None
                found = cf.factor
                break
            except _CurveFail:
                c_entry["status"] = "denom_zero_mod_n"
                c_entry["fail_prime"] = last_p

            # Keep full step list for recent curves and winning curve to keep payload snappy
            if len(curves_log) >= 8:
                c_entry["steps"] = c_entry["steps"][:12] + c_entry["steps"][-4:]
            curves_log.append(c_entry)
            current_curve = None
    except BudgetExceeded as exc:
        if current_curve is not None:
            current_curve["status"] = exc.reason
            curves_log.append(current_curve)
        setattr(exc, "partial_viz", {
            "B1": bound,
            "curves_tried": len(curves_log),
            "curves": curves_log,
        })
        raise

    return found, {
        "B1": bound,
        "curves_tried": len(curves_log),
        "curves": curves_log,
    }


def _sample_ec_points_mod_prime(a: int, b: int, p: int, max_pts: int = 360) -> tuple[list[list[float]], int | None]:
    """Return normalized [x/p, y/p] points on E(F_p) and exact #E(F_p) if p <= 2400."""
    if p <= 3:
        return [], None
    ap = a % p
    bp = b % p
    pts: list[list[float]] = []
    exact_order: int | None = None

    if p <= 2400:
        order = 1  # point at infinity
        stride = max(1, p // (max_pts // 2))
        for x in range(p):
            rhs = (x * x * x + ap * x + bp) % p
            if rhs == 0:
                order += 1
                if x % stride == 0 and len(pts) < max_pts:
                    pts.append([round(x / p, 4), 0.0])
            else:
                leg = _legendre(rhs, p)
                if leg == 1:
                    order += 2
                    if x % stride == 0 and len(pts) < max_pts:
                        # Compute sqrt mod p quickly
                        y = _fast_sqrt_mod_p(rhs, p)
                        if y is not None:
                            pts.append([round(x / p, 4), round(y / p, 4)])
                            pts.append([round(x / p, 4), round((p - y) / p, 4)])
        exact_order = order
    else:
        # Sample deterministic x positions evenly across full [0, p) (~50% QR × 2 roots ≈ max_pts points)
        x_probes = max(40, min(max_pts, 400))
        step = max(1, p // x_probes)
        for i in range(x_probes):
            x = (i * step + 7) % p
            rhs = (x * x * x + ap * x + bp) % p
            if rhs == 0:
                pts.append([round(ratio_float(x, p), 4), 0.0])
            elif _legendre(rhs, p) == 1:
                y = _fast_sqrt_mod_p(rhs, p)
                if y is not None:
                    pts.append([round(ratio_float(x, p), 4), round(ratio_float(y, p), 4)])
                    pts.append([round(ratio_float(x, p), 4), round(ratio_float(p - y, p), 4)])
    return pts, exact_order


def _fast_sqrt_mod_p(n: int, p: int) -> int | None:
    n %= p
    if n == 0:
        return 0
    if p == 2:
        return n
    if p % 4 == 3:
        return pow(n, (p + 1) // 4, p)
    q, s = p - 1, 0
    while q % 2 == 0:
        q //= 2
        s += 1
    z = 2
    while pow(z, (p - 1) // 2, p) != p - 1:
        z += 1
    c = pow(z, q, p)
    r = pow(n, (q + 1) // 2, p)
    t = pow(n, q, p)
    m = s
    while t != 1:
        i, sq = 0, t
        while sq != 1 and i < m:
            sq = (sq * sq) % p
            i += 1
        if i == m:
            return None
        b = pow(c, 1 << (m - i - 1), p)
        r = (r * b) % p
        c = (b * b) % p
        t = (t * c) % p
        m = i
    return r


def _ec_add_mod_p(pt1, pt2, a: int, p: int):
    if pt1 is None:
        return pt2
    if pt2 is None:
        return pt1
    x1, y1 = pt1
    x2, y2 = pt2
    if x1 == x2:
        if (y1 + y2) % p == 0:
            return None
        denom = (2 * y1) % p
        if denom == 0:
            return None
        lam = ((3 * x1 * x1 + a) * pow(denom, -1, p)) % p
    else:
        denom = (x2 - x1) % p
        if denom == 0:
            return None
        lam = ((y2 - y1) * pow(denom, -1, p)) % p
    x3 = (lam * lam - x1 - x2) % p
    y3 = (lam * (x1 - x3) - y1) % p
    return (x3, y3)


def _ec_mul_mod_p_trace(pt, k: int, a: int, p: int):
    """Multiply pt by k on E(F_p), returning (final_pt, hit_infinity_during_mul)."""
    if pt is None:
        return None, True
    res = None
    hit_inf = False
    for bit in bin(k)[2:]:
        if res is not None:
            res = _ec_add_mod_p(res, res, a, p)
            if res is None:
                hit_inf = True
        if bit == "1":
            if res is None:
                res = pt
            else:
                res = _ec_add_mod_p(res, pt, a, p)
                if res is None:
                    hit_inf = True
    return res, hit_inf


def _enrich_ecm_crt(viz: dict[str, Any], p: int, q: int) -> None:
    """Compute exact CRT dual elliptic curves E(F_p) and E(F_q) for all recorded curves."""
    curves = viz.get("curves", [])
    if not curves:
        return
    last_idx = len(curves) - 1

    for idx, c in enumerate(curves):
        a_int = int(c["a"])
        b_int = int(c["b"])
        ap, bp = a_int % p, b_int % p
        aq, bq = a_int % q, b_int % q
        is_primary = (idx == last_idx) or c.get("status") in ("factor_found", "factor_discriminant")
        cloud_cap = 320 if is_primary else 160
        pts_p, ord_p = _sample_ec_points_mod_prime(ap, bp, p, max_pts=cloud_cap)
        pts_q, ord_q = _sample_ec_points_mod_prime(aq, bq, q, max_pts=cloud_cap)

        # Replay exact point states over F_p and F_q for each step (including fracture step!)
        pt_p = (int(c["x0"]) % p, int(c["y0"]) % p)
        pt_q = (int(c["x0"]) % q, int(c["y0"]) % q)
        for s in c["steps"]:
            if s["step"] == 0:
                s["crt"] = {
                    "xp": str(pt_p[0]), "yp": str(pt_p[1]),
                    "xp_n": round(ratio_float(pt_p[0], p), 5), "yp_n": round(ratio_float(pt_p[1], p), 5),
                    "inf_p": False,
                    "xq": str(pt_q[0]), "yq": str(pt_q[1]),
                    "xq_n": round(ratio_float(pt_q[0], q), 5), "yq_n": round(ratio_float(pt_q[1], q), 5),
                    "inf_q": False,
                }
            elif s.get("fracture"):
                # Use exact pre-fracture point so even steps after #90 replay with 100% accuracy!
                if s.get("prev_x") is not None and s.get("prev_y") is not None:
                    px_i, py_i = int(s["prev_x"]), int(s["prev_y"])
                    pt_p = (px_i % p, py_i % p)
                    pt_q = (px_i % q, py_i % q)
                pw = int(s["power"])
                pt_p, hit_inf_p = _ec_mul_mod_p_trace(pt_p, pw, ap, p)
                pt_q, hit_inf_q = _ec_mul_mod_p_trace(pt_q, pw, aq, q)
                inf_p = (pt_p is None) or hit_inf_p
                inf_q = (pt_q is None) or hit_inf_q
                s["crt"] = {
                    "xp": "∞" if inf_p else str(pt_p[0]), "yp": "∞" if inf_p else str(pt_p[1]),
                    "xp_n": None if inf_p else round(ratio_float(pt_p[0], p), 5),
                    "yp_n": None if inf_p else round(ratio_float(pt_p[1], p), 5),
                    "inf_p": inf_p,
                    "xq": "∞" if inf_q else str(pt_q[0]), "yq": "∞" if inf_q else str(pt_q[1]),
                    "xq_n": None if inf_q else round(ratio_float(pt_q[0], q), 5),
                    "yq_n": None if inf_q else round(ratio_float(pt_q[1], q), 5),
                    "inf_q": inf_q,
                }
            elif s["x"] is not None:
                xv, yv = int(s["x"]), int(s["y"])
                pt_p = (xv % p, yv % p)
                pt_q = (xv % q, yv % q)
                s["crt"] = {
                    "xp": str(pt_p[0]), "yp": str(pt_p[1]),
                    "xp_n": round(ratio_float(pt_p[0], p), 5), "yp_n": round(ratio_float(pt_p[1], p), 5),
                    "inf_p": False,
                    "xq": str(pt_q[0]), "yq": str(pt_q[1]),
                    "xq_n": round(ratio_float(pt_q[0], q), 5), "yq_n": round(ratio_float(pt_q[1], q), 5),
                    "inf_q": False,
                }
            else:
                pt_p = None
                pt_q = None
                s["crt"] = {"xp": "∞", "yp": "∞", "xp_n": None, "yp_n": None, "inf_p": True,
                            "xq": "∞", "yq": "∞", "xq_n": None, "yq_n": None, "inf_q": True}

        ord_p_facs, ord_p_rem = (small_factorize(ord_p, 10_000) if ord_p else ([], 0))
        ord_q_facs, ord_q_rem = (small_factorize(ord_q, 10_000) if ord_q else ([], 0))
        c["crt_curve"] = {
            "a_p": str(ap), "b_p": str(bp), "cloud_p": pts_p,
            "order_p": str(ord_p) if ord_p else None,
            "order_p_factors": [[pr, ex] for pr, ex in ord_p_facs],
            "order_p_smooth_b1": bool(ord_p and ord_p_rem == 1 and all(pr <= viz["B1"] for pr, _ in ord_p_facs)),
            "a_q": str(aq), "b_q": str(bq), "cloud_q": pts_q,
            "order_q": str(ord_q) if ord_q else None,
            "order_q_factors": [[pr, ex] for pr, ex in ord_q_facs],
            "order_q_smooth_b1": bool(ord_q and ord_q_rem == 1 and all(pr <= viz["B1"] for pr, _ in ord_q_facs)),
            "hasse_p": [str(max(1, p + 1 - 2 * math.isqrt(p))), str(p + 1 + 2 * math.isqrt(p))],
            "hasse_q": [str(max(1, q + 1 - 2 * math.isqrt(q))), str(q + 1 + 2 * math.isqrt(q))],
        }


# ---------------------------------------------------------------------------
# 7. Quadratic Sieve (QS)
# ---------------------------------------------------------------------------
def _run_qs(meter: ArithmeticMeter, params: dict[str, Any]) -> tuple[int | None, dict[str, Any]]:
    n = meter.n
    bits = n.bit_length()
    default_b = 50 if bits <= 24 else (120 if bits <= 38 else (300 if bits <= 50 else 600))
    bound = _param(params, "B", default_b, 7, 10_000)

    if n > 2 and meter.mod(n, 2) == 0:
        return 2, {"B": bound, "factor_base": [], "factor_base_total": 0, "total_relations": 0, "trivial_reason": "even", "relations": [], "elimination_steps": [], "dependencies": []}

    root = meter.isqrt(n)
    if meter.sqr(root) == n:
        return root, {"B": bound, "factor_base": [], "factor_base_total": 0, "total_relations": 0, "trivial_reason": "perfect_square", "relations": [], "elimination_steps": [], "dependencies": []}

    interval = _param(params, "interval", 160 if bits <= 34 else 256, 32, 4096)
    max_blocks = _param(params, "blocks", 400, 1, 5000)

    bases: list[int] = []
    roots_map: dict[int, list[int]] = {}
    for pr in primes_up_to(bound):
        if meter.mod(n, pr) == 0:
            return pr, {"B": bound, "factor_base": bases[:28], "factor_base_total": len(bases), "total_relations": 0, "direct_divisor": str(pr), "trivial_reason": "direct_divisor", "relations": [], "elimination_steps": [], "dependencies": []}
        r = _tonelli_shanks(meter, n, pr)
        if r is not None:
            roots_map[pr] = sorted({r, (-r) % pr})
            bases.append(pr)
    if not bases:
        return None, {"B": bound, "factor_base": [], "factor_base_total": 0, "total_relations": 0, "relations": [], "elimination_steps": [], "dependencies": []}

    relations: list[tuple[int, int, list[int]]] = []
    relations_viz: list[dict[str, Any]] = []
    pivots: dict[int, tuple[int, int, int]] = {}  # pivot_col -> (parity_bits, comb_mask, pivot_row_idx)
    elim_steps: list[dict[str, Any]] = []
    dependencies: list[dict[str, Any]] = []
    sieve_snapshot: dict[str, Any] | None = None
    best_snapshot_smooth = -1

    start = root + 1
    found: int | None = None
    blocks_scanned = 0
    partial_blk_ctx: tuple[int, int, list[int], list[int], list[int], list[list[dict[str, Any]]] | None] | None = None

    try:
        for blk in range(max_blocks):
            meter.check()
            blocks_scanned += 1
            xs = list(range(start, start + interval))
            q_vals = [meter.sub(meter.sqr(x), n) for x in xs]
            rems = list(q_vals)
            exps = [[0] * len(bases) for _ in xs]
            hit_logs: list[list[dict[str, Any]]] | None = [[] for _ in xs] if (blk == 0 or best_snapshot_smooth < 3) else None
            partial_blk_ctx = (blk, start, xs, q_vals, rems, hit_logs)

            for col, pr in enumerate(bases):
                meter.check()
                log_p = round(math.log2(pr), 3)
                for rr in roots_map[pr]:
                    offset = (rr - start) % pr
                    for i in range(offset, interval, pr):
                        v = rems[i]
                        cnt = 0
                        while v > 1 and meter.mod(v, pr) == 0:
                            v = meter.floordiv(v, pr)
                            cnt += 1
                        if cnt > 0:
                            rems[i] = v
                            exps[i][col] += cnt
                            if hit_logs is not None and i < 120:
                                hit_logs[i].append({"p": pr, "e": cnt, "drop": round(log_p * cnt, 3)})

            blk_smooth_count = sum(1 for r in rems[:120] if r == 1)
            if hit_logs is not None and (sieve_snapshot is None or blk_smooth_count > best_snapshot_smooth):
                best_snapshot_smooth = blk_smooth_count
                snap_len = min(120, interval)
                sieve_snapshot = {
                    "block": blk,
                    "x_start": str(start),
                    "size": snap_len,
                    "points": [
                        {
                            "offset": i,
                            "x": str(xs[i]),
                            "Q": str(q_vals[i]),
                            "init_log2": round(math.log2(max(1, q_vals[i])), 3),
                            "final_log2": 0.0 if rems[i] == 1 else round(math.log2(max(1, rems[i])), 3),
                            "smooth": rems[i] == 1,
                            "hits": hit_logs[i],
                        }
                        for i in range(snap_len)
                    ],
                }

            for i, rem in enumerate(rems):
                meter.check()
                if rem != 1:
                    continue
                ex = exps[i]
                parity_int = 0
                parity_bits = []
                for col, e_val in enumerate(ex):
                    b = e_val & 1
                    parity_bits.append(b)
                    if b:
                        parity_int |= 1 << col
                row_idx = len(relations)
                relations.append((xs[i], q_vals[i], ex))
                if len(relations_viz) < 64:
                    relations_viz.append({
                        "row": row_idx,
                        "x": str(xs[i]),
                        "Q": str(q_vals[i]),
                        "exponents": ex[:28],
                        "parity": parity_bits[:28],
                    })

                cur_row = parity_int
                mask = 1 << row_idx
                while cur_row:
                    piv = cur_row.bit_length() - 1
                    if piv in pivots:
                        old_row, old_mask, piv_row_idx = pivots[piv]
                        before_bits = [(cur_row >> c) & 1 for c in range(min(28, len(bases)))]
                        cur_row ^= old_row
                        mask ^= old_mask
                        after_bits = [(cur_row >> c) & 1 for c in range(min(28, len(bases)))]
                        if len(elim_steps) < 160:
                            elim_steps.append({
                                "step": len(elim_steps) + 1,
                                "kind": "xor_cancel",
                                "row": row_idx,
                                "pivot_row": piv_row_idx,
                                "pivot_col": piv,
                                "before_bits": before_bits,
                                "after_bits": after_bits,
                                "selected_rows": [j for j in range(len(relations)) if (mask >> j) & 1][:16],
                            })
                    else:
                        pivots[piv] = (cur_row, mask, row_idx)
                        if len(elim_steps) < 160:
                            elim_steps.append({
                                "step": len(elim_steps) + 1,
                                "kind": "pivot_insert",
                                "row": row_idx,
                                "pivot_row": row_idx,
                                "pivot_col": piv,
                                "after_bits": [(cur_row >> c) & 1 for c in range(min(28, len(bases)))],
                                "selected_rows": [j for j in range(len(relations)) if (mask >> j) & 1][:16],
                            })
                        break

                if cur_row == 0:
                    selected = [j for j in range(len(relations)) if (mask >> j) & 1]
                    tot_exps = [0] * len(bases)
                    X = 1
                    for j in selected:
                        X = meter.mulmod(X, relations[j][0])
                        for c_i, e_val in enumerate(relations[j][2]):
                            tot_exps[c_i] += e_val
                    Y = 1
                    for pr, e_val in zip(bases, tot_exps):
                        if e_val:
                            Y = meter.mulmod(Y, meter.powmod(pr, e_val // 2))
                    g_minus = meter.gcd(abs(meter.sub(X, Y)))
                    g_plus = meter.gcd(meter.add(X, Y))
                    fac = g_minus if 1 < g_minus < n else (g_plus if 1 < g_plus < n else None)
                    dep = {
                        "rows": selected,
                        "X": str(X),
                        "Y": str(Y),
                        "X_sq_mod_n": str(meter.sqrmod(X)),
                        "Y_sq_mod_n": str(meter.sqrmod(Y)),
                        "gcd_minus": str(g_minus),
                        "gcd_plus": str(g_plus),
                        "factor_found": str(fac) if fac else None,
                        "trivial": fac is None,
                    }
                    dependencies.append(dep)
                    if len(elim_steps) < 180:
                        elim_steps.append({
                            "step": len(elim_steps) + 1,
                            "kind": "zero_dependency",
                            "row": row_idx,
                            "selected_rows": selected,
                            "X": str(X),
                            "Y": str(Y),
                            "factor_found": str(fac) if fac else None,
                        })
                    if fac is not None:
                        found = fac
                        break
            if found is not None:
                break
            start += interval
    except BudgetExceeded as exc:
        if sieve_snapshot is None and partial_blk_ctx is not None:
            p_blk, p_start, p_xs, p_qvals, p_rems, p_hits = partial_blk_ctx
            if p_hits is not None:
                snap_len = min(120, len(p_xs))
                sieve_snapshot = {
                    "block": p_blk,
                    "x_start": str(p_start),
                    "size": snap_len,
                    "points": [
                        {
                            "offset": i,
                            "x": str(p_xs[i]),
                            "Q": str(p_qvals[i]),
                            "init_log2": round(math.log2(max(1, p_qvals[i])), 3),
                            "final_log2": 0.0 if p_rems[i] == 1 else round(math.log2(max(1, p_rems[i])), 3),
                            "smooth": p_rems[i] == 1,
                            "hits": p_hits[i],
                        }
                        for i in range(snap_len)
                    ],
                }
        setattr(exc, "partial_viz", {
            "B": bound,
            "factor_base": bases[:28],
            "factor_base_total": len(bases),
            "roots": {str(pr): roots_map[pr] for pr in bases[:16]},
            "blocks_scanned": blocks_scanned,
            "total_relations": len(relations),
            "sieve_snapshot": sieve_snapshot,
            "relations": relations_viz,
            "elimination_steps": elim_steps,
            "dependencies": dependencies,
        })
        raise

    return found, {
        "B": bound,
        "factor_base": bases[:28],
        "factor_base_total": len(bases),
        "roots": {str(pr): roots_map[pr] for pr in bases[:16]},
        "blocks_scanned": blocks_scanned,
        "total_relations": len(relations),
        "sieve_snapshot": sieve_snapshot,
        "relations": relations_viz,
        "elimination_steps": elim_steps,
        "dependencies": dependencies,
    }


ALGO_REGISTRY: dict[str, dict[str, Any]] = {
    "rho": {
        "id": "rho",
        "name": "Pollard ρ",
        "subtitle": "3D CRT 环面轨迹 & 隐藏 ρ 拓扑",
        "complexity": "O(N^{1/4})",
        "sweet_spot": "中小素因子与通用教学半素数",
        "fn": _run_rho,
        "crt_fn": _enrich_rho_crt,
    },
    "ecm": {
        "id": "ecm",
        "name": "椭圆曲线法 ECM",
        "subtitle": "双曲线 E(Fp)×E(Fq) 无穷远点裂解",
        "complexity": "L_p[1/2, √2]",
        "sweet_spot": "含较小/中等素因子的任意大合数",
        "fn": _run_ecm,
        "crt_fn": _enrich_ecm_crt,
    },
    "qs": {
        "id": "qs",
        "name": "二次筛法 QS",
        "subtitle": "谐波筛分声谱 & GF(2) 激光矩阵消元",
        "complexity": "L_N[1/2, 1]",
        "sweet_spot": "平衡双素数（不依赖因子特殊结构）",
        "fn": _run_qs,
        "crt_fn": None,
    },
    "fermat": {
        "id": "fermat",
        "name": "Fermat 平方差",
        "subtitle": "双曲线整点搜索 & 正方形面积重构",
        "complexity": "O(|p-q|² / √N)",
        "sweet_spot": "两素因子极为接近的弱 RSA 密钥",
        "fn": _run_fermat,
        "crt_fn": None,
    },
    "pminus1": {
        "id": "pminus1",
        "name": "Pollard p − 1",
        "subtitle": "乘法群 (Z/pZ)* 阶数向中心 1 坍缩",
        "complexity": "O(B₁ log N)",
        "sweet_spot": "p − 1 为 B₁-光滑数的弱素数",
        "fn": _run_pminus1,
        "crt_fn": _enrich_pminus1_crt,
    },
    "pplus1": {
        "id": "pplus1",
        "name": "Williams p + 1",
        "subtitle": "Lucas V_k 二次扩域轨道谐波坍缩",
        "complexity": "O(B₁ log N)",
        "sweet_spot": "p + 1 为 B₁-光滑数的弱素数",
        "fn": _run_pplus1,
        "crt_fn": _enrich_pplus1_crt,
    },
    "trial": {
        "id": "trial",
        "name": "试除法 Trial",
        "subtitle": "模余数谐波谱与素数筛零点",
        "complexity": "O(√N)",
        "sweet_spot": "极小素因子快速预筛",
        "fn": _run_trial,
        "crt_fn": None,
    },
}


def execute_factorization(
    n_str: str,
    algorithm: str,
    params: dict[str, Any] | None = None,
    seed: int = 42,
    time_limit: float = 4.0,
    max_ops: int = 350_000,
    known_p: str | None = None,
    known_q: str | None = None,
    cancel: Callable[[], bool] | None = None,
    progress_cb: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """Run one factorization algorithm and return full telemetry + CRT X-Ray payload."""
    params = params or {}
    if algorithm not in ALGO_REGISTRY:
        raise ValueError(f"未知算法: {algorithm}")
    n = int(str(n_str).strip())
    if n < 6 or n.bit_length() > 512:
        raise ValueError("待分解整数需在 6 与 2^512 - 1 之间")

    meta = ALGO_REGISTRY[algorithm]
    if is_prime(n):
        return {
            "status": "prime",
            "budget_reason": None,
            "algorithm": algorithm,
            "algorithm_name": meta["name"],
            "n": str(n),
            "bits": n.bit_length(),
            "seed": seed,
            "factors": [str(n)],
            "verified": True,
            "crt_available": False,
            "crt_source": None,
            "crt_p": None,
            "crt_q": None,
            "metrics": {"total_ops": 0, "elapsed_ms": 0.0, "arithmetic_ms": 0.0, "peak_bits": n.bit_length(), "counts": {}, "mul_sqr_ops": 0},
            "viz": {"trivial_reason": "prime"},
            "trace": [],
        }
    meter = ArithmeticMeter(
        n=n,
        algorithm=algorithm,
        seed=seed,
        time_limit=time_limit,
        max_ops=max_ops,
        cancel=cancel,
        progress_cb=progress_cb,
    )

    status = "exhausted"
    factor: int | None = None
    viz: dict[str, Any] = {}
    budget_reason: str | None = None

    try:
        factor, viz = meta["fn"](meter, params)
        if factor is not None and 1 < factor < n and n % factor == 0:
            status = "factored"
        else:
            status = "exhausted"
    except BudgetExceeded as exc:
        status = exc.reason
        budget_reason = exc.reason
        viz = getattr(exc, "partial_viz", None) or viz or {}

    factors: list[str] = []
    verified = False
    crt_p: int | None = None
    crt_q: int | None = None
    crt_source: str | None = None

    if status == "factored" and factor is not None:
        cofactor = n // factor
        p_val, q_val = sorted((factor, cofactor))
        factors = [str(p_val), str(q_val)]
        verified = (p_val * q_val == n) and p_val > 1 and q_val > 1
        # Place the factor that actually triggered the collision/collapse on the primary CRT axis (crt_p)
        if algorithm in ("pminus1", "pplus1", "ecm", "rho"):
            crt_p, crt_q = factor, cofactor
        else:
            crt_p, crt_q = p_val, q_val
        crt_source = "discovered"
    elif known_p and known_q:
        try:
            kp, kq = int(known_p), int(known_q)
            if kp > 1 and kq > 1 and kp * kq == n:
                crt_p, crt_q = kp, kq
                crt_source = "teaching_sample"
        except ValueError:
            pass

    crt_available = False
    if crt_p is not None and crt_q is not None and crt_p != crt_q and is_prime(crt_p) and is_prime(crt_q):
        crt_available = True
        crt_fn = meta.get("crt_fn")
        if crt_fn is not None and viz:
            try:
                crt_fn(viz, crt_p, crt_q)
            except Exception:
                pass

    return {
        "status": status,
        "budget_reason": budget_reason,
        "algorithm": algorithm,
        "algorithm_name": meta["name"],
        "n": str(n),
        "bits": n.bit_length(),
        "seed": seed,
        "factors": factors,
        "verified": verified,
        "crt_available": crt_available,
        "crt_source": crt_source,
        "crt_p": str(crt_p) if crt_available and crt_p else None,
        "crt_q": str(crt_q) if crt_available and crt_q else None,
        "metrics": meter.summary(),
        "viz": viz,
        "trace": meter.trace,
    }

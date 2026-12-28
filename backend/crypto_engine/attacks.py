"""Real-world RSA Cryptanalysis Sandbox: Batch GCD, Wiener's Attack, and Weak-Key Exploits.

Supports end-to-end educational RSA encryption of user plaintext, full attack
instrumentation (Product/Remainder trees, Continued Fraction convergents,
quadratic root checks), private-key recovery, and live plaintext decryption.
"""
from __future__ import annotations

import math
import random
import time
from typing import Any

from .primes import generate_semiprime, is_prime, _random_prime, _next_prime


def _encode_blocks(message: str, n: int) -> tuple[list[int], int]:
    """Encode UTF-8 text into integer blocks strictly smaller than n."""
    data = message.encode("utf-8")
    max_bytes = max(1, (n.bit_length() - 1) // 8)
    blocks = []
    for i in range(0, len(data), max_bytes):
        chunk = data[i:i + max_bytes]
        blocks.append(int.from_bytes(chunk, "big"))
    return blocks, max_bytes


def _decode_blocks(blocks: list[int], max_bytes: int, expected_len: int | None = None) -> str:
    raw = bytearray()
    for idx, val in enumerate(blocks):
        length = max(1, (val.bit_length() + 7) // 8)
        if idx < len(blocks) - 1:
            length = max(length, max_bytes)
        elif expected_len is not None:
            rem = expected_len - idx * max_bytes
            if rem > 0:
                length = max(length, min(max_bytes, rem))
        raw.extend(val.to_bytes(length, "big"))
    if expected_len is not None and len(raw) > expected_len:
        raw = raw[-expected_len:]
    return raw.decode("utf-8", errors="replace")


def rsa_encrypt_text(message: str, n: int, e: int) -> dict[str, Any]:
    raw_len = len(message.encode("utf-8"))
    blocks, block_bytes = _encode_blocks(message, n)
    cipher = [pow(m, e, n) for m in blocks]
    return {
        "plaintext": message,
        "raw_byte_len": raw_len,
        "block_bytes": block_bytes,
        "plain_blocks": [str(m) for m in blocks],
        "cipher_blocks": [str(c) for c in cipher],
        "cipher_hex": " ".join(f"{c:x}" for c in cipher[:6]) + (" …" if len(cipher) > 6 else ""),
    }


def rsa_decrypt_text(cipher_blocks: list[str], d: int, n: int, block_bytes: int, raw_byte_len: int) -> str:
    plain_blocks = [pow(int(c), d, n) for c in cipher_blocks]
    return _decode_blocks(plain_blocks, block_bytes, raw_byte_len)


# ---------------------------------------------------------------------------
# 1. Batch GCD ("Mining Your Ps and Qs" — Bernstein Product/Remainder Tree)
# ---------------------------------------------------------------------------
_DEVICE_NAMES = [
    "iot-cam-01", "vpn-gw-02", "smart-meter-03", "edge-router-04",
    "nas-backup-05", "pos-term-06", "tls-proxy-07", "plc-ctrl-08",
    "wifi-ap-09", "sip-phone-10", "kiosk-node-11", "sensor-hub-12",
    "bmc-mgmt-13", "switch-core-14", "drone-link-15", "ev-charger-16",
    "printer-net-17", "gate-rfid-18", "med-pump-19", "hsm-dev-20",
]


def _product_tree(values: list[int]) -> list[list[int]]:
    levels: list[list[int]] = [list(values)]
    while len(levels[-1]) > 1:
        prev = levels[-1]
        nxt = []
        for i in range(0, len(prev), 2):
            if i + 1 < len(prev):
                nxt.append(prev[i] * prev[i + 1])
            else:
                nxt.append(prev[i])
        levels.append(nxt)
    return levels


def _remainder_tree(prod_tree: list[list[int]]) -> list[list[int]]:
    """Compute R_i = (Product / N_i) mod N_i^2 via top-down remainder tree."""
    rem_levels: list[list[int]] = [prod_tree[-1]]
    for lvl_idx in range(len(prod_tree) - 2, -1, -1):
        cur_prods = prod_tree[lvl_idx]
        parent_rems = rem_levels[-1]
        nxt_rems = []
        for i, node_val in enumerate(cur_prods):
            parent = parent_rems[i // 2]
            nxt_rems.append(parent % (node_val * node_val))
        rem_levels.append(nxt_rems)
    rem_levels.reverse()
    return rem_levels


def run_batch_gcd_attack(
    fleet_size: int = 16,
    bits: int = 64,
    seed: int = 42,
    plaintext: str = "课程汇报定于周五下午三点举行。",
    custom_moduli: list[str] | None = None,
) -> dict[str, Any]:
    """Build an RSA certificate fleet with realistic PRNG entropy collisions and crack them via Batch GCD."""
    t0 = time.perf_counter()
    fleet_size = max(6, min(20, int(fleet_size)))
    bits = max(32, min(128, int(bits)))
    rng = random.Random(int(seed))
    e = 65537

    nodes: list[dict[str, Any]] = []
    moduli: list[int] = []

    if custom_moduli and len(custom_moduli) >= 2:
        for idx, raw in enumerate(custom_moduli[:20]):
            n = int(str(raw).strip())
            moduli.append(n)
            nodes.append({
                "id": idx,
                "label": f"custom-key-{idx + 1:02d}",
                "n": str(n),
                "bits": n.bit_length(),
                "e": str(e),
                "compromised": False,
            })
    else:
        pbits = bits // 2
        qbits = bits - pbits
        # Simulate 3 low-entropy shared primes across subsets of IoT devices (just like Heninger et al. 2012!)
        shared_primes = [_random_prime(pbits, rng) for _ in range(3)]
        collision_groups = [
            (0, 3, 7),
            (4, 10),
            (11, 14) if fleet_size >= 15 else (1, 5),
        ]
        assigned_p: dict[int, int] = {}
        for g_idx, grp in enumerate(collision_groups):
            for idx in grp:
                if idx < fleet_size:
                    assigned_p[idx] = shared_primes[g_idx]

        used_primes = set(shared_primes)
        for idx in range(fleet_size):
            p = assigned_p.get(idx)
            if p is None:
                while True:
                    cand = _random_prime(pbits, rng)
                    if cand not in used_primes:
                        p = cand
                        used_primes.add(p)
                        break
            while True:
                q = _random_prime(qbits, rng)
                if q != p and q not in used_primes and math.gcd(e, (p - 1) * (q - 1)) == 1:
                    used_primes.add(q)
                    break
            n = p * q
            moduli.append(n)
            nodes.append({
                "id": idx,
                "label": _DEVICE_NAMES[idx % len(_DEVICE_NAMES)],
                "n": str(n),
                "bits": n.bit_length(),
                "e": str(e),
                "compromised": False,
            })

    # Authentic Bernstein Batch GCD: Product Tree -> Remainder Tree -> Leaf GCD
    ptree = _product_tree(moduli)
    rtree = _remainder_tree(ptree)
    leaf_rems = rtree[0]

    shared_prime_map: dict[int, list[int]] = {}
    for idx, n in enumerate(moduli):
        z = leaf_rems[idx] // n
        g = math.gcd(z, n)
        if 1 < g < n:
            cofactor = n // g
            p_f, q_f = sorted((g, cofactor))
            phi = (p_f - 1) * (q_f - 1)
            d_rec = pow(e, -1, phi) if math.gcd(e, phi) == 1 else None
            nodes[idx].update({
                "compromised": True,
                "p": str(p_f),
                "q": str(q_f),
                "shared_factor": str(g),
                "recovered_d": str(d_rec) if d_rec else None,
            })
            shared_prime_map.setdefault(g, []).append(idx)

    # Build exact collision edges between keys sharing the same prime
    edges: list[dict[str, Any]] = []
    for sp, members in shared_prime_map.items():
        # If gcd(z, n) returned a shared prime p, check all pairs sharing p (or divisors of g)
        if len(members) >= 2:
            for i in range(len(members)):
                for j in range(i + 1, len(members)):
                    edges.append({
                        "source": members[i],
                        "target": members[j],
                        "shared_prime": str(sp),
                        "shared_bits": sp.bit_length(),
                    })
    # Fallback pairwise check among compromised nodes in case g == composite of two shared primes
    if not edges:
        comp_ids = [nd["id"] for nd in nodes if nd["compromised"]]
        for i in range(len(comp_ids)):
            for j in range(i + 1, len(comp_ids)):
                a, b = comp_ids[i], comp_ids[j]
                g = math.gcd(moduli[a], moduli[b])
                if 1 < g < moduli[a]:
                    edges.append({"source": a, "target": b, "shared_prime": str(g), "shared_bits": g.bit_length()})

    # Demonstrate live end-to-end ciphertext decryption on the first compromised key!
    intercept_demo: dict[str, Any] | None = None
    for nd in nodes:
        if nd["compromised"] and nd.get("recovered_d"):
            n_val = int(nd["n"])
            enc = rsa_encrypt_text(plaintext, n_val, e)
            dec = rsa_decrypt_text(enc["cipher_blocks"], int(nd["recovered_d"]), n_val, enc["block_bytes"], enc["raw_byte_len"])
            intercept_demo = {
                "target_label": nd["label"],
                "target_id": nd["id"],
                "n": nd["n"],
                "e": nd["e"],
                "recovered_d": nd["recovered_d"],
                "shared_prime": nd["shared_factor"],
                **enc,
                "decrypted_plaintext": dec,
                "decryption_verified": dec == plaintext,
            }
            break

    # Compact tree structure for interactive Tree Visualization (bit-lengths & shortened previews)
    tree_viz = []
    for lvl_idx, (p_lvl, r_lvl) in enumerate(zip(ptree, rtree)):
        tree_viz.append({
            "level": lvl_idx,
            "nodes": [
                {
                    "index": i,
                    "prod_bits": pv.bit_length(),
                    "rem_bits": rv.bit_length(),
                    "compromised": (lvl_idx == 0 and nodes[i]["compromised"]),
                    "label": nodes[i]["label"] if lvl_idx == 0 else f"P({lvl_idx},{i})",
                }
                for i, (pv, rv) in enumerate(zip(p_lvl, r_lvl))
            ],
        })

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return {
        "attack": "batch_gcd",
        "elapsed_ms": elapsed_ms,
        "fleet_size": len(nodes),
        "compromised_count": sum(1 for nd in nodes if nd["compromised"]),
        "shared_cluster_count": len(shared_prime_map),
        "nodes": nodes,
        "edges": edges,
        "tree_levels": tree_viz,
        "intercept_demo": intercept_demo,
    }


# ---------------------------------------------------------------------------
# 2. Wiener's Continued Fraction Attack (Small Private Exponent d < N^{1/4}/3)
# ---------------------------------------------------------------------------
def _generate_wiener_key(bits: int, seed: int) -> dict[str, int]:
    rng = random.Random(seed)
    pbits = bits // 2
    qbits = bits - pbits
    while True:
        p = _random_prime(pbits, rng)
        q = _random_prime(qbits, rng)
        if p > q:
            p, q = q, p
        if p == q or q >= 2 * p:
            continue
        n = p * q
        phi = (p - 1) * (q - 1)
        # Choose d strictly inside Wiener's bound: d < (1/3) * N^(1/4)
        max_d = max(7, int(math.isqrt(math.isqrt(n)) // 3))
        if max_d <= 5:
            continue
        for _ in range(200):
            d = rng.randrange(max(5, max_d // 3), max_d) | 1
            if math.gcd(d, phi) == 1:
                e = pow(d, -1, phi)
                return {"n": n, "p": p, "q": q, "e": e, "d": d, "phi": phi}


def run_wiener_attack(
    bits: int = 96,
    seed: int = 42,
    plaintext: str = "课程汇报定于周五下午三点举行。",
    custom_n: str | None = None,
    custom_e: str | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    bits = max(48, min(256, int(bits)))

    if custom_n and custom_e:
        n = int(str(custom_n).strip())
        e = int(str(custom_e).strip())
        if n < 15 or e <= 1 or e >= n:
            raise ValueError("自定义 RSA 公钥需满足 N >= 15 且 1 < e < N")
        true_d = None
    else:
        key = _generate_wiener_key(bits, int(seed))
        n, e, true_d = key["n"], key["e"], key["d"]

    enc = rsa_encrypt_text(plaintext, n, e)

    # Exact continued fraction expansion of e / n
    num, den = e, n
    h_prev, h = 0, 1
    k_prev, k = 1, 0
    convergents: list[dict[str, Any]] = []
    recovered: dict[str, Any] | None = None
    step = 0

    while den > 0 and step < 260:
        q_cf, r_cf = divmod(num, den)
        num, den = den, r_cf
        h_prev, h = h, q_cf * h + h_prev
        k_prev, k = k, q_cf * k + k_prev
        step += 1

        cand_k, cand_d = h, k
        # Exact rational error |e/n - k/d| = |e*d - k*n| / (n*d)
        err_num = abs(e * cand_d - cand_k * n)
        err_den = n * cand_d
        if err_num == 0:
            log10_err = -float(n.bit_length()) * 0.301
        else:
            log10_err = round(math.log10(err_num) - math.log10(err_den), 3)
        legendre_bound_log10 = round(-math.log10(2.0 * cand_d * cand_d), 3) if cand_d > 0 else 0.0

        status = "skip"
        cand_p = None
        cand_q = None
        if cand_k > 0 and cand_d > 0:
            ed_1 = e * cand_d - 1
            if ed_1 > 0 and ed_1 % cand_k == 0:
                phi_c = ed_1 // cand_k
                s_sum = n - phi_c + 1
                disc = s_sum * s_sum - 4 * n
                if disc >= 0:
                    sq = math.isqrt(disc)
                    if sq * sq == disc and (s_sum + sq) % 2 == 0:
                        p_c = (s_sum - sq) // 2
                        q_c = (s_sum + sq) // 2
                        if p_c > 1 and q_c > 1 and p_c * q_c == n:
                            status = "cracked"
                            cand_p, cand_q = sorted((p_c, q_c))
                            recovered = {
                                "p": str(cand_p),
                                "q": str(cand_q),
                                "d": str(cand_d),
                                "k": str(cand_k),
                                "phi": str(phi_c),
                                "convergent_step": step,
                            }
                        else:
                            status = "root_mismatch"
                    else:
                        status = "non_square_disc"
                else:
                    status = "neg_disc"
            else:
                status = "not_divisible"

        convergents.append({
            "step": step,
            "a_i": str(q_cf),
            "k": str(cand_k),
            "d": str(cand_d),
            "d_bits": cand_d.bit_length(),
            "log10_error": round(log10_err, 3),
            "legendre_bound_log10": legendre_bound_log10,
            "inside_legendre": log10_err <= legendre_bound_log10,
            "status": status,
        })
        if recovered is not None:
            break

    decrypted = None
    verified = False
    if recovered is not None:
        decrypted = rsa_decrypt_text(enc["cipher_blocks"], int(recovered["d"]), n, enc["block_bytes"], enc["raw_byte_len"])
        verified = decrypted == plaintext

    wiener_threshold = int(math.isqrt(math.isqrt(n)) // 3)
    return {
        "attack": "wiener",
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "n": str(n),
        "bits": n.bit_length(),
        "e": str(e),
        "wiener_bound_d": str(wiener_threshold),
        "wiener_bound_bits": wiener_threshold.bit_length(),
        "cracked": recovered is not None,
        "recovered": recovered,
        "convergents": convergents,
        **enc,
        "decrypted_plaintext": decrypted,
        "decryption_verified": verified,
    }


# ---------------------------------------------------------------------------
# 3. Live Weak-Key End-to-End Exploit (Close Primes / Smooth p-1)
# ---------------------------------------------------------------------------
def run_weak_key_exploit(
    weakness: str = "close",
    bits: int = 80,
    seed: int = 42,
    plaintext: str = "课程汇报定于周五下午三点举行。",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    bits = max(32, min(128, int(bits)))
    e = 65537
    profile = "close" if weakness == "close" else "smooth_minus"
    sample = generate_semiprime(bits=bits, profile=profile, seed=int(seed))
    n = int(sample["n"])
    p_true, q_true = int(sample["p"]), int(sample["q"])
    # Ensure gcd(e, phi) == 1
    while math.gcd(e, (p_true - 1) * (q_true - 1)) != 1:
        e += 2

    enc = rsa_encrypt_text(plaintext, n, e)

    # Exploit using the matching attack
    steps_taken = 0
    recovered_p = None
    if profile == "close":
        a = math.isqrt(n)
        if a * a < n:
            a += 1
        for _ in range(50_000):
            steps_taken += 1
            delta = a * a - n
            b = math.isqrt(delta)
            if b * b == delta and 1 < a - b < n:
                recovered_p = a - b
                break
            a += 1
    else:
        from .primes import primes_up_to
        p_list = primes_up_to(2000)
        for base_init in (2, 3, 5, 7):
            val = base_init
            for pr in p_list:
                pw = pr
                while pw * pr <= 2000:
                    pw *= pr
                steps_taken += 1
                val = pow(val, pw, n)
                g = math.gcd(val - 1, n)
                if 1 < g < n:
                    recovered_p = g
                    break
                if g == n:
                    break
            if recovered_p:
                break

    recovered_d = None
    decrypted = None
    verified = False
    if recovered_p:
        p_f, q_f = sorted((recovered_p, n // recovered_p))
        phi = (p_f - 1) * (q_f - 1)
        recovered_d = pow(e, -1, phi)
        decrypted = rsa_decrypt_text(enc["cipher_blocks"], recovered_d, n, enc["block_bytes"], enc["raw_byte_len"])
        verified = decrypted == plaintext

    return {
        "attack": f"weak_{profile}",
        "weakness": weakness,
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "steps_taken": steps_taken,
        "n": str(n),
        "bits": n.bit_length(),
        "e": str(e),
        "cracked": recovered_d is not None,
        "recovered_p": str(recovered_p) if recovered_p else None,
        "recovered_q": str(n // recovered_p) if recovered_p else None,
        "recovered_d": str(recovered_d) if recovered_d else None,
        **enc,
        "decrypted_plaintext": decrypted,
        "decryption_verified": verified,
    }

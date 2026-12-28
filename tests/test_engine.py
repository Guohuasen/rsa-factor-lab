"""Verification suite for CrypTelescope cryptographic engines."""
from __future__ import annotations

import sys
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from crypto_engine.algorithms import execute_factorization
from crypto_engine.arena import compute_complexity_landscape, get_defense_acts, run_arena_race
from crypto_engine.attacks import run_batch_gcd_attack, run_weak_key_exploit, run_wiener_attack
from crypto_engine.primes import generate_semiprime
from crypto_engine.shor import run_shor_simulation


class TestCryptoEngines(unittest.TestCase):
    def test_all_seven_algorithms_factor_with_crt(self):
        # 1. Pollard rho with CRT rho graph
        s_rho = generate_semiprime(24, "visual_small", seed=42)
        res_rho = execute_factorization(s_rho["n"], "rho", params={"brent": False}, seed=42)
        self.assertEqual(res_rho["status"], "factored")
        self.assertTrue(res_rho["verified"])
        self.assertTrue(res_rho["crt_available"])
        self.assertIn("crt_rho_graph", res_rho["viz"])
        self.assertGreater(res_rho["viz"]["crt_rho_graph"]["cycle_length"], 0)

        # 2. ECM with dual elliptic curves & exact small prime group orders
        s_ecm = generate_semiprime(22, "visual_small", seed=17)
        res_ecm = execute_factorization(s_ecm["n"], "ecm", params={"B1": 60, "curves": 30}, seed=42)
        self.assertEqual(res_ecm["status"], "factored")
        self.assertTrue(res_ecm["crt_available"])
        winning = res_ecm["viz"]["curves"][-1]
        self.assertEqual(winning["status"], "factor_found")
        self.assertIn("crt_curve", winning)
        self.assertIsNotNone(winning["crt_curve"]["order_p"])

        # 3. QS with sieve snapshot & GF(2) elimination steps
        s_qs = generate_semiprime(26, "balanced", seed=9)
        res_qs = execute_factorization(s_qs["n"], "qs", params={"B": 80, "interval": 140}, seed=42)
        self.assertEqual(res_qs["status"], "factored")
        self.assertIsNotNone(res_qs["viz"]["sieve_snapshot"])
        self.assertGreater(len(res_qs["viz"]["elimination_steps"]), 0)

        # 4. Fermat on close primes
        s_ferm = generate_semiprime(64, "close", seed=42)
        res_ferm = execute_factorization(s_ferm["n"], "fermat", seed=42)
        self.assertEqual(res_ferm["status"], "factored")
        self.assertGreater(len(res_ferm["viz"]["steps"]), 0)

        # 5. Pollard p-1 on smooth_minus
        s_pm1 = generate_semiprime(48, "smooth_minus", seed=42)
        res_pm1 = execute_factorization(s_pm1["n"], "pminus1", params={"B1": 1000}, seed=42)
        self.assertEqual(res_pm1["status"], "factored")
        self.assertIn("crt_group", res_pm1["viz"])

        # 6. Williams p+1 on smooth_plus
        s_pp1 = generate_semiprime(40, "smooth_plus", seed=42)
        res_pp1 = execute_factorization(s_pp1["n"], "pplus1", params={"B1": 1000}, seed=42)
        self.assertEqual(res_pp1["status"], "factored")
        self.assertIn("crt_lucas", res_pp1["viz"])

        # 7. Trial division on small factor
        s_tr = generate_semiprime(28, "small", seed=42)
        res_tr = execute_factorization(s_tr["n"], "trial", seed=42)
        self.assertEqual(res_tr["status"], "factored")

    def test_rsa_attack_sandbox_decrypts_plaintext(self):
        msg = "Hello CrypTelescope 密码学期末大作业 2026!"
        bg = run_batch_gcd_attack(fleet_size=14, bits=64, seed=42, plaintext=msg)
        self.assertGreaterEqual(bg["compromised_count"], 4)
        self.assertTrue(bg["intercept_demo"]["decryption_verified"])

        wi = run_wiener_attack(bits=96, seed=42, plaintext=msg)
        self.assertTrue(wi["cracked"])
        self.assertTrue(wi["decryption_verified"])
        self.assertGreater(len(wi["convergents"]), 2)

        wk = run_weak_key_exploit(weakness="close", bits=80, seed=42, plaintext=msg)
        self.assertTrue(wk["cracked"])
        self.assertTrue(wk["decryption_verified"])

    def test_shor_and_arena_and_landscape(self):
        sh = run_shor_simulation(n=21, a=2)
        self.assertEqual(sh["period_r"], 6)
        self.assertEqual(sh["factors"], [3, 7])
        self.assertTrue(sh["success"])
        self.assertGreater(len(sh["top_peaks"]), 0)

        s = generate_semiprime(36, "close", seed=42)
        race = run_arena_race(s["n"], ["fermat", "rho", "trial"], time_limit=1.5)
        self.assertIsNotNone(race["winner"])
        self.assertEqual(race["winner"]["status"], "factored")

        ls = compute_complexity_landscape(run_live_benchmarks=True)
        self.assertEqual(len(ls["surface_mesh"]), len(ls["bit_grid"]))
        self.assertGreater(len(ls["measured_points"]), 5)

        acts = get_defense_acts()
        self.assertEqual(len(acts), 6)

    def test_budget_exceeded_preserves_partial_viz(self):
        s_hard = generate_semiprime(120, "balanced", seed=42)
        for algo in ("rho", "ecm", "qs", "fermat", "pminus1", "pplus1", "trial"):
            res = execute_factorization(
                s_hard["n"],
                algo,
                params={"brent": False, "B1": 200, "curves": 12, "B": 120},
                seed=42,
                time_limit=1.0,
                max_ops=8000,
                known_p=s_hard["p"],
                known_q=s_hard["q"],
            )
            self.assertIn(res["status"], ("max_ops", "time_limit", "exhausted"))
            viz = res["viz"]
            self.assertTrue(bool(viz), f"{algo} lost viz payload on budget stop")
            if algo == "qs":
                self.assertIsInstance(viz.get("B"), int)
                self.assertGreater(len(viz.get("factor_base", [])), 0)
                self.assertIsNotNone(viz.get("sieve_snapshot"))
            elif algo == "ecm":
                self.assertGreater(len(viz.get("curves", [])), 0)
            else:
                self.assertGreater(len(viz.get("steps", [])), 0)

    def test_edge_numbers_and_arena_prime(self):
        # Prime input must include algorithm_name and not crash arena race
        for algo in ("rho", "ecm", "qs", "fermat", "pminus1", "pplus1", "trial"):
            res = execute_factorization("1000000007", algo, seed=42)
            self.assertEqual(res["status"], "prime")
            self.assertTrue(bool(res.get("algorithm_name")))
            self.assertFalse(res["crt_available"])

        prime_race = run_arena_race("1000000007", ["rho", "ecm", "qs", "fermat", "trial"], time_limit=1.0)
        self.assertIsNone(prime_race["winner"])
        self.assertEqual(len(prime_race["rankings"]), 5)
        for r in prime_race["rankings"]:
            self.assertEqual(r["status"], "prime")
            self.assertTrue(bool(r["algorithm_name"]))

        # Perfect square p^2 must NOT falsely claim CRT decomposition (gcd(p, p) != 1).
        # Note: for Williams p+1, V_k - 2 = alpha^{-k}(alpha^k - 1)^2 is always divisible by p^2
        # whenever it is divisible by p, so p+1 mathematically returns exhausted on p^2.
        for algo in ("rho", "ecm", "qs", "fermat", "pminus1", "pplus1", "trial"):
            res_sq = execute_factorization("10201", algo, seed=42)
            self.assertFalse(res_sq["crt_available"], f"{algo} falsely marked CRT available for p^2")
            if algo == "pplus1":
                self.assertEqual(res_sq["status"], "exhausted")
            else:
                self.assertEqual(res_sq["status"], "factored")
                self.assertEqual(res_sq["factors"], ["101", "101"])
            if algo == "qs":
                self.assertIsInstance(res_sq["viz"].get("B"), int)

        # Even N and tiny N=15 fast-paths carry clean metadata
        for n_str in ("100", "15"):
            res_qs = execute_factorization(n_str, "qs", seed=42)
            self.assertEqual(res_qs["status"], "factored")
            self.assertIsInstance(res_qs["viz"].get("B"), int)
            res_pp1 = execute_factorization(n_str, "pplus1", seed=42)
            self.assertEqual(res_pp1["status"], "factored")
            if n_str == "15":
                self.assertGreaterEqual(len(res_pp1["viz"].get("steps", [])), 1)

    def test_sample_generator_all_profiles_and_bit_widths(self):
        profiles = ("balanced", "close", "small", "smooth_minus", "smooth_plus", "visual_small")
        for prof in profiles:
            for bits in (14, 16, 20, 24, 32, 48, 64, 96, 128):
                s = generate_semiprime(bits, prof, seed=42)
                n_val = int(s["n"])
                self.assertEqual(int(s["p"]) * int(s["q"]), n_val)
                if prof == "visual_small":
                    self.assertTrue(14 <= s["bits"] <= 28)
                else:
                    self.assertEqual(s["bits"], bits)

    def test_shor_all_presets_and_good_bases(self):
        preset_defaults = {15: 7, 21: 2, 33: 5, 35: 2, 55: 2, 77: 2, 91: 2, 143: 5}
        for n_val, a_def in preset_defaults.items():
            res = run_shor_simulation(n=n_val, a=a_def)
            self.assertTrue(res["success"], f"Shor default failed for N={n_val}, a={a_def}")
            self.assertEqual(len(res["factors"]), 2)
            self.assertEqual(res["factors"][0] * res["factors"][1], n_val)
            self.assertGreater(len(res["good_bases"]), 0)
            for gb in res["good_bases"][:6]:
                sub = run_shor_simulation(n=n_val, a=gb)
                self.assertTrue(sub["success"], f"Shor good_base failed for N={n_val}, a={gb}")

    def test_ecm_all_curves_crt_and_fracture_asymmetry(self):
        s_hard = generate_semiprime(56, "balanced", seed=42)
        res = execute_factorization(
            s_hard["n"],
            "ecm",
            params={"B1": 250, "curves": 18},
            seed=42,
            time_limit=2.0,
            max_ops=400_000,
            known_p=s_hard["p"],
            known_q=s_hard["q"],
        )
        self.assertTrue(res["crt_available"])
        curves = res["viz"]["curves"]
        self.assertGreater(len(curves), 6)
        for c in curves:
            self.assertIn("crt_curve", c, f"Curve E#{c['curve']} missing crt_curve")
        # Also verify a winning ECM curve exhibits true single-side infinity fracture
        s_win = generate_semiprime(36, "balanced", seed=17)
        res_win = execute_factorization(
            s_win["n"],
            "ecm",
            params={"B1": 600, "curves": 30},
            seed=42,
            time_limit=3.0,
            max_ops=800_000,
        )
        self.assertEqual(res_win["status"], "factored")
        win_curve = res_win["viz"]["curves"][-1]
        if win_curve["status"] == "factor_found":
            frac_step = win_curve["steps"][-1]
            self.assertTrue(frac_step.get("fracture"))
            self.assertNotEqual(
                bool(frac_step["crt"]["inf_p"]),
                bool(frac_step["crt"]["inf_q"]),
                "ECM fracture step must reach infinity on exactly one CRT side",
            )

    def test_uniform_sampling_continuity(self):
        # Verify Pollard rho, Trial, and Fermat span their full run without head-only teleport gaps
        s64 = generate_semiprime(64, "balanced", seed=11)
        res_rho = execute_factorization(s64["n"], "rho", params={"brent": True}, seed=11, max_ops=1_500_000)
        self.assertEqual(res_rho["status"], "factored")
        rho_steps = res_rho["viz"]["steps"]
        if len(rho_steps) >= 50:
            max_iter = rho_steps[-1]["iter"]
            mid_iter = rho_steps[len(rho_steps) // 2]["iter"]
            self.assertGreater(mid_iter, max_iter * 0.15)

        res_trial = execute_factorization(s64["n"], "trial", seed=11, max_ops=120_000, time_limit=1.0)
        tr_steps = res_trial["viz"]["steps"]
        self.assertGreater(len(tr_steps), 30)
        self.assertGreater(tr_steps[len(tr_steps) // 2]["step"], tr_steps[-1]["step"] * 0.15)

        res_ferm = execute_factorization(s64["n"], "fermat", seed=11, max_ops=120_000, time_limit=1.0)
        fm_steps = res_ferm["viz"]["steps"]
        self.assertGreater(len(fm_steps), 30)
        self.assertGreater(fm_steps[len(fm_steps) // 2]["step"], fm_steps[-1]["step"] * 0.15)


if __name__ == "__main__":
    unittest.main()

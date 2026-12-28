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


if __name__ == "__main__":
    unittest.main()

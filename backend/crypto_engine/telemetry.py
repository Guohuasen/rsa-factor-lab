"""Unified big-integer arithmetic metering and execution trace collector."""
from __future__ import annotations

import math
import random
import time
from collections import Counter
from typing import Any, Callable


class BudgetExceeded(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


class ArithmeticMeter:
    """Instrument every big-integer operation with exact counts, timings, and budgets."""

    def __init__(
        self,
        n: int,
        algorithm: str,
        seed: int = 42,
        time_limit: float = 4.0,
        max_ops: int = 300_000,
        trace_limit: int = 400,
        cancel: Callable[[], bool] | None = None,
        progress_cb: Callable[[dict[str, Any]], None] | None = None,
    ):
        self.n = int(n)
        self.algorithm = algorithm
        self.seed = int(seed)
        self.rng = random.Random(self.seed)
        self.time_limit = max(0.05, float(time_limit))
        self.max_ops = max(100, int(max_ops))
        self.trace_limit = max(0, int(trace_limit))
        self._cancel = cancel
        self._progress_cb = progress_cb

        self.started_at = time.perf_counter()
        self.deadline = self.started_at + self.time_limit
        self.counts: Counter[str] = Counter()
        self.total_ops = 0
        self.arithmetic_ns = 0
        self.peak_bits = self.n.bit_length()
        self.trace: list[dict[str, Any]] = []
        self._last_progress_at = self.started_at

    def elapsed_ms(self) -> float:
        return (time.perf_counter() - self.started_at) * 1000.0

    def check(self) -> None:
        if self._cancel and self._cancel():
            raise BudgetExceeded("cancelled")
        now = time.perf_counter()
        if now >= self.deadline:
            raise BudgetExceeded("time_limit")
        if self.total_ops >= self.max_ops:
            raise BudgetExceeded("max_ops")
        if self._progress_cb and (now - self._last_progress_at) >= 0.06:
            self._last_progress_at = now
            self._progress_cb({
                "algorithm": self.algorithm,
                "ops": self.total_ops,
                "elapsed_ms": round((now - self.started_at) * 1000.0, 2),
                "counts": dict(self.counts),
            })

    def _record(self, op: str, a: int, b: int | None, res: int, dt_ns: int) -> int:
        self.total_ops += 1
        self.counts[op] += 1
        self.arithmetic_ns += dt_ns
        bits_a = abs(a).bit_length()
        bits_b = abs(b).bit_length() if b is not None else 0
        bits_r = abs(res).bit_length()
        if bits_r > self.peak_bits:
            self.peak_bits = bits_r
        if bits_a > self.peak_bits:
            self.peak_bits = bits_a
        if self.trace_limit > 0 and len(self.trace) < self.trace_limit:
            # Keep dense early trace and strided trace later
            if len(self.trace) < 120 or (self.total_ops % max(1, self.max_ops // 600)) == 0 or op == "gcd":
                self.trace.append({
                    "op_id": self.total_ops,
                    "op": op,
                    "a_bits": bits_a,
                    "b_bits": bits_b,
                    "res_bits": bits_r,
                    "dt_us": round(dt_ns / 1000.0, 2),
                    "t_ms": round(self.elapsed_ms(), 3),
                })
        if (self.total_ops & 255) == 0:
            self.check()
        return res

    def add(self, a: int, b: int) -> int:
        t0 = time.perf_counter_ns()
        r = a + b
        return self._record("add", a, b, r, time.perf_counter_ns() - t0)

    def sub(self, a: int, b: int) -> int:
        t0 = time.perf_counter_ns()
        r = a - b
        return self._record("sub", a, b, r, time.perf_counter_ns() - t0)

    def mul(self, a: int, b: int) -> int:
        t0 = time.perf_counter_ns()
        r = a * b
        return self._record("mul", a, b, r, time.perf_counter_ns() - t0)

    def sqr(self, a: int) -> int:
        t0 = time.perf_counter_ns()
        r = a * a
        return self._record("sqr", a, None, r, time.perf_counter_ns() - t0)

    def mod(self, a: int, m: int | None = None) -> int:
        m = self.n if m is None else m
        t0 = time.perf_counter_ns()
        r = a % m
        return self._record("mod", a, m, r, time.perf_counter_ns() - t0)

    def mulmod(self, a: int, b: int, m: int | None = None) -> int:
        m = self.n if m is None else m
        t0 = time.perf_counter_ns()
        r = (a * b) % m
        return self._record("mulmod", a, b, r, time.perf_counter_ns() - t0)

    def sqrmod(self, a: int, m: int | None = None) -> int:
        m = self.n if m is None else m
        t0 = time.perf_counter_ns()
        r = (a * a) % m
        return self._record("sqrmod", a, m, r, time.perf_counter_ns() - t0)

    def powmod(self, a: int, e: int, m: int | None = None) -> int:
        m = self.n if m is None else m
        t0 = time.perf_counter_ns()
        r = pow(a, e, m)
        return self._record("powmod", a, e, r, time.perf_counter_ns() - t0)

    def gcd(self, a: int, b: int | None = None) -> int:
        b = self.n if b is None else b
        t0 = time.perf_counter_ns()
        r = math.gcd(a, b)
        return self._record("gcd", a, b, r, time.perf_counter_ns() - t0)

    def inv(self, a: int, m: int | None = None) -> int:
        m = self.n if m is None else m
        t0 = time.perf_counter_ns()
        r = pow(a, -1, m)
        return self._record("inv", a, m, r, time.perf_counter_ns() - t0)

    def isqrt(self, a: int) -> int:
        t0 = time.perf_counter_ns()
        r = math.isqrt(a)
        return self._record("isqrt", a, None, r, time.perf_counter_ns() - t0)

    def floordiv(self, a: int, b: int) -> int:
        t0 = time.perf_counter_ns()
        r = a // b
        return self._record("floordiv", a, b, r, time.perf_counter_ns() - t0)

    def summary(self) -> dict[str, Any]:
        return {
            "total_ops": self.total_ops,
            "elapsed_ms": round(self.elapsed_ms(), 3),
            "arithmetic_ms": round(self.arithmetic_ns / 1_000_000.0, 3),
            "peak_bits": self.peak_bits,
            "counts": dict(self.counts),
            "mul_sqr_ops": (
                self.counts["mul"]
                + self.counts["sqr"]
                + self.counts["mulmod"]
                + self.counts["sqrmod"]
            ),
        }

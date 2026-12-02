"""In-process operational metrics (no NPI). Production would export these."""

from __future__ import annotations

import threading
from collections import defaultdict


class Metrics:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.counters: dict[str, int] = defaultdict(int)
        self.samples: dict[str, list[float]] = defaultdict(list)

    def inc(self, name: str, n: int = 1) -> None:
        with self._lock:
            self.counters[name] += n

    def observe(self, name: str, value: float) -> None:
        with self._lock:
            s = self.samples[name]
            s.append(value)
            if len(s) > 1000:
                del s[: len(s) - 1000]

    def snapshot(self) -> dict:
        with self._lock:
            out = {"counters": dict(self.counters), "latency": {}}
            for k, v in self.samples.items():
                if v:
                    srt = sorted(v)
                    out["latency"][k] = {"count": len(srt), "p50": srt[len(srt) // 2], "p95": srt[min(len(srt) - 1, int(len(srt) * 0.95))]}
            return out


metrics = Metrics()

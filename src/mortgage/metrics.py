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


    def prometheus(self, gauges: dict[str, float] | None = None) -> str:
        """Prometheus text exposition (v0.0.4). Names are prefixed `verdict_`; latency is a summary over the
        last 1000 samples of this process. `gauges` are point-in-time values supplied by the caller."""
        snap = self.snapshot()
        with self._lock:
            sums = {k: sum(v) for k, v in self.samples.items()}
        lines: list[str] = []
        for name, value in sorted(snap["counters"].items()):
            metric = f"verdict_{_clean(name)}_total"
            lines += [f"# TYPE {metric} counter", f"{metric} {value}"]
        for name, s in sorted(snap["latency"].items()):
            metric = f"verdict_{_clean(name)}"
            lines += [f"# TYPE {metric} summary", f'{metric}{{quantile="0.5"}} {s["p50"]}', f'{metric}{{quantile="0.95"}} {s["p95"]}',
                      f"{metric}_sum {sums.get(name, 0.0)}", f"{metric}_count {s['count']}"]
        for name, value in sorted((gauges or {}).items()):
            metric = f"verdict_{_clean(name)}"
            lines += [f"# TYPE {metric} gauge", f"{metric} {value}"]
        return "\n".join(lines) + "\n"


def _clean(name: str) -> str:
    return "".join(c if c.isalnum() or c == "_" else "_" for c in name)


metrics = Metrics()

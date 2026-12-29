from __future__ import annotations

from dataclasses import dataclass
from time import perf_counter
from typing import Any


@dataclass
class StageTimer:
    started: float
    stages: dict[str, float]

    @classmethod
    def start(cls) -> "StageTimer":
        return cls(perf_counter(), {})

    def mark(self, stage: str) -> None:
        self.stages[stage] = round((perf_counter() - self.started) * 1000, 2)

    def result(self) -> dict[str, Any]:
        return {
            "stageMs": self.stages,
            "totalMs": round((perf_counter() - self.started) * 1000, 2),
        }


class Benchmark:
    def __init__(self) -> None:
        self.samples: list[dict[str, Any]] = []

    def record(self, utterance: str, result: dict[str, Any]) -> None:
        self.samples.append({
            "utterance": utterance,
            "stageMs": result.get("stageMs", {}),
            "totalMs": result.get("totalMs", 0),
        })

    def summary(self) -> dict[str, Any]:
        totals = [float(item["totalMs"]) for item in self.samples]
        return {
            "runs": len(totals),
            "averageMs": round(sum(totals) / len(totals), 2) if totals else 0,
            "maxMs": round(max(totals), 2) if totals else 0,
            "samples": self.samples[-100:],
        }

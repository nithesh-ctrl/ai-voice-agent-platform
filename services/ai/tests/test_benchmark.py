import time
import unittest

from app.config import Settings
from app.pipeline import VoicePipeline


class BenchmarkTests(unittest.TestCase):
    def test_vad_benchmark_records_latency(self) -> None:
        pipeline = VoicePipeline(Settings.from_env())
        pcm = (0).to_bytes(2, "little", signed=True) * 4096
        started = time.perf_counter()
        for _ in range(100):
            pipeline._is_speech(pcm)
        elapsed_ms = (time.perf_counter() - started) * 1000
        self.assertLess(elapsed_ms, 1000)


if __name__ == "__main__":
    unittest.main()

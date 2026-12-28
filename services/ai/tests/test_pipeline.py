import math
import unittest

from app.config import Settings
from app.pipeline import VoicePipeline


def pcm_frame(amplitude: float = 0.0) -> bytes:
    samples = [
        int(amplitude * 32767 * math.sin(2 * math.pi * 440 * index / 16000))
        for index in range(4096)
    ]
    return b"".join(value.to_bytes(2, "little", signed=True) for value in samples)


class VoicePipelineTests(unittest.TestCase):
    def setUp(self) -> None:
        settings = Settings.from_env()
        self.pipeline = VoicePipeline(settings)

    def test_vad_detects_speech_and_silence(self) -> None:
        for _ in range(6):
            self.assertFalse(self.pipeline.append_pcm("vad-session", pcm_frame(0.2)))
        ended = False
        for _ in range(6):
            ended = self.pipeline.append_pcm("vad-session", pcm_frame(0.0))
        self.assertTrue(ended)
        speech = self.pipeline.take_speech("vad-session")
        self.assertGreater(len(speech), 0)

    def test_sessions_are_isolated_and_close_cleanly(self) -> None:
        self.pipeline.append_pcm("session-a", pcm_frame(0.2))
        self.pipeline.append_pcm("session-b", pcm_frame(0.1))
        self.pipeline.close_session("session-a")
        self.assertNotIn("session-a", self.pipeline.sessions)
        self.assertIn("session-b", self.pipeline.sessions)


if __name__ == "__main__":
    unittest.main()

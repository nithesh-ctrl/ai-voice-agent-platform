import asyncio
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


class PipelineHarnessTests(unittest.TestCase):
    def test_ten_consecutive_turns_keep_session_isolated(self) -> None:
        settings = Settings.from_env()
        pipeline = VoicePipeline(settings)
        pipeline.transcribe = lambda pcm: asyncio.sleep(0, result="hello")  # type: ignore[method-assign]
        pipeline.generate = lambda session_id, text: asyncio.sleep(0, result=f"response {text}")  # type: ignore[method-assign]
        pipeline.synthesize = lambda text: asyncio.sleep(0, result=b"RIFF")  # type: ignore[method-assign]

        async def run() -> None:
            for turn in range(10):
                for _ in range(6):
                    await pipeline.process("session-a", pcm_frame(0.2))
                result = None
                for _ in range(6):
                    result = await pipeline.process("session-a", pcm_frame(0.0))
                    if result is not None:
                        break
                self.assertIsNotNone(result)
                self.assertEqual(result["turnCount"], turn + 1)
            pipeline.append_pcm("session-b", pcm_frame(0.2))
            self.assertEqual(pipeline.get_metrics("session-a")["turnCount"], 10)
            self.assertEqual(pipeline.get_metrics("session-b")["turnCount"], 0)

        asyncio.run(run())

    def test_no_speech_and_restart_cleanup(self) -> None:
        settings = Settings.from_env()
        pipeline = VoicePipeline(settings)
        pipeline.append_pcm("restart-session", pcm_frame(0.2))
        pipeline.close_session("restart-session")
        self.assertNotIn("restart-session", pipeline.sessions)

    def test_barge_in_and_retry_control(self) -> None:
        from app.voice_control import VoiceControl
        control = VoiceControl()
        session = control.get("barge-session")
        self.assertTrue(session.barge_in()["cancelTts"])
        self.assertFalse(session.active_tts)
        self.assertTrue(session.retry())
        self.assertTrue(session.retry())
        session.reset_retry()
        self.assertEqual(session.retry_count, 0)


if __name__ == "__main__":
    unittest.main()

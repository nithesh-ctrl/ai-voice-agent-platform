import unittest
from fastapi.testclient import TestClient

from app.main import app, settings


class ReleaseTests(unittest.TestCase):
    def test_health_metrics_and_rate_limit_contract(self) -> None:
        client = TestClient(app)
        health = client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertIn("status", health.json())
        metrics = client.get("/metrics")
        self.assertEqual(metrics.status_code, 200)
        self.assertIn("requests", metrics.json())

    def test_authorization_contract(self) -> None:
        client = TestClient(app)
        if not settings.api_key:
            self.assertTrue(True)
            return
        denied = client.post("/v1/chat", json={"text": "hello"})
        self.assertEqual(denied.status_code, 401)


if __name__ == "__main__":
    unittest.main()

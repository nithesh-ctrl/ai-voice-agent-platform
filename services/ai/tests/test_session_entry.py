import unittest

from fastapi.testclient import TestClient

from app.main import app, settings


class SessionEntryTests(unittest.TestCase):
    def test_valid_and_invalid_mobile_session_entry(self) -> None:
        client = TestClient(app)
        valid = client.post(
            "/v1/session/entry",
            json={"token": settings.mobile_session_token, "room_id": "demo-room"},
        )
        self.assertEqual(valid.status_code, 200)
        self.assertEqual(valid.json()["agentId"], settings.mobile_agent_id)
        self.assertEqual(valid.json()["roomId"], "demo-room")

        invalid = client.post(
            "/v1/session/entry",
            json={"token": "wrong-token", "room_id": "demo-room"},
        )
        self.assertEqual(invalid.status_code, 401)


if __name__ == "__main__":
    unittest.main()

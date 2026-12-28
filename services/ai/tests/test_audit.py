import unittest

from app.audit import AuditLog


class AuditTests(unittest.TestCase):
    def test_audit_is_redacted_and_session_scoped(self) -> None:
        audit = AuditLog(retention_limit=2)
        audit.record("session-a", "gym_hours", "success", 12.2, "correlation-a")
        audit.record("session-b", "gym_hours", "error", 4.2, "correlation-b")
        events = audit.for_session("session-a")
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["sessionId"], "session-a")
        self.assertNotIn("api_token", str(events))


if __name__ == "__main__":
    unittest.main()

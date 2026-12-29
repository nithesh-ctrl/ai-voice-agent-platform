import asyncio
import unittest

from app.business import ActionResult, AdapterRegistry, AgentConfig, AgentConfigStore, BusinessError, BusinessService, GymAdapter


class TestAdapter(GymAdapter):
    async def execute(self, action: str, entities: dict, config: AgentConfig) -> ActionResult:
        return ActionResult(True, action, "test", {"tenant": config.tenant_id})


class SecondAdapter(GymAdapter):
    async def execute(self, action: str, entities: dict, config: AgentConfig) -> ActionResult:
        return ActionResult(True, action, "second adapter", {"agent": config.agent_id})


class BusinessTests(unittest.TestCase):
    def test_registry_validation_and_session_isolation(self) -> None:
        registry = AdapterRegistry()
        registry.register("gym", TestAdapter())
        configs = AgentConfigStore()
        configs.add(AgentConfig("agent-a", "gym", "Gym assistant", ("gym_hours",), "http://test", "secret", "tenant-a"))
        configs.add(AgentConfig("agent-b", "gym", "Gym assistant", ("gym_memberships",), "http://test", "secret", "tenant-b"))
        service = BusinessService(registry, configs)

        async def run() -> None:
            result = await service.execute("agent-a", "gym_hours", {})
            self.assertEqual(result.data["tenant"], "tenant-a")
            with self.assertRaises(BusinessError):
                await service.execute("agent-a", "gym_memberships", {})
            with self.assertRaises(BusinessError):
                await service.execute("agent-b", "gym_hours", {})

        asyncio.run(run())

    def test_unknown_action_and_missing_input_are_safe(self) -> None:
        async def run() -> None:
            adapter = GymAdapter()
            config = AgentConfig("agent", "gym", "Gym", ("gym_trial_enquiry",), "http://test", "secret", "tenant")
            with self.assertRaises(BusinessError):
                await adapter.execute("unknown", {}, config)
            with self.assertRaises(BusinessError):
                await adapter.execute("gym_trial_enquiry", {}, config)

        asyncio.run(run())

    def test_second_adapter_proves_extensibility(self) -> None:
        registry = AdapterRegistry()
        registry.register("second", SecondAdapter())
        configs = AgentConfigStore()
        configs.add(AgentConfig("second-agent", "second", "Second", ("gym_hours",), "http://test", "secret", "tenant"))
        service = BusinessService(registry, configs)

        async def run() -> None:
            result = await service.execute("second-agent", "gym_hours", {})
            self.assertEqual(result.message, "second adapter")
            self.assertEqual(result.data["agent"], "second-agent")

        asyncio.run(run())

    def test_pilot_onboarding_feedback_and_dashboard(self) -> None:
        from app.pilot import PilotOperations
        pilot = PilotOperations()
        onboarded = pilot.onboard("tenant-a", "Pilot A", "agent-a", "gym", ("gym_hours",))
        self.assertTrue(onboarded["ok"])
        pilot.add_feedback("tenant-a", 5, "Good conversation")
        dashboard = pilot.dashboard()
        self.assertEqual(dashboard["pilotTenants"], 1)
        self.assertEqual(dashboard["feedbackCount"], 1)
        self.assertEqual(dashboard["averageRating"], 5)


if __name__ == "__main__":
    unittest.main()

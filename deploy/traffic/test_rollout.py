"""Offline checks for nginx connections and in-flight requests during a release."""

from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

if __package__:
    from . import rollout
else:
    import rollout


class DrainTests(unittest.TestCase):
    def setUp(self):
        self.elapsed = 0
        self.active = 0
        self.ready = 200
        self.connections = ""
        clock = SimpleNamespace(monotonic=lambda: self.elapsed, sleep=self.tick)
        mocks = patch.multiple(
            rollout,
            time=clock,
            health=self.health,
            request=lambda port, path: (self.ready, {}),
            output=lambda *args: self.connections,
            log=lambda *args: None,
        )
        mocks.start()
        self.addCleanup(mocks.stop)

    def tick(self, seconds):
        self.elapsed += seconds

    def health(self, port):
        if port == rollout.MAIN_PORT:
            return "previous", self.active
        self.assertEqual(port, rollout.TEMP_PORT)
        return "serving", 0

    def drain(self, workers):
        rollout.drain(rollout.MAIN_PORT, "previous", rollout.TEMP_PORT, "serving", workers)

    def test_new_request_resets_quiet_period(self):
        def activity(seconds):
            self.tick(seconds)
            self.active = int(self.elapsed == 4)

        rollout.time.sleep = activity
        self.drain(set())
        self.assertEqual(self.elapsed, 10)

    def test_lost_readiness_aborts_drain(self):
        self.ready = 503
        with self.assertRaisesRegex(RuntimeError, "lost readiness"):
            self.drain(set())
        self.assertEqual(self.elapsed, 0)

    def test_timeout_preserves_active_instance(self):
        self.active = 1
        with patch.object(rollout, "DRAIN_BUDGET", 8):
            with self.assertRaisesRegex(RuntimeError, "still draining"):
                self.drain(set())

    @patch.object(Path, "exists", return_value=True)
    def test_shared_workers_may_finish_other_sites_but_must_forward_buffered_uploads(self, _exists):
        inbound = '0 0 127.0.0.1:28444 127.0.0.1:42711 users:(("nginx",pid=711,fd=10))'
        outbound = '0 0 127.0.0.1:50912 127.0.0.1:3598 users:(("nginx",pid=711,fd=11))'
        self.connections = inbound

        def upload(seconds):
            self.tick(seconds)
            if self.elapsed == 110:
                self.connections = inbound + "\n" + outbound.replace(":3598", ":8081")
            if self.elapsed == 120:
                self.connections = inbound + "\n" + outbound

        rollout.time.sleep = upload
        self.drain({711})
        self.assertEqual(self.elapsed, 124)

    @patch.object(Path, "exists", return_value=False)
    def test_worker_exit_does_not_clear_other_or_unattributed_nginx_connections(self, _exists):
        row = "0 0 127.0.0.1:50912 127.0.0.1:8081"

        def snapshot(*args):
            if self.elapsed < 6:
                return row + ' users:(("nginx",pid=712,fd=11))'
            if self.elapsed < 12:
                return row  # process metadata unavailable
            return row + ' users:(("other",pid=713,fd=12))'

        rollout.output = snapshot
        self.drain({711})
        self.assertEqual(self.elapsed, 16)

    def test_connections_from_different_workers_cannot_cancel_out(self):
        self.connections = (
            '0 0 127.0.0.1:28444 127.0.0.1:42711 users:(("nginx",pid=711,fd=10))\n'
            '0 0 127.0.0.1:50912 127.0.0.1:3598 users:(("nginx",pid=712,fd=11))'
        )
        self.assertTrue(rollout.gateway_pending(8081, {711, 712}))


if __name__ == "__main__":
    unittest.main()

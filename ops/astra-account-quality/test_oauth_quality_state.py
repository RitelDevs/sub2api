import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import oauth_gateway_borrow as worker


legacy = worker.candy.legacy


class StateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name)
        self.history = self.state / 'candy-history.json'
        self.last = self.state / 'last-run.json'
        legacy.save_private(self.history, [{'run_id': 'timer'}])
        legacy.save_private(self.last, {'run_id': 'timer'})
        (self.state / 'admin-key').write_text('fixture')

    def test_free_unsupported_model_precedes_initial_defaults(self):
        model = worker.candy.ASTRA_CANDY_MODEL
        account = {'credentials': {'plan_type': 'free', 'model_mapping': {'another': 'another'}},
                   'extra': {'openai_gateway_borrow_quality_pending': True}}
        self.assertEqual(worker.probe_skip_reason(account, model=model), 'unsupported_model')
        account['credentials']['model_mapping'][model] = model
        self.assertEqual(worker.probe_skip_reason(account, model=model), 'initial_defaults_pending')

    def test_wrong_user_cannot_create_lock(self):
        with patch.object(os, 'geteuid', return_value=os.geteuid() + 1), self.assertRaises(PermissionError):
            legacy.open_cycle_lock(self.state)
        self.assertFalse((self.state / 'cycle.lock').exists())

    def test_bad_history_stops_before_inventory(self):
        with patch.object(worker.candy, 'inventory') as inventory:
            for value in ('{', '{}', '[false]'):
                self.history.write_text(value)
                with self.assertRaises(ValueError):
                    worker.run_borrow(state_dir=self.state, apply=True)
            self.history.chmod(0o644)
            with self.assertRaises(PermissionError):
                worker.run_borrow(state_dir=self.state, apply=True)
            self.history.unlink()
            self.history.symlink_to(self.last)
            with self.assertRaises(PermissionError):
                worker.run_borrow(state_dir=self.state, apply=True)
            inventory.assert_not_called()

    def test_private_write_ignores_stale_temp_and_keeps_old_data_on_failure(self):
        stale = self.state / 'last-run.json.tmp'
        stale.symlink_to(self.history)
        before = set(self.state.iterdir())
        with self.assertRaises(TypeError):
            legacy.save_private(self.last, object())
        self.assertEqual(set(self.state.iterdir()), before)
        self.assertEqual(json.loads(self.last.read_text()), {'run_id': 'timer'})
        legacy.save_private(self.last, {'run_id': 'next'})
        self.assertEqual(self.last.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.last.stat().st_uid, os.geteuid())
        self.assertEqual(json.loads(self.history.read_text()), [{'run_id': 'timer'}])

    def test_cli_lock_contention_is_not_success(self):
        with legacy.open_cycle_lock(self.state) as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result = subprocess.run(
                [sys.executable, '-I', '-B', str(Path(__file__).with_name('oauth_candy_cycle.py')),
                 '--state-dir', str(self.state), '--route-mode', 'isolate', '--astra-candy', '--apply'],
                capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 75, result.stderr)
        self.assertEqual(json.loads(result.stdout)['skipped'], 'cycle_busy')

    def test_manual_run_cannot_overwrite_scheduled_results(self):
        account = {'id': 8, 'status': 'inactive', 'extra': {}}
        with patch.object(worker.candy, 'inventory', return_value=[account]), patch.object(
                worker.candy, 'probe', side_effect=AssertionError('unexpected probe')):
            with self.assertRaises(ValueError):
                worker.run_borrow(state_dir=self.state, manual=True, account_ids={8, 9})
            result = worker.run_borrow(state_dir=self.state, manual=True, account_ids={8},
                                       isolation=True, astra_candy=True)
        self.assertEqual(json.loads(self.last.read_text()), {'run_id': 'timer'})
        self.assertEqual(json.loads(self.history.read_text()), [{'run_id': 'timer'}])
        self.assertEqual(json.loads((self.state / 'manual-last-run.json').read_text()), result)
        history = json.loads((self.state / 'manual-candy-history.json').read_text())
        self.assertEqual(history[-1]['run_id'], result['run_id'])

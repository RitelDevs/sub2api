from datetime import datetime, timedelta, timezone
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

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


class ScheduledQuotaTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime.now(timezone.utc).replace(microsecond=0)
        model = worker.candy.ASTRA_CANDY_MODEL
        self.packet = {'codex_usage_updated_at': self.now.isoformat(), 'codex_7d_used_percent': 100,
                       'codex_7d_window_minutes': 10080, 'codex_7d_reset_after_seconds': 7200,
                       'codex_7d_reset_at': (self.now + timedelta(hours=2)).isoformat()}
        self.account = {'id': 8, 'proxy_id': 3, 'extra': self.packet.copy(),
                        'credentials': {'access_token': 'fixture', 'model_mapping': {model: model}}}
        self.sample = {'quota_observed_at': self.now.isoformat(), 'http_status': '429',
                       'curl_exit': 0, 'error_code': 'usage_limit_reached'}
        self.result = {'id': 8, 'model': model, 'samples': [self.sample],
                       'stopped': 'confirmed_shared_quota_exhausted',
                       'baseline_recovery': worker.candy.recovery_snapshot(self.account)}
        self.receipt = {'id': 8, 'updated': True, 'readback': 'matched', 'quota': self.packet}

    def holds(self, minutes=5):
        previous = {'quota_updates': [self.receipt], 'results': [self.result]}
        return worker.scheduled_quota_holds(previous, {8: self.account}, self.now + timedelta(minutes=minutes))

    def test_full_cycle_skips_only_the_probe_and_preserves_isolation_checks(self):
        isolator = Mock()
        isolator.disable_routing.return_value = {'updated': False}
        isolator.reconcile_account.return_value = {'id': 8, 'skipped': 'no_isolation_transition'}
        with tempfile.TemporaryDirectory() as folder:
            state = Path(folder)
            (state / 'admin-key').write_text('fixture')
            legacy.save_private(state / 'last-run.json', {'results': [self.result], 'quota_updates': [self.receipt]})
            with (patch.object(importlib.util, 'module_from_spec', return_value=isolator),
                  patch.object(importlib.util, 'spec_from_file_location', return_value=Mock()),
                  patch.object(worker.candy, 'inventory', return_value=[self.account]),
                  patch.object(worker.candy, 'probe', side_effect=AssertionError('unexpected probe')),
                  patch.object(worker, 'apply_account', return_value={'id': 8, 'skipped': 'incomplete_probe_set'}),
                  patch.object(legacy, 'admin', side_effect=AssertionError('unexpected Admin call'))):
                for _ in range(2):
                    run = worker.run_borrow(state_dir=state, isolation=True, astra_candy=True, apply=True)
                    self.assertEqual(run['results'][0]['skipped'], 'confirmed_quota_backoff')
                    self.assertEqual(run['results'][0]['total'], 0)
                self.assertEqual(isolator.reconcile_account.call_count, 2)
                self.assertEqual(json.loads((state / 'candy-history.json').read_text())[-1]['probes'], 0)

    def test_carry_does_not_extend_original_deadline(self):
        self.assertEqual(self.holds(), {8: self.packet})
        self.result.update(samples=[], skipped='confirmed_quota_backoff', deferred_quota=self.packet)
        self.result.pop('stopped')
        self.receipt.clear()
        self.assertTrue(self.holds(29))
        self.assertFalse(self.holds(30))

    def test_without_confirmed_429_or_matching_readback_keep_normal_cadence(self):
        self.sample['http_status'] = '200'
        self.assertFalse(self.holds())
        self.sample['http_status'] = '429'
        self.receipt['readback'] = 'newer_snapshot'
        self.assertFalse(self.holds())
        self.receipt['readback'] = 'matched'
        self.account['extra']['codex_7d_used_percent'] = 99
        self.assertFalse(self.holds())

    def test_newer_absolute_reset_must_prove_the_same_week(self):
        extra = self.account['extra']
        refreshed = self.now + timedelta(minutes=4, microseconds=901000)
        stamp = str((int(refreshed.timestamp()) * 1000000 + refreshed.microsecond) * 1000)
        reset = self.now + timedelta(seconds=7199)
        proof = {'observed_at': refreshed.isoformat(), 'used_percent': 100, 'window_minutes': 10080,
                 'reset_at': reset.isoformat()}
        extra.update(codex_usage_updated_at=refreshed.isoformat(), codex_usage_observed_at_ns=stamp,
                     codex_7d_reset_at=reset.isoformat(), codex_7d_permanent_disable_evidence=proof,
                     codex_7d_reset_after_seconds=6958)
        versions = {k: stamp for k in extra}
        extra['codex_usage_field_versions'] = versions
        self.assertTrue(self.holds())
        self.assertFalse(self.holds(30))
        versions['codex_7d_reset_at'] = '1'
        self.assertFalse(self.holds())
        versions['codex_7d_reset_at'] = stamp
        extra['codex_7d_permanent_disable_invalid_at'] = refreshed.isoformat()
        self.assertFalse(self.holds())
        del extra['codex_7d_permanent_disable_invalid_at']
        proof['used_percent'] = 99
        self.assertFalse(self.holds())
        proof['used_percent'] = 100
        proof['reset_at'] = extra['codex_7d_reset_at'] = (reset + timedelta(minutes=5)).isoformat()
        self.assertFalse(self.holds())

    def test_account_change_or_earlier_reset_cancels_deferral(self):
        self.account['proxy_id'] = 4
        self.assertFalse(self.holds())
        self.account['proxy_id'] = 3
        self.account['credentials']['access_token'] = 'rotated'
        self.assertFalse(self.holds())
        self.account['credentials']['access_token'] = 'fixture'
        self.packet.update(codex_7d_reset_after_seconds=600,
                           codex_7d_reset_at=(self.now + timedelta(minutes=10)).isoformat())
        self.account['extra'] = self.packet.copy()
        self.assertTrue(self.holds())
        self.assertFalse(self.holds(10))

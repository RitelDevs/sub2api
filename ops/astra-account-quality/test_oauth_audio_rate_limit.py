import copy
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

import oauth_gateway_borrow as worker

candy = worker.candy
MODEL = candy.ASTRA_AUDIO_MODEL
HEALTHY = {'completed': True, 'response_model': MODEL, 'http_status': '200', 'curl_exit': 0}
DEGRADED = {'completed': False, 'audio_unsupported': True, 'http_status': '400', 'curl_exit': 0}
LIMIT = {'completed': False, 'http_status': '429', 'curl_exit': 0, 'error': 'http_429'}


def fixture(now, state='healthy'):
    account = {'id': 42, 'platform': 'openai', 'type': 'oauth', 'status': 'active', 'schedulable': True,
               'parent_account_id': None, 'proxy_id': None, 'group_ids': [25] if state == 'degraded' else [2],
               'rate_limited_at': (now - timedelta(hours=3)).isoformat(),
               'rate_limit_reset_at': (now + timedelta(days=1)).isoformat(),
               'credentials': {'access_token': 'offline-token', 'chatgpt_account_id': 'offline-user',
                               'model_mapping': {MODEL: MODEL}}, 'extra': {}}
    checked = (now - timedelta(minutes=5)).isoformat()
    account['extra'].update(openai_gateway_borrow_quality_mode=worker.QUALITY_MODE,
        openai_gateway_borrow_models=list(worker.BORROW_MODELS) if state == 'degraded' else [],
        quality_candy={'version': 1, 'state': state, 'total': 4, 'correct': 4 if state == 'healthy' else 0,
                       'model': MODEL, 'reasoning_effort': candy.ASTRA_AUDIO_EFFORT,
                       'expected_answer': candy.ASTRA_AUDIO_ANSWER, 'algorithm': candy.ASTRA_AUDIO_ALGORITHM,
                       'prompt_sha256': candy.ASTRA_AUDIO_PROMPT_SHA256, 'run_id': '20261218T020000Z-fixture',
                       'checked_at': checked, 'latest_probe_at': checked, 'latest_probe_proxy_id': None,
                       'latest_probe_credential_sha256': worker.identity(account)['credential_sha256']})
    if state == 'degraded':
        account['extra']['quality_group_isolation'] = {'version': 1, 'group_ids': [2]}
    return account


def quota_packet(now, window='5h', *, versioned=True):
    minutes = 300 if window == '5h' else 10080
    prefix = f'codex_{window}_'
    packet = {prefix + 'used_percent': 100, prefix + 'window_minutes': minutes,
              prefix + 'reset_after_seconds': 14400,
              prefix + 'reset_at': (now + timedelta(hours=4)).replace(microsecond=0).isoformat()}
    if versioned:
        version = str((int(now.timestamp()) * 1000000 + now.microsecond) * 1000)
        packet.update(codex_usage_field_versions={name: version for name in packet},
                      codex_usage_observed_at_ns=version)
    packet['codex_usage_updated_at'] = now.isoformat()
    return packet


class LimitedCadenceTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 20, 0, 0, 0, 123456, tzinfo=timezone.utc)
        self.account = fixture(self.now)
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)

    def reserve(self, seconds):
        now = self.now + timedelta(seconds=seconds)
        plan = worker.limited_probe_plan(self.account, self.directory, now)
        if plan:
            return worker.reserve_limited_probe(self.account, self.directory, plan, now)
        return None

    def test_three_minute_timer_targets_ten_minutes_without_drift(self):
        due = [(minute, record) for minute in range(0, 181, 3) if (record := self.reserve(minute * 60))]
        self.assertEqual([minute for minute, _ in due], [base + offset for base in range(0, 180, 30)
                                                       for offset in (0, 12, 21)] + [180])
        self.assertEqual([record['lag_seconds'] for _, record in due], [0, 120, 60] * 6 + [0])
        self.assertEqual([record['missed_slots'] for _, record in due], [0] * 19)
        state = (self.directory / '42.json').read_text()
        self.assertNotIn('offline-token', state)
        self.assertNotIn('offline-user', state)
        self.assertIsNone(self.reserve(180 * 60))

    def test_confirmed_five_hour_or_weekly_exhaustion_targets_thirty_minutes(self):
        for account_id, window in enumerate(('5h', '7d'), 1):
            self.account['id'] = account_id
            self.account['extra'] = quota_packet(self.now, window)
            due = [minute for minute in range(0, 91, 3) if self.reserve(minute * 60)]
            self.assertEqual(due, [0, 30, 60, 90])

    def test_first_due_uses_native_limit_and_not_an_immediate_extra_attempt(self):
        self.account['rate_limited_at'] = self.now.isoformat()
        self.assertIsNone(self.reserve(540))
        self.assertEqual(self.reserve(720)['lag_seconds'], 120)
        self.account['id'] = 43
        self.account['extra'] = quota_packet(self.now)
        self.assertIsNone(self.reserve(1620))
        self.assertEqual(self.reserve(1800)['lag_seconds'], 0)

    def test_confirmed_exhaustion_keeps_slow_interval_until_reset(self):
        self.account['extra'] = quota_packet(self.now)
        deadline = self.now + timedelta(minutes=15)
        self.account['rate_limit_reset_at'] = deadline.isoformat()
        self.account['extra'].update(codex_5h_reset_at=deadline.isoformat(), codex_5h_reset_after_seconds=900)
        self.assertEqual(worker.limited_probe_interval(self.account, self.now), 1800)
        self.assertEqual(worker.limited_probe_interval(self.account, deadline), 600)

    def test_jitter_restart_missed_ticks_and_backward_clock_never_replay(self):
        self.assertEqual(self.reserve(0)['lag_seconds'], 0)
        due = [record for tick in range(1, 41) if (record := self.reserve(tick * 180 + (tick % 5) - 2))]
        self.assertEqual(len(due), 11)
        self.assertLess(max(record['lag_seconds'] for record in due), 183)
        self.assertEqual(candy.timestamp(due[-1]['target_at']), self.now + timedelta(minutes=110))
        with self.assertRaises(ValueError):
            self.reserve(0)
        late = self.reserve(179 * 60)
        self.assertEqual(late['missed_slots'], 5)
        self.assertIsNone(self.reserve(180 * 60))
        self.assertIsNone(self.reserve(181 * 60))
        self.assertEqual(self.reserve(190 * 60)['missed_slots'], 1)

    def test_clock_rollback_blocks_only_until_time_recovers_and_keeps_original_phase(self):
        self.reserve(0)
        self.reserve(720)
        previous = (self.directory / '42.json').read_bytes()
        with self.assertRaisesRegex(ValueError, 'clock'):
            self.reserve(719)
        self.assertEqual((self.directory / '42.json').read_bytes(), previous)
        self.assertIsNone(self.reserve(720))
        self.assertIsNone(self.reserve(1199))
        self.assertEqual(self.reserve(1260)['lag_seconds'], 60)
        self.assertEqual(self.reserve(1800)['lag_seconds'], 0)

    def test_recent_contradiction_shortens_a_slow_deadline_and_rearming_does_not_burst(self):
        self.account['extra'].update(quota_packet(self.now))
        self.assertEqual(self.reserve(0)['interval_seconds'], 1800)
        self.assertIsNone(self.reserve(720))
        self.account['extra']['codex_5h_used_percent'] = 1
        self.assertEqual(self.reserve(720)['interval_seconds'], 600)
        self.account['rate_limited_at'] = (self.now + timedelta(minutes=13)).isoformat()
        self.assertIsNone(self.reserve(900))

    def test_unknown_stale_mixed_or_conflicting_evidence_is_never_slow(self):
        for mutations in ({'codex_5h_used_percent': value} for value in (0, 99, 101, None, '100', float('nan'))):
            self.account['extra'] = quota_packet(self.now) | mutations
            self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        for changes in ({'codex_5h_window_minutes': 0}, {'codex_5h_window_minutes': 10080},
                        {'codex_5h_reset_after_seconds': 3600}, {'codex_5h_reset_after_seconds': -1},
                        {'codex_5h_reset_at': 'invalid'}, {'codex_5h_reset_after_seconds': 36000},
                        {'codex_usage_field_versions': {}}, {'codex_usage_observed_at_ns': 'future'},
                        {'codex_7d_permanent_disable_invalid_at': self.now.isoformat()},
                        {'chatgpt_account_id': 'other'}, {'codex_usage_updated_at': None}):
            with self.subTest(changes=changes):
                self.account['extra'] = quota_packet(self.now) | changes
                self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        for delta in (-7200, 1):
            self.account['extra'] = quota_packet(self.now + timedelta(seconds=delta))
            self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        self.account['extra'] = quota_packet(self.now)
        self.account['extra']['codex_usage_field_versions']['codex_5h_used_percent'] = '1'
        self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        self.account['extra'] = quota_packet(self.now)
        self.account['rate_limit_reset_at'] = self.now.isoformat()
        self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)

    def test_unversioned_merged_data_needs_an_exact_matching_probe_receipt(self):
        packet = quota_packet(self.now, versioned=False)
        self.account['extra'].update(packet)
        self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        self.assertEqual(worker.limited_probe_interval(self.account, self.now, packet), 1800)
        self.account['extra']['codex_5h_used_percent'] = 1
        self.assertEqual(worker.limited_probe_interval(self.account, self.now, packet), 600)

    def test_partial_or_contradictory_reset_evidence_never_proves_exhaustion(self):
        self.account['extra'] = quota_packet(self.now)
        self.account['extra']['codex_usage_field_versions']['codex_5h_reset_after_seconds'] = '1'
        self.assertEqual(worker.limited_probe_interval(self.account, self.now), 600)
        for conflict in ({'codex_primary_window_minutes': 10080, 'codex_primary_used_percent': 99},
                         {'codex_7d_permanent_disable_evidence': {'used_percent': 99}},
                         {'codex_primary_window_minutes': 10080, 'codex_secondary_window_minutes': 10080}):
            packet = quota_packet(self.now, '7d', versioned=False) | conflict
            self.account['extra'] = packet.copy()
            self.assertEqual(worker.limited_probe_interval(self.account, self.now, packet), 600)


class LimitedAudioCycleTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime.now(timezone.utc) - timedelta(seconds=2)
        self.account = fixture(self.now)
        self.posts = []
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.state = Path(self.temporary.name)
        (self.state / 'admin-key').write_text('offline')
        self.isolator = Mock()
        self.isolator.reconcile_account.side_effect = self.reconcile
        self.isolator.disable_routing.return_value = {'updated': False}
        for guard in (patch.object(candy.subprocess, 'run', side_effect=AssertionError('unexpected transport')),
                      patch.object(candy.legacy, 'admin', side_effect=self.admin),
                      patch.object(importlib.util, 'module_from_spec', return_value=self.isolator),
                      patch.object(importlib.util, 'spec_from_file_location', return_value=Mock())):
            guard.start()
            self.addCleanup(guard.stop)

    def reconcile(self, *_):
        extra = self.account['extra']
        if extra['quality_candy']['state'] == 'degraded':
            extra['quality_group_isolation'] = {'version': 1, 'group_ids': [2]}
            self.account['group_ids'] = [25]
        elif extra.pop('quality_group_isolation', None):
            self.account['group_ids'] = [2]
        return {'id': 42, 'applied': True}

    def admin(self, method, path, key, body=None):
        if method == 'GET' and path == '/admin/accounts/42':
            account = copy.deepcopy(self.account)
            account.pop('credentials')
            return account
        self.assertEqual(method, 'POST')
        name = path.rsplit('/', 1)[-1]
        self.posts.append((name, body))
        extra = self.account['extra']
        if name == 'gateway-borrow-policy':
            evidence = body['model_results'][MODEL]
            if evidence['total'] == 4:
                extra['quality_candy'] = {'version': 1, **evidence}
            extra['quality_candy'].update(latest_probe_at=evidence['checked_at'], latest_probe_proxy_id=None,
                                          latest_probe_credential_sha256=body['credential_sha256'])
            extra['openai_gateway_borrow_models'] = body['borrow_models']
            return {'id': 42, 'applied': True}
        if name == 'codex-usage-snapshot':
            packet = quota_packet(self.now, versioned=False)
            extra.update(packet)
            return {'id': 42, 'updated': True, 'quota': packet}
        self.assertEqual(name, 'clear-native-rate-limit')
        baseline = candy.recovery_snapshot(self.account)
        if any(body['observed_' + field] != baseline[field] for field in (
                'access_token_sha256', 'chatgpt_account_id_sha256', 'proxy_id', 'rate_limited_at', 'rate_limit_reset_at')):
            return {'id': 42, 'cleared': False}
        self.account.update(rate_limited_at=None, rate_limit_reset_at=None)
        return {'id': 42, 'cleared': True}

    def cycle(self, samples, **options):
        args = dict(state_dir=self.state, apply=True, isolation=True, astra_audio=True, workers=1)
        native = {'protocol': 'native_codex_responses', 'id': self.account['id'], 'model': MODEL}
        samples = [native | sample if isinstance(sample, dict) else sample for sample in samples]
        with patch.object(candy, 'inventory', return_value=[copy.deepcopy(self.account)]), \
             patch.object(candy, 'probe', side_effect=copy.deepcopy(samples)) as probe:
            result = worker.run_borrow(**(args | options))
        self.assertEqual(probe.call_count, len(samples))
        return result, probe

    def test_real_first_probe_configuration_is_short_only_for_the_limited_attempt(self):
        response = subprocess.CompletedProcess([], 0, '\n__HTTP_STATUS__:429', '')
        with patch.object(candy.subprocess, 'run', return_value=response) as transport:
            candy.probe(self.account, MODEL, 'low', candy.ASTRA_AUDIO_ANSWER, timeout_seconds=30)
            candy.probe(self.account, MODEL, 'low', candy.ASTRA_AUDIO_ANSWER)
        self.assertEqual([call.kwargs['timeout'] for call in transport.call_args_list], [40, 110])
        self.assertEqual(transport.call_args_list[0].args[0][:2], ['curl', '-q'])
        self.assertIn('max-time = 30', transport.call_args_list[0].kwargs['input'])
        self.assertIn('max-time = 100', transport.call_args_list[1].kwargs['input'])

    def test_limited_429_updates_display_only_without_another_question_or_reentry(self):
        self.account = fixture(self.now, 'degraded')
        before = copy.deepcopy(self.account)
        quota = {'quota_observed_at': self.now.isoformat(), 'quota_headers': {
            'x-codex-primary-used-percent': '100', 'x-codex-primary-window-minutes': '300',
            'x-codex-primary-reset-after-seconds': '14400'}}
        result, probe = self.cycle([LIMIT | quota])
        self.assertEqual(probe.call_args.kwargs, {'timeout_seconds': 30})
        self.assertEqual(result['results'][0]['state'], 'inconclusive')
        self.assertEqual(result['recoveries'], [])
        self.assertEqual([name for name, _ in self.posts], ['codex-usage-snapshot'])
        self.assertEqual(before['group_ids'], self.account['group_ids'])
        self.assertEqual(before['extra']['quality_candy'], self.account['extra']['quality_candy'])
        self.assertEqual(before['rate_limited_at'], self.account['rate_limited_at'])
        receipt = json.loads((self.state / 'native-limit-probes' / '42.json').read_text())
        self.assertEqual(worker.limited_probe_interval(self.account, self.now, receipt['quota']), 1800)
        repeated, _ = self.cycle([])
        self.assertEqual(repeated['results'][0]['skipped'], 'limited_probe_not_due')
        self.isolator.reconcile_account.assert_not_called()
        self.assertEqual(len(self.posts), 1)

    def test_fresh_same_model_success_verifies_policy_then_clears_exact_generation(self):
        baseline = copy.deepcopy(self.account)
        result, _ = self.cycle([HEALTHY])
        self.assertTrue(result['recoveries'][0]['recovered'])
        self.assertEqual([name for name, _ in self.posts], ['gateway-borrow-policy', 'clear-native-rate-limit'])
        body = self.posts[-1][1]
        self.assertIsNone(body['observed_proxy_id'])
        for field in ('rate_limited_at', 'rate_limit_reset_at'):
            self.assertEqual(body['observed_' + field], candy.timestamp(baseline[field]).isoformat(timespec='microseconds'))
        for field in ('access_token', 'chatgpt_account_id'):
            digest = hashlib.sha256(baseline['credentials'][field].encode()).hexdigest()
            self.assertEqual(body['observed_' + field + '_sha256'], digest)
        self.assertNotIn('offline-', json.dumps(body))

    def test_healthy_reclassification_counts_first_probe_in_the_regular_four(self):
        self.account = fixture(self.now, 'degraded')
        result, probe = self.cycle([HEALTHY] * 4)
        self.assertEqual([call.kwargs for call in probe.call_args_list], [{'timeout_seconds': 30}, {}, {}, {}])
        self.assertEqual(self.account['group_ids'], [2])
        self.assertTrue(result['recoveries'][0]['recovered'])

    def test_explicit_audio_refusal_isolates_without_clearing_limit(self):
        result, _ = self.cycle([DEGRADED] * 4)
        self.assertEqual(self.account['group_ids'], [25])
        self.assertEqual(self.account['extra']['quality_candy']['state'], 'degraded')
        self.assertEqual(result['recoveries'], [])
        self.assertEqual([name for name, _ in self.posts], ['gateway-borrow-policy'])

    def test_supplemental_429_preserves_prior_degradation_and_isolation(self):
        self.account = fixture(self.now, 'degraded')
        before = copy.deepcopy(self.account)
        first = HEALTHY | {'quota_observed_at': self.now.isoformat(), 'quota_headers': {'x-codex-primary-used-percent': '50'}}
        result, _ = self.cycle([first, LIMIT])
        self.assertEqual(result['results'][0]['state'], 'inconclusive')
        self.assertEqual(self.account, before)
        self.isolator.reconcile_account.assert_not_called()
        self.assertFalse(self.posts)

    def test_incomplete_stream_rate_limit_malformed_completion_or_timeout_never_recovers(self):
        for sample in ({'curl_exit': 28, 'completed': False}, HEALTHY | {'response_model': 'other'},
                       HEALTHY | {'protocol': 'borrowed'}, HEALTHY | {'id': 43},
                       candy.parse_response('data: {"type":"error","code":"rate_limit_exceeded"}',
                                            '200', 0, MODEL, candy.ASTRA_AUDIO_ANSWER),
                       candy.parse_response('data: {"type":"response.completed","response":{"model":"gpt-6.3-astra"}}',
                                            '200', 0, MODEL, candy.ASTRA_AUDIO_ANSWER)):
            with self.subTest(sample=sample), tempfile.TemporaryDirectory() as directory:
                Path(directory, 'admin-key').write_text('offline')
                result, _ = self.cycle([sample], state_dir=directory)
                self.assertEqual(result['results'][0]['state'], 'inconclusive')
                self.assertFalse(self.posts)
                self.isolator.reconcile_account.assert_not_called()

    def test_forbidden_modes_do_not_touch_limit_schedule_or_send_even_near_expiry(self):
        self.account['rate_limit_reset_at'] = (self.now + timedelta(seconds=100)).isoformat()
        for options in ({'apply': False}, {'initial': True}, {'account_ids': [42]}):
            self.cycle([], **options)
        self.account['extra'].update(openai_gateway_borrow_quality_pending=True, openai_gateway_borrow_initial_ready=True)
        self.cycle([], pending_only=True)
        self.assertFalse((self.state / 'native-limit-probes').exists())
        self.assertFalse(self.posts)

    def test_independent_blockers_never_consume_a_schedule_slot(self):
        for changes in ({'schedulable': False}, {'status': 'inactive'}, {'type': 'apikey'}, {'parent_account_id': 99},
                        {'rate_limited_at': None}, {'proxy_id': 71}, {'overload_until': 'invalid'},
                        {'temp_unschedulable_until': '2999-01-01T00:00:00Z'}, {'extra': {'openai_excel_bps': True}},
                        {'extra': {'model_rate_limits': {MODEL: {'rate_limit_reset_at': '2999-01-01T00:00:00Z'}}}},
                        {'credentials': self.account['credentials'] | {'auth_mode': 'agentIdentity'}},
                        {'credentials': {'access_token': '   ', 'model_mapping': {MODEL: MODEL}}},
                        {'credentials': {'access_token': 'fixture', 'model_mapping': {MODEL: 'other'}}}):
            with self.subTest(changes=changes):
                self.account = fixture(self.now) | changes
                self.cycle([])
        self.assertFalse((self.state / 'native-limit-probes').exists())
        self.assertFalse(self.posts)

    def test_queued_manual_pause_and_failed_authorization_stop_before_first_send(self):
        with patch.object(candy.legacy, 'admin', return_value=self.account | {'schedulable': False}):
            result, _ = self.cycle([])
            self.assertEqual(result['results'][0]['skipped'], 'concurrent_gate_or_identity_change')
        with patch.object(candy.legacy, 'admin', side_effect=RuntimeError('forbidden')):
            with self.assertRaisesRegex(RuntimeError, 'operations need reconciliation'):
                self.cycle([])
        self.assertFalse((self.state / 'native-limit-probes').exists())
        self.isolator.reconcile_account.assert_not_called()

    def test_duplicate_inventory_and_process_failure_cannot_double_send(self):
        with patch.object(candy, 'inventory', return_value=[self.account, self.account]), \
             patch.object(candy, 'probe') as probe:
            with self.assertRaisesRegex(ValueError, 'duplicate account'):
                worker.run_borrow(state_dir=self.state, apply=True, isolation=True, astra_audio=True)
            probe.assert_not_called()
        with self.assertRaisesRegex(RuntimeError, 'unknown outcome'):
            self.cycle([RuntimeError('unknown outcome')])
        result, _ = self.cycle([])
        self.assertEqual(result['results'][0]['skipped'], 'limited_probe_not_due')
        self.assertFalse(self.posts)

    def test_invalid_state_or_missing_authorization_never_replays(self):
        directory = self.state / 'native-limit-probes'
        directory.mkdir()
        for invalid in ('null', '{', '{}'):
            (directory / '42.json').write_text(invalid)
            with self.assertRaisesRegex(RuntimeError, 'operations need reconciliation'):
                self.cycle([])
        (self.state / 'admin-key').write_text('')
        with self.assertRaisesRegex(ValueError, 'authorization'):
            self.cycle([])
        self.assertFalse(self.posts)

    def test_one_microsecond_new_generation_or_isolation_conflict_blocks_clear(self):
        for mode in ('new_limit', 'stale_isolation', 'human_pause'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                Path(directory, 'admin-key').write_text('offline')
                self.posts.clear()
                self.account = fixture(self.now)
                def changed(*_):
                    if mode == 'new_limit':
                        previous = candy.timestamp(self.account['rate_limited_at'])
                        self.account['rate_limited_at'] = (previous + timedelta(microseconds=1)).isoformat()
                    elif mode == 'stale_isolation':
                        self.account['extra']['quality_group_isolation'] = {'version': 1}
                    else:
                        self.account['schedulable'] = False
                    return {'id': 42, 'skipped': 'unchanged'}
                self.isolator.reconcile_account.side_effect = changed
                result, _ = self.cycle([HEALTHY], state_dir=directory)
                self.assertFalse(result['recoveries'][0]['recovered'])
                self.assertEqual([name for name, _ in self.posts], ['gateway-borrow-policy'])

    def test_redacted_token_or_account_id_change_rejects_once_at_conditional_clear(self):
        for field in ('access_token', 'chatgpt_account_id'):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                Path(directory, 'admin-key').write_text('offline')
                self.posts.clear()
                self.account = fixture(self.now)
                def changed(*_):
                    self.account['credentials'][field] = 'new-identity'
                    return {'id': 42, 'skipped': 'unchanged'}
                self.isolator.reconcile_account.side_effect = changed
                result, _ = self.cycle([HEALTHY], state_dir=directory)
                self.assertEqual(result['recoveries'][0]['skipped'], 'conditional_clear_not_applied')
                self.assertIsNotNone(self.account['rate_limit_reset_at'])
                self.assertEqual([name for name, _ in self.posts], ['gateway-borrow-policy', 'clear-native-rate-limit'])

    def test_missing_optional_account_id_uses_digest_of_empty_not_missing_identity(self):
        self.account['credentials'].pop('chatgpt_account_id')
        self.account['extra']['quality_candy']['latest_probe_credential_sha256'] = worker.identity(self.account)['credential_sha256']
        result, _ = self.cycle([HEALTHY])
        self.assertTrue(result['recoveries'][0]['recovered'])
        self.assertEqual(self.posts[-1][1]['observed_chatgpt_account_id_sha256'], hashlib.sha256(b'').hexdigest())

    def test_ordinary_unlimited_account_stays_on_the_three_minute_path(self):
        self.account.update(rate_limited_at=None, rate_limit_reset_at=None)
        for _ in range(2):
            result, probe = self.cycle([HEALTHY])
            self.assertEqual(probe.call_args.kwargs, {})
            self.assertEqual(result['recoveries'][0]['skipped'], 'no_future_native_cooldown')
        self.assertFalse((self.state / 'native-limit-probes').exists())

    def test_ambiguous_quota_headers_are_not_persistable(self):
        raw = 'HTTP/2 429\nX-Codex-Primary-Used-Percent: 1\nx-codex-primary-used-percent: 100\n'
        self.assertEqual(candy.response_quota_headers(raw, self.now.isoformat()), {})


if __name__ == '__main__':
    unittest.main()

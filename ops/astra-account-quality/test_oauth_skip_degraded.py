import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import oauth_gateway_borrow as worker


class SkipDegradedTest(unittest.TestCase):
    def _account(self, account_id, *, state=None, algorithm='astra-dingdong-substring-v1',
                 pending=False, extra_models=None):
        extra = {}
        if pending:
            extra['openai_gateway_borrow_quality_pending'] = True
            extra['openai_gateway_borrow_initial_ready'] = True
        if state is not None:
            extra['quality_candy'] = {
                'version': 1, 'state': state, 'algorithm': algorithm,
                'model': 'gpt-6.3-astra', 'reasoning_effort': 'high',
                'expected_answer': '大狗', 'total': 4,
                'correct': 4 if state == 'healthy' else 0,
                'run_id': '20261224T114900Z-52afae74',
                'checked_at': '2026-12-24T11:49:13Z',
            }
        if extra_models is not None:
            extra['quality_candy_models'] = extra_models
        return {
            'id': account_id,
            'platform': 'openai',
            'type': 'oauth',
            'status': 'active',
            'schedulable': True,
            'credentials': {
                'access_token': 'fixture',
                'model_mapping': {'gpt-6.3-astra': 'gpt-6.3-astra'},
            },
            'extra': extra,
            'group_ids': [25] if state == 'degraded' else [12],
        }

    def test_skip_degraded_skips_degraded_accounts_without_probing(self):
        candy = worker.candy
        model = candy.ASTRA_CANDY_MODEL
        degraded_dd = self._account(10, state='degraded', algorithm='astra-dingdong-substring-v1')
        degraded_old = self._account(11, state='degraded', algorithm='astra-audio-capability-v1')
        healthy = self._account(12, state='healthy', extra_models={'gpt-6-astra': {'state': 'degraded'}})
        pending = self._account(13, state='degraded', pending=True)
        final = {'type': 'response.completed', 'response': {'model': model, 'output': [
            {'content': [{'type': 'output_text', 'text': '叮咚鸡，大狗叫！'}]}]}}

        def reply(*_args, **_kwargs):
            return subprocess.CompletedProcess([], 0, f'data: {json.dumps(final)}\n__HTTP_STATUS__:200', '')

        with tempfile.TemporaryDirectory() as folder:
            state = Path(folder)
            (state / 'admin-key').write_text('fixture')
            with patch.object(candy, 'inventory', return_value=[degraded_dd, degraded_old, healthy, pending]),                     patch.object(candy.subprocess, 'run', side_effect=reply) as transport:
                worker.run_borrow(state_dir=state, isolation=True, astra_candy=True, skip_degraded=True)
            run = json.loads((state / 'last-run.json').read_text())
            by_id = {r['id']: r for r in run['results']}
            self.assertEqual(by_id[10]['skipped'], 'already_degraded')
            self.assertEqual(by_id[10]['total'], 0)
            self.assertEqual(by_id[11]['skipped'], 'already_degraded')
            self.assertEqual(by_id[11]['total'], 0)
            self.assertEqual(by_id[12]['state'], 'healthy')
            self.assertGreaterEqual(by_id[12]['total'], 1)
            self.assertEqual(by_id[13]['state'], 'healthy')
            self.assertEqual(by_id[13]['total'], 4)
            self.assertEqual(transport.call_count, by_id[12]['total'] + by_id[13]['total'])

    def test_explicit_account_id_or_initial_overrides_skip_degraded(self):
        candy = worker.candy
        model = candy.ASTRA_CANDY_MODEL
        degraded = self._account(272, state='degraded')
        final = {'type': 'response.completed', 'response': {'model': model, 'output': [
            {'content': [{'type': 'output_text', 'text': '叮咚鸡，大狗叫！'}]}]}}

        def reply(*_args, **_kwargs):
            return subprocess.CompletedProcess([], 0, f'data: {json.dumps(final)}\n__HTTP_STATUS__:200', '')

        with tempfile.TemporaryDirectory() as folder:
            state = Path(folder)
            (state / 'admin-key').write_text('fixture')
            with patch.object(candy, 'inventory', return_value=[degraded]),                     patch.object(candy.subprocess, 'run', side_effect=reply) as transport:
                worker.run_borrow(state_dir=state, isolation=True, astra_candy=True,
                                  skip_degraded=True, account_ids={272})
            self.assertEqual(transport.call_count, 4)
            run = json.loads((state / 'last-run.json').read_text())
            self.assertEqual(run['results'][0]['state'], 'healthy')

    def test_apply_account_surfaces_already_degraded_skip_reason(self):
        candy = worker.candy
        degraded = self._account(10, state='degraded')
        res = worker.assess_model(
            degraded, candy.ASTRA_CANDY_MODEL, initial=False, reasoning='high',
            expected_answer='大狗', run_id='20261224T120000Z-deadbeef', skip_degraded=True)
        self.assertEqual(res['skipped'], 'already_degraded')
        with tempfile.TemporaryDirectory() as folder:
            with patch.object(candy.legacy, 'admin', return_value=degraded):
                change = worker.apply_account(degraded, [res], 'key', Path(folder))
        self.assertEqual(change, {'id': 10, 'applied': False, 'skipped': 'already_degraded'})

    def test_bps_mode_rejects_skip_degraded(self):
        with self.assertRaises(ValueError):
            worker.candy.run(route_mode='bps', skip_degraded=True)

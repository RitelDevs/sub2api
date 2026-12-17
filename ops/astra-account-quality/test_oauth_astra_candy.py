import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import oauth_gateway_borrow as worker


class AstraCandyTest(unittest.TestCase):
    def test_isolation_cycle_probes_only_astra_high_with_dingdong_prompt(self):
        candy = worker.candy
        model = 'gpt-6.3-astra'
        account = {'id': 1, 'status': 'active', 'schedulable': True, 'credentials': {
            'access_token': 'fixture', 'model_mapping': {model: model, candy.SOL_LOW_MODEL: candy.SOL_LOW_MODEL}}}
        final = {'type': 'response.completed', 'response': {'model': model, 'output': [
            {'content': [{'type': 'output_text', 'text': '叮咚鸡，大狗叫！'}]}]}}
        overloaded = {'type': 'response.failed', 'response': {'error': {'code': 'server_is_overloaded'}}}

        def reply(event):
            return subprocess.CompletedProcess([], 0, f'data: {json.dumps(event)}\n__HTTP_STATUS__:200', '')

        with tempfile.TemporaryDirectory() as folder:
            state = Path(folder)
            (state / 'admin-key').write_text('fixture')
            with patch.object(candy, 'inventory', return_value=[account]), patch.object(
                    candy.subprocess, 'run', side_effect=[reply(overloaded), *[reply(final)] * 3]) as transport:
                worker.run_borrow(state_dir=state, isolation=True, astra_candy=True)
            self.assertEqual(transport.call_count, 4)
            for call in transport.call_args_list:
                data = next(line[7:] for line in call.kwargs['input'].splitlines() if line.startswith('data = '))
                body = json.loads(json.loads(data))
                self.assertEqual(body['model'], model)
                self.assertEqual(body['reasoning'], {'effort': 'high'})
                self.assertEqual(body['input'][0]['content'][0]['text'], '叮咚鸡')
            run = json.loads((state / 'last-run.json').read_text())
            result, = run['results']
            self.assertEqual(result['total'], 4)
            self.assertEqual((result['state'], result['correct']), ('healthy', 3))
            evidence = worker.evidence(result)
            self.assertEqual(evidence['expected_answer'], '大狗')
            self.assertEqual(evidence['prompt_sha256'], candy.SOL_LOW_PROMPT_SHA256)
            self.assertEqual(evidence['algorithm'], 'astra-dingdong-substring-v1')
            for field in ('algorithm', 'prompt_sha256'):
                self.assertEqual(run[field], evidence[field])
            prior = dict(evidence, version=1)
            self.assertTrue(worker.classified(prior, model, 'high', '大狗'))
            prior.update(algorithm=candy.ALGORITHM, prompt_sha256=candy.PROMPT_SHA256, expected_answer='21')
            self.assertFalse(worker.classified(prior, model, 'high', '大狗'))

    def test_astra_dingdong_requires_complete_matching_nonempty_response(self):
        candy = worker.candy
        model = candy.ASTRA_CANDY_MODEL
        sample = {'completed': True, 'http_status': '200', 'curl_exit': 0, 'response_model': model}
        for text, expected in [('大狗叫', 'healthy'), ('21', 'degraded'), ('小鸡', 'degraded'), (' ', 'inconclusive')]:
            self.assertEqual(candy.sample_class(dict(sample, text=text), model, '大狗'), expected)
        for change in ({'completed': False}, {'response_model': 'other'}, {'curl_exit': 1}):
            self.assertEqual(candy.sample_class(dict(sample, text='大狗', **change), model, '大狗'), 'inconclusive')

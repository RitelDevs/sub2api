import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import oauth_gateway_borrow as worker


class AstraCandyTest(unittest.TestCase):
    def test_isolation_cycle_probes_only_astra_high_with_original_prompt(self):
        candy = worker.candy
        model = 'gpt-6.3-astra'
        account = {'id': 1, 'status': 'active', 'schedulable': True, 'credentials': {
            'access_token': 'fixture', 'model_mapping': {model: model, candy.SOL_LOW_MODEL: candy.SOL_LOW_MODEL}}}
        final = {'type': 'response.completed', 'response': {'model': model, 'output': [
            {'content': [{'type': 'output_text', 'text': '21'}]}]}}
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
                self.assertEqual(body['input'][0]['content'][0]['text'], candy.PROMPT)
            run = json.loads((state / 'last-run.json').read_text())
            result, = run['results']
            self.assertEqual(result['total'], 4)
            self.assertEqual((result['state'], result['correct']), ('healthy', 3))
            self.assertEqual(worker.evidence(result)['prompt_sha256'], candy.PROMPT_SHA256)

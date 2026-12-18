import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import oauth_gateway_borrow as worker


class AstraAudioProbeTest(unittest.TestCase):
    def test_audio_probe_classifies_200_healthy_and_exact_400_degraded(self):
        candy = worker.candy
        model = candy.ASTRA_AUDIO_MODEL
        expected = candy.ASTRA_AUDIO_ANSWER

        ok_sse = (
            'data: {"type":"response.output_text.delta","delta":"OK"}\n\n'
            'data: {"type":"response.completed","response":{"model":"gpt-6.3-astra","status":"completed"}}\n\n'
        )
        ok_sample = candy.parse_response(ok_sse, '200', 0, model, expected)
        self.assertEqual(ok_sample['class'], 'healthy')
        self.assertFalse(ok_sample.get('audio_unsupported'))

        degraded_json = json.dumps({
            'error': {
                'message': 'Audio input is not supported by this model.',
                'type': 'invalid_request_error',
                'param': 'input',
                'code': 'invalid_value',
            }
        })
        deg_sample = candy.parse_response(degraded_json, '400', 0, model, expected)
        self.assertEqual(deg_sample['class'], 'degraded')
        self.assertTrue(deg_sample.get('audio_unsupported'))

        # SSE-wrapped audio refusal is also recognized deterministically.
        deg_sse = 'data: ' + json.dumps({
            'type': 'response.failed',
            'response': {'model': model, 'error': json.loads(degraded_json)['error']},
        }) + '\n\n'
        deg_sse_sample = candy.parse_response(deg_sse, '200', 0, model, expected)
        self.assertEqual(deg_sse_sample['class'], 'degraded')
        self.assertTrue(deg_sse_sample.get('audio_unsupported'))

        # Transient, auth, rate-limit, overload, or malformed-WAV errors stay inconclusive.
        for payload, status, rc in (
            (json.dumps({'error': {'code': 'invalid_value', 'type': 'invalid_request_error', 'param': 'input', 'message': 'Invalid WAV header'}}), '400', 0),
            (json.dumps({'error': {'code': 'server_is_overloaded', 'message': candy.OVERLOAD_MESSAGE}}), '503', 0),
            (json.dumps({'error': {'code': 'usage_limit_reached', 'message': 'Rate limit exceeded'}}), '429', 0),
            (json.dumps({'error': {'code': 'token_revoked', 'message': 'Unauthorized'}}), '401', 0),
            (degraded_json, '400', 28),
            (ok_sse.replace('gpt-6.3-astra', 'gpt-5'), '200', 0),
        ):
            with self.subTest(payload=payload[:60], status=status, rc=rc):
                s = candy.parse_response(payload, status, rc, model, expected)
                self.assertEqual(s['class'], 'inconclusive')

    def test_periodic_audio_probe_1_plus_3_and_recovery_guard(self):
        candy = worker.candy
        model = candy.ASTRA_AUDIO_MODEL
        expected = candy.ASTRA_AUDIO_ANSWER
        account = {
            'id': 418, 'status': 'active', 'schedulable': True, 'proxy_id': 175,
            'credentials': {'access_token': 'fixture', 'model_mapping': {model: model}},
        }
        at = candy.utcnow()
        account['extra'] = {
            'openai_gateway_borrow_quality_mode': worker.QUALITY_MODE,
            'quality_candy': {
                'version': 1, 'state': 'healthy', 'total': 4, 'correct': 4,
                'model': model, 'reasoning_effort': candy.ASTRA_AUDIO_EFFORT,
                'expected_answer': expected,
                'algorithm': candy.ASTRA_AUDIO_ALGORITHM,
                'prompt_sha256': candy.ASTRA_AUDIO_PROMPT_SHA256,
                'run_id': '20261218T020000Z-baseline',
                'checked_at': at, 'latest_probe_at': at,
                'latest_probe_proxy_id': 175,
                'latest_probe_credential_sha256': worker.identity(account)['credential_sha256'],
            },
        }
        ok = {'completed': True, 'http_status': '200', 'curl_exit': 0,
              'response_model': model, 'text': 'OK'}
        deg = {'completed': False, 'http_status': '400', 'curl_exit': 0,
               'response_model': None, 'error': 'http_400', 'audio_unsupported': True}

        # Steady healthy account takes only 1 probe and allows native recovery.
        res_ok = worker.assess_model(
            account, model, initial=False, reasoning=candy.ASTRA_AUDIO_EFFORT,
            expected_answer=expected, run_id='20261218T020300Z-ok',
            probe_fn=lambda *_: ok.copy(),
        )
        self.assertEqual((res_ok['total'], res_ok['correct'], res_ok['state'], res_ok['action']),
                         (1, 1, 'healthy', 'unchanged'))
        self.assertTrue(worker.complete_native(res_ok))
        self.assertTrue(worker.complete_native(res_ok, allow_overload=True))

        # Flipped degraded account extends to 4 samples, reconciles to degraded,
        # allows policy update (allow_overload=True) but blocks rate-limit recovery (allow_overload=False).
        res_deg = worker.assess_model(
            account, model, initial=False, reasoning=candy.ASTRA_AUDIO_EFFORT,
            expected_answer=expected, run_id='20261218T020600Z-deg',
            probe_fn=lambda *_: deg.copy(),
        )
        self.assertEqual((res_deg['total'], res_deg['correct'], res_deg['state'], res_deg['action']),
                         (4, 0, 'degraded', 'reconcile'))
        self.assertTrue(worker.complete_native(res_deg, allow_overload=True))
        self.assertFalse(worker.complete_native(res_deg))
        ev = worker.evidence(res_deg)
        self.assertEqual(ev['algorithm'], candy.ASTRA_AUDIO_ALGORITHM)
        self.assertEqual(ev['prompt_sha256'], candy.ASTRA_AUDIO_PROMPT_SHA256)

    def test_audio_probe_sends_inline_wav_payload(self):
        candy = worker.candy
        sse = 'data: {"type":"response.completed","response":{"model":"gpt-6.3-astra","status":"completed"}}\n\n'
        response = subprocess.CompletedProcess([], 0, sse + '\n__HTTP_STATUS__:200', '')
        with patch.object(candy.subprocess, 'run', return_value=response) as transport:
            sample = candy.probe(
                {'id': 420, 'credentials': {'access_token': 'fixture'}},
                candy.ASTRA_AUDIO_MODEL, candy.ASTRA_AUDIO_EFFORT, candy.ASTRA_AUDIO_ANSWER,
            )
        self.assertEqual(sample['class'], 'healthy')
        config = transport.call_args.kwargs['input']
        data_line = next(line.removeprefix('data = ') for line in config.splitlines() if line.startswith('data = '))
        body = json.loads(json.loads(data_line))
        self.assertEqual(body['model'], 'gpt-6.3-astra')
        self.assertEqual(body['reasoning'], {'effort': 'low'})
        parts = body['input'][0]['content']
        self.assertEqual(parts[0]['type'], 'input_audio')
        self.assertTrue(parts[0]['audio_url'].startswith('data:audio/wav;base64,'))
        self.assertEqual(parts[1], {'type': 'input_text', 'text': candy.ASTRA_AUDIO_PROMPT})

    def test_prune_old_run_dirs_keeps_newest_and_ignores_unrelated(self):
        with tempfile.TemporaryDirectory() as tmp:
            runs = Path(tmp)
            for idx in range(5):
                (runs / f'20261218T000{idx}00Z-abc{idx}').mkdir()
            (runs / 'keep-unrelated').mkdir()
            removed = worker.prune_old_run_dirs(runs, keep=2)
            self.assertEqual(removed, 3)
            remaining = sorted(p.name for p in runs.iterdir())
            self.assertEqual(remaining, [
                '20261218T000300Z-abc3',
                '20261218T000400Z-abc4',
                'keep-unrelated',
            ])


if __name__ == '__main__':
    unittest.main()

import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import yaml

SPEC = importlib.util.spec_from_file_location('go_tests', Path(__file__).with_name('go_tests.py'))
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)


class GoTestRunnerTests(unittest.TestCase):
    def test_partition_is_complete_disjoint_and_separates_heavy_packages(self):
        packages = ['handler', 'service', 'repository', 'new-package', 'other']
        weights = {'handler': 580, 'service': 360, 'repository': 34}
        shards = runner.partition(packages, 4, weights)
        self.assertEqual(sorted(p for shard in shards for p in shard), sorted(packages))
        self.assertNotEqual(next(i for i, s in enumerate(shards) if 'handler' in s),
                            next(i for i, s in enumerate(shards) if 'service' in s))
        self.assertEqual(shards, runner.partition(list(reversed(packages)), 4, weights))
        self.assertEqual(runner.partition(['one'], 4, {}), [['one'], [], [], []])
        with self.assertRaises(ValueError):
            runner.partition(['duplicate', 'duplicate'], 4, {})

    def test_stream_keeps_raw_events_and_failed_skipped_and_nested_results(self):
        events = [
            {'Action': 'output', 'Package': 'p', 'Output': 'fixture output\n'},
            {'Action': 'pass', 'Package': 'p', 'Test': 'TestOne/child', 'Elapsed': 4},
            {'Action': 'skip', 'Package': 'p', 'Test': 'TestSkipped'},
            {'Action': 'fail', 'Package': 'p', 'Elapsed': 5},
        ]
        raw = 'make command\n' + ''.join(json.dumps(e) + '\n' for e in events)
        captured, log = io.StringIO(), io.StringIO()
        with patch('sys.stdout', io.StringIO()):
            terminals = runner.collect(io.StringIO(raw), captured, log)
        self.assertEqual([json.loads(line) for line in captured.getvalue().splitlines()], events)
        self.assertEqual(log.getvalue(), 'make command\nfixture output\n')
        self.assertEqual([e['Action'] for e in terminals], ['pass', 'skip', 'fail'])
        report = {'suite': 'unit', 'shard': 0, 'total': 4, 'runs': [
            {'command': ['fixture'], 'wall_seconds': 6, 'exit_code': 1, 'events': terminals}]}
        self.assertIn('TestOne/child', runner.markdown(report))
        self.assertIn('cached results', runner.markdown(report))

    def test_child_failure_survives_output_capture(self):
        with tempfile.TemporaryDirectory() as tmp, patch('sys.stdout', io.StringIO()):
            result = runner.run_command([sys.executable, '-c', 'print("compiler fixture"); raise SystemExit(7)'], Path(tmp), 'fail')
            self.assertEqual(result['exit_code'], 7)
            self.assertIn('compiler fixture', (Path(tmp) / 'fail.log').read_text())

    def test_nested_collection_runs_once_and_failure_cannot_be_masked(self):
        with tempfile.TemporaryDirectory() as tmp:
            def command(args, *unused):
                return {'command': args, 'exit_code': int('test-collection' in args), 'wall_seconds': 0, 'events': []}
            with patch.object(runner.subprocess, 'check_output', return_value='a\nb\nc\nd\n'), \
                    patch.object(runner, 'run_command', side_effect=command) as calls, \
                    patch.dict('os.environ', {'GITHUB_STEP_SUMMARY': ''}):
                codes = []
                for shard in range(4):
                    with patch.object(sys, 'argv', ['go_tests.py', 'unit', '--shard', str(shard), '--total', '4', '--output', tmp]):
                        codes.append(runner.main())
                self.assertEqual(codes, [1, 0, 0, 0])
                self.assertEqual(sum('test-collection' in c.args[0] for c in calls.call_args_list), 1)
                selected = [arg for c in calls.call_args_list for arg in c.args[0] if arg.startswith('TEST_PACKAGES=')]
                self.assertEqual(sorted(selected), ['TEST_PACKAGES=a', 'TEST_PACKAGES=b', 'TEST_PACKAGES=c', 'TEST_PACKAGES=d'])

    def test_discovery_failure_does_not_succeed_with_empty_suite(self):
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(runner.subprocess, 'check_output', side_effect=subprocess.CalledProcessError(1, 'go list')), \
                patch.object(sys, 'argv', ['go_tests.py', 'unit', '--output', tmp]), \
                patch.dict('os.environ', {'GITHUB_STEP_SUMMARY': ''}):
            with self.assertRaises(subprocess.CalledProcessError):
                runner.main()


class BackendWorkflowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        workflow = yaml.safe_load((runner.ROOT / '.github/workflows/backend-ci.yml').read_text())
        cls.job = workflow['jobs']['test']
        cls.steps = cls.job['steps']
        cls.test_step, = [step for step in cls.steps if step.get('run', '').strip() == 'make test-all']

    def test_native_redis_is_provisioned_before_combined_tests(self):
        # Authcache starts an isolated process in addition to the Redis service.
        commands = [step.get('run', '') for step in self.steps[:self.steps.index(self.test_step)]]
        self.assertTrue(any('apt-get install' in command and 'redis-server --version' in command
                            for command in commands))
        self.assertIn('redis', self.job['services'])
        self.assertIn('postgres', self.job['services'])

    def test_combined_gate_propagates_nested_and_application_failures(self):
        self.assertNotIn('if', self.job)
        self.assertFalse(self.job.get('continue-on-error'))
        self.assertFalse(self.test_step.get('continue-on-error'))
        self.assertNotIn('if', self.test_step)
        self.assertEqual(self.test_step['working-directory'], 'backend')
        # Exercise the real Makefile using a synthetic Go command. A dropped
        # prerequisite, missing tag, duplicate run or swallowed failure is visible.
        with tempfile.TemporaryDirectory() as tmp:
            fake_go = Path(tmp) / 'go'
            fake_go.write_text('#!/bin/sh\n'
                               'case "$*" in\n'
                               '  "test "*github.com/v03413/bepusdt/*) suite=collection ;;\n'
                               '  "test -tags=unit,integration ./...") suite=application ;;\n'
                               '  *) exit 99 ;;\n'
                               'esac\n'
                               'echo "$suite" >> "$CALL_LOG"\n'
                               'test "$suite" != "$FAIL_SUITE"\n')
            fake_go.chmod(0o755)
            log = Path(tmp) / 'calls'
            for fail, expected in [('', ['collection', 'application']), ('collection', ['collection']),
                                   ('application', ['collection', 'application'])]:
                with self.subTest(fail=fail):
                    log.write_text('')
                    env = dict(os.environ, PATH=tmp + os.pathsep + os.environ['PATH'],
                               CALL_LOG=str(log), FAIL_SUITE=fail)
                    result = subprocess.run(['make', 'test-all'], cwd=runner.ROOT / 'backend', env=env,
                                            capture_output=True, text=True)
                    self.assertEqual(result.returncode == 0, fail == '', result.stderr)
                    self.assertEqual(log.read_text().splitlines(), expected)


if __name__ == '__main__':
    unittest.main()

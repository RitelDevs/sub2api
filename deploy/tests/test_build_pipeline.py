"""Offline orchestration/contract checks; these do not claim a compiled release."""
import argparse
import copy
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1]/filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


build = load('local_builder_test', 'build-local.py')
package = load('runtime_package_test', 'package-runtime.py')
COMMIT = 'a'*40


class LocalBuildTests(unittest.TestCase):
    def test_origins_reject_credentials_and_non_origins(self):
        self.assertEqual(build.origin('https://account.ritel.si'), 'https://account.ritel.si')
        for value in ['http://account.ritel.si', 'https://a:b@example.com', 'https://example.com/',
                      'https://example.com?q=x', 'https://example.com#x', 'https://example.com\n',
                      'https://@example.com', 'https://example.com:65536']:
            with self.subTest(value=value), self.assertRaises(argparse.ArgumentTypeError):
                build.origin(value)

    def test_symlink_resource_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory/'file').write_text('data')
            (directory/'alias').symlink_to(directory/'file')
            with self.assertRaisesRegex(ValueError, 'symlinks'):
                build.files(directory)


class BuildPipelineTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.work = Path(temporary.name).resolve()
        self.root = self.work/'source'
        self.output = self.work/'release'
        self.artifact = self.work/'portable'
        self.contract = self.root/'contracts/console.openapi.json'
        self.embedded = self.root/'backend/internal/web/dist'
        self.commit = COMMIT
        self.tree = 'b'*40
        self.dirty = False
        self.commands = []
        self.probes = []
        self.env = {'XDG_CACHE_HOME': str(self.work/'cache'), 'VITE_UNRELATED': 'do not inherit',
                    'VITE_RITEL_CONSOLE_ORIGIN': 'https://stale.example'}
        for name, text in {
            'ritel-console/package.json': '{"packageManager":"pnpm@9.15.9","version":"1.2.3"}',
            'ritel-console/pnpm-lock.yaml': 'lockfile', 'ritel-console/vite.config.ts': 'export default {}',
            'frontend/.env': 'ignored mirror', 'frontend/vite.config.js': 'unused',
            'backend/go.mod': 'module fixture\n\ngo 1.27.3\n', 'backend/go.sum': 'fixture',
            'backend/resources/pricing.json': '{}', 'backend/internal/web/dist/stale.js': 'old',
            'contracts/console.openapi.json': '{"openapi":"3.1.0"}\n',
        }.items():
            path = self.root/name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)

    def capture(self, args, env=None):
        self.probes.append(args)
        if args[:2] == ['git', 'rev-parse']:
            return {'HEAD': self.commit, 'HEAD^{tree}': self.tree}[args[2]]
        if args[:2] == ['git', 'status']:
            return ' M file' if self.dirty else ''
        if args[:2] == ['git', 'show']:
            return '1700000000'
        if args == ['sh', 'backend/scripts/resolve-version.sh']:
            return '2.32.5'
        if args == ['go-fixture', 'version']:
            return 'go1.27.3'
        if args == ['go-fixture', 'env', 'GOHOSTOS', 'GOHOSTARCH']:
            return 'darwin\narm64'
        if args[:3] == ['go-fixture', 'version', '-m']:
            return f'build\tvcs.revision={self.commit}\nbuild\tvcs.modified=false'
        if args == ['pnpm-fixture', '--version']:
            return '9.15.9'
        if args == ['node', '--version']:
            return 'v24.0.0'
        raise AssertionError(args)

    def execute(self, args, **kwargs):
        self.commands.append((args, kwargs['env']))
        if args[0] == 'pnpm-fixture':
            self.assertEqual(args[1:-1], ['--dir', 'ritel-console', 'run', 'build', '--config', 'vite.config.ts', '--outDir'])
            dist = Path(args[-1])
            (dist/'assets').mkdir(parents=True)
            (dist/'index.html').write_text('<script src="/assets/app.js"></script><link rel="stylesheet" href="./assets/app.css?v=1">')
            (dist/'assets/app.js').write_text('fixture')
            (dist/'assets/app.css').write_text('body{}')
            (dist/'assets/lazy.js').write_text('lazy')
        elif args[:2] == ['go-fixture', 'build']:
            self.assertEqual((self.embedded/'assets/app.js').read_text(), 'fixture')
            self.assertFalse((self.embedded/'stale.js').exists())
            Path(args[args.index('-o')+1]).write_bytes(b'fixture executable')
        else:
            self.assertEqual(args, ['go-fixture', 'test', '-mod=readonly', '-tags', 'embed', './internal/web'])

    def cli(self, *args, error=None):
        self.commands.clear()
        self.probes.clear()
        argv = ['build-local.py', '--go', 'go-fixture', '--pnpm', 'pnpm-fixture', '--offline', *map(str, args)]
        with patch.object(build, 'ROOT', self.root), patch.object(build, 'capture', side_effect=self.capture), \
                patch.object(build.subprocess, 'run', side_effect=self.execute), patch('sys.argv', argv), \
                patch.dict(build.os.environ, self.env, clear=True), patch('sys.stdout', new_callable=io.StringIO) as out, \
                patch('sys.stderr', new_callable=io.StringIO) as err:
            if error:
                with self.assertRaises(SystemExit) as failure:
                    build.main()
                self.assertEqual(failure.exception.code, 2)
                self.assertRegex(err.getvalue(), error)
                return
            build.main()
            text = out.getvalue()
            return json.loads(text if '--plan' in args else text.splitlines()[-1])

    def portable(self, *args):
        self.cli('--console-only', '--output', self.artifact, *args)
        return json.loads((self.artifact/'console.json').read_bytes())

    def test_wrapped_requires_explicit_opt_in_and_only_reaches_the_console_build(self):
        for mode in [('--console-only',), ()]:
            self.env['VITE_WRAPPED_SKILL_READY'] = 'true'
            plain = self.cli('--ritel', *mode)
            self.assertNotIn('VITE_WRAPPED_SKILL_READY', self.commands[0][1])
            self.env['VITE_WRAPPED_SKILL_READY'] = 'false'
            args = ('--ritel', '--wrapped-skill-ready', *mode)
            plan = self.cli('--plan', *args)
            self.assertTrue(plan['wrapped_skill_ready'])
            self.assertFalse(Path(plan['output']).exists())
            receipt = self.cli(*args)
            self.assertEqual(receipt['console'], plan['console'])
            self.assertNotEqual(receipt['console'], plain['console'])
            vite = self.commands[0][1]
            self.assertEqual(vite['VITE_WRAPPED_SKILL_READY'], 'true')
            self.assertNotIn('VITE_UNRELATED', vite)
            for _, env in self.commands[1:]:
                self.assertFalse(any(key.startswith('VITE_') for key in env))

    def test_wrapped_rejects_non_ritel_external_and_abbreviated_requests_before_build(self):
        self.portable('--ritel')
        flag = '--wrapped-skill-ready'
        for args in [(flag,), (flag, '--account-origin', build.RITEL['account'],
                               '--console-origin', build.RITEL['console']),
                     ('--ritel', flag, '--console', self.artifact), ('--ritel', flag, '--check-console', self.artifact),
                     ('--ritel', '--wrapped')]:
            with self.subTest(args=args):
                self.cli(*args, '--plan', error='use --wrapped-skill-ready')
                self.assertFalse(self.probes or self.commands)

    def test_original_command_builds_ritel_before_host_tests_and_linux_release(self):
        version = '2.21.5.13-ritel.forwarding1'
        receipt = self.cli('--ritel', '--version', version, '--output', self.output)
        result = package.manifest(Path(receipt['manifest']))
        self.assertEqual([cmd[0] for cmd, env in self.commands], ['pnpm-fixture', 'go-fixture', 'go-fixture'])
        (_, vite), (_, test), (command, env) = self.commands
        self.assertEqual(vite['VITE_RITEL_CONSOLE_ORIGIN'], 'https://dash.ritel.si')
        self.assertNotIn('VITE_UNRELATED', vite)
        self.assertEqual((test['GOOS'], test['GOARCH']), ('darwin', 'arm64'))
        self.assertEqual((env['GOOS'], env['GOARCH'], env['CGO_ENABLED']), ('linux', 'amd64', '0'))
        self.assertEqual((env['GOPROXY'], env['GOSUMDB']), ('off', 'off'))
        self.assertIn('-trimpath', command)
        self.assertIn(f'main.Version={version}', command[command.index('-ldflags')+1])
        self.assertEqual(result['build_date'], '2023-11-14T22:13:20Z')
        self.assertEqual(result['source']['commit'], COMMIT)
        self.assertEqual(result['public_origins']['console'], 'https://dash.ritel.si')
        self.assertEqual(result['binary']['sha256'], build.sha(self.output/'sub2api'))
        self.assertEqual(result['frontend'], build.files(self.embedded))
        self.assertEqual(result['inputs']['ritel-console/pnpm-lock.yaml'], build.sha(self.root/'ritel-console/pnpm-lock.yaml'))
        check = self.cli('--check-console', receipt['console'], '--ritel')
        self.assertEqual(check['artifact_sha256'], result['console']['artifact_sha256'])

    def test_console_only_needs_no_backend_or_go_and_is_portable(self):
        shutil.rmtree(self.root/'backend')
        self.env['SOURCE_DATE_EPOCH'] = '1700000001'
        plan = self.cli('--plan', '--console-only')
        self.assertEqual(len(plan['steps']), 1)
        self.assertFalse(Path(plan['output']).exists())
        receipt = self.cli('--console-only')
        directory = Path(receipt['console'])
        self.assertEqual(str(directory), plan['output'])
        self.assertEqual([cmd for cmd, env in self.commands], plan['steps'])
        self.assertEqual({args[0] for args in self.probes}, {'git', 'pnpm-fixture', 'node'})
        self.assertEqual({p.name for p in directory.iterdir()}, {'console.json', 'dist'})
        data = json.loads((directory/'console.json').read_bytes())
        self.assertEqual(data['files'], build.files(directory/'dist'))
        self.assertEqual(data['inputs']['contracts/console.openapi.json'], build.sha(self.contract))
        self.assertEqual(data['version'], '1.2.3')
        self.assertEqual(data['build_date'], '2023-11-14T22:13:21Z')
        self.assertEqual(data['public_origins'], {'account': '', 'console': ''})
        self.assertEqual(self.commands[0][1]['VITE_RITEL_CONSOLE_ORIGIN'], '')
        directory.rename(self.artifact)
        # Run the actual checker in a checkout with only the contract and no tools on PATH.
        shutil.rmtree(self.root/'ritel-console')
        script = self.root/'deploy/build-local.py'
        script.parent.mkdir()
        shutil.copyfile(build.__file__, script)
        before = build.files(self.work)
        result = subprocess.run([sys.executable, str(script), '--check-console', str(self.artifact)],
                                env={'PATH': ''}, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)['source']['commit'], COMMIT)
        self.assertEqual(build.files(self.work), before)

    def test_external_console_retains_its_own_inputs_version_and_commit_without_node(self):
        first = self.portable('--ritel', '--version', 'console-7')
        shutil.rmtree(self.root/'ritel-console')
        self.commit, self.tree = 'd'*40, 'e'*40
        self.env['SOURCE_DATE_EPOCH'] = '1800000000'
        args = ('--console', self.artifact, '--ritel', '--arch', 'arm64')
        plan = self.cli('--plan', *args)
        self.assertEqual(plan['console_source'], first['source'])
        self.assertEqual(plan['console_manifest_sha256'], build.sha(self.artifact/'console.json'))
        self.assertEqual([step[0] for step in plan['steps']], ['go-fixture'])
        self.assertFalse(Path(plan['output']).exists())
        self.assertEqual({p[0] for p in self.probes}, {'git', 'sh'})
        receipt = self.cli(*args)
        self.assertEqual(Path(receipt['manifest']).parent, Path(plan['output']))
        result = package.manifest(Path(receipt['manifest']))
        self.assertEqual({args[0] for args in self.probes}, {'git', 'sh', 'go-fixture'})
        self.assertEqual([cmd[1] for cmd, env in self.commands], ['test', 'build'])
        command, env = self.commands[-1]
        self.assertEqual((env['GOOS'], env['GOARCH']), ('linux', 'arm64'))
        flags = command[command.index('-ldflags')+1]
        self.assertIn('main.Commit='+self.commit, flags)
        self.assertIn('main.Version=2.32.5', flags)
        self.assertEqual(result['source']['commit'], self.commit)
        self.assertEqual(result['version'], '2.32.5')
        self.assertEqual(result['console']['version'], 'console-7')
        self.assertEqual(result['console']['source']['commit'], COMMIT)
        provenance = result['console'].copy()
        self.assertEqual(provenance.pop('manifest_sha256'), build.sha(self.artifact/'console.json'))
        self.assertEqual({**provenance, 'files': result['frontend']}, first)
        self.assertEqual(result['tools'], dict(first['tools'], go='go1.27.3'))
        for name, value in first['inputs'].items():
            self.assertEqual(result['inputs'][name], value)

    def test_default_release_directories_distinguish_two_consoles_for_the_same_backend(self):
        first = self.cli('--console-only', '--ritel')
        (self.root/'ritel-console/pnpm-lock.yaml').write_text('upgraded lockfile')
        self.commit = 'c'*40
        second = self.cli('--console-only', '--ritel')
        plans = [self.cli('--plan', '--console', receipt['console'], '--ritel') for receipt in (first, second)]
        self.assertNotEqual(plans[0]['output'], plans[1]['output'])
        self.assertEqual(plans[0]['source'], plans[1]['source'])
        self.assertEqual(plans[0]['console_version'], plans[1]['console_version'])

    def test_console_cannot_fall_back_to_local_sources_or_rebuild_a_bare_dist(self):
        self.portable('--ritel')
        manifest = self.artifact/'console.json'
        original = manifest.read_text()
        manifest.unlink()
        self.cli('--console', self.artifact, '--ritel', '--output', self.output, error='console.json')
        self.assertFalse(self.probes or self.commands or self.output.exists())
        manifest.write_text('{"version":"misleading",'+original[1:])
        self.cli('--plan', '--console', self.artifact, '--ritel', error='duplicate field')
        self.assertFalse(self.probes or self.commands)

    def test_invalid_pairing_rejected_before_writes_or_tools(self):
        self.portable('--ritel')
        for args in [(), ('--account-origin', 'https://other.example', '--console-origin', 'https://dash.ritel.si'),
                     ('--account-origin', 'https://account.ritel.si', '--console-origin', 'https://other.example')]:
            with self.subTest(args=args):
                self.cli('--console', self.artifact, '--output', self.output, *args, error='origins')
                self.assertEqual(self.probes, [])
        self.cli('--check-console', self.artifact, '--ritel', '--account-origin', 'https://other.example', error='origins')
        self.contract.write_text('{"openapi":"3.1.0"}')  # Same JSON, different bytes.
        for mode in ['--console', '--check-console']:
            self.cli(mode, self.artifact, '--ritel', '--output', self.output, error='console.openapi.json')
            self.assertEqual(self.probes, [])
        self.contract.unlink()
        self.cli('--check-console', self.artifact, '--ritel', error='console.openapi.json')
        self.cli('--console-only', '--output', self.output, error='console.openapi.json')
        self.assertFalse(self.output.exists())
        self.assertEqual((self.embedded/'stale.js').read_text(), 'old')

    def test_missing_changed_unlisted_or_linked_payload_is_rejected(self):
        self.portable()
        for case in ['missing', 'changed', 'extra', 'linked file', 'linked dir', 'linked dist', 'linked manifest', 'linked root']:
            with self.subTest(case=case):
                directory = self.work/case
                shutil.copytree(self.artifact, directory)
                lazy = directory/'dist/assets/lazy.js'
                if case == 'missing':
                    lazy.unlink()
                elif case == 'changed':
                    lazy.write_text('other')
                elif case == 'extra':
                    (directory/'dist/extra.js').write_text('extra')
                else:
                    name = {'linked file': 'dist/assets/lazy.js', 'linked dir': 'dist/assets', 'linked dist': 'dist',
                            'linked manifest': 'console.json', 'linked root': '.'}[case]
                    target = directory/name
                    if target.is_dir():
                        shutil.rmtree(target)
                    else:
                        target.unlink()
                    target.symlink_to(self.artifact/name)
                self.cli('--console', directory, '--output', self.output, error='symlink|unsafe|mismatch')
                self.assertFalse(self.output.exists())
                self.assertFalse(self.probes or self.commands)

    def test_metadata_tampering_and_invalid_provenance_are_rejected(self):
        original = self.portable()
        for case in ['commit', 'dirty', 'missing lockfile', 'invalid version', 'tool', 'contract']:
            with self.subTest(case=case):
                data = copy.deepcopy(original)
                if case == 'commit':
                    data['source']['commit'] = 'd'*40
                elif case == 'dirty':
                    data['source']['clean'] = False
                elif case == 'missing lockfile':
                    del data['inputs']['ritel-console/pnpm-lock.yaml']
                elif case == 'invalid version':
                    data['version'] = 'bad version'
                elif case == 'tool':
                    del data['tools']['node']
                else:
                    del data['inputs']['contracts/console.openapi.json']
                if case != 'commit':
                    del data['artifact_sha256']
                    data['artifact_sha256'] = build.digest(data)
                (self.artifact/'console.json').write_text(json.dumps(data))
                self.cli('--check-console', self.artifact, error='console.json')
                self.assertFalse(self.probes or self.commands)

    def test_incomplete_html_references_are_rejected_even_on_first_build(self):
        execute = self.execute

        def missing_asset(*args, **kwargs):
            execute(*args, **kwargs)
            (self.artifact/'dist/assets/app.css').unlink()

        self.execute = missing_asset
        self.cli('--console-only', '--output', self.artifact, error='app.css')
        self.assertFalse((self.artifact/'console.json').exists())

    def test_external_mutation_during_go_build_prevents_release(self):
        self.portable()
        execute = self.execute

        def change_after_copy(*args, **kwargs):
            execute(*args, **kwargs)
            (self.artifact/'dist/assets/lazy.js').write_text('changed')

        self.execute = change_after_copy
        self.cli('--console', self.artifact, '--output', self.output, error='mismatch')
        self.assertFalse((self.output/'manifest.json').exists())

    def test_dirty_tree_or_ignored_vite_overrides_fail_before_output_or_tool_execution(self):
        self.dirty = True
        self.cli('--version', '1', '--output', self.output, error='clean')
        self.assertFalse(self.commands or self.output.exists())
        self.dirty = False
        for name in ('vite.config.js', 'vite.config.mjs', '.env.production.local'):
            with self.subTest(name=name):
                override = self.root/'ritel-console'/name
                override.write_text('local')
                self.cli('--version', '1', '--output', self.output, error=name)
                self.assertEqual({args[0] for args in self.probes}, {'git'})
                self.assertFalse(self.commands or self.output.exists())
                override.unlink()


class RuntimeContractTests(unittest.TestCase):
    def setUp(self):
        self.value = {'version': '2.17.9.1-ritel', 'source': {'commit': COMMIT},
                      'binary': {'sha256': 'c'*64}, 'platform': 'linux/amd64'}
        self.base = {'Config': {'User': '1000:1000', 'Env': ['PATH=/bin'],
                                'Healthcheck': {'Test': ['CMD', 'health']}, 'Labels': {'keep': 'yes'}},
                     'RootFS': {'Layers': ['runtime']}}
        self.candidate = copy.deepcopy(self.base)
        self.candidate.update(Os='linux', Architecture='amd64')
        self.candidate['RootFS']['Layers'] += ['binary', 'resources']
        self.candidate['Config']['Labels'].update({'org.opencontainers.image.version': self.value['version'],
                                                  'org.opencontainers.image.source': 'https://github.com/RitelDevs/sub2api',
                                                  'org.opencontainers.image.revision': COMMIT,
                                                  'io.ritel.binary.sha256': 'c'*64})

    def test_exact_runtime_config_and_two_artifact_layers(self):
        package.image_contract(self.base, self.candidate, self.value)

    def test_config_or_base_layer_drift_is_rejected(self):
        for key in ['User', 'Env', 'Healthcheck', 'Labels']:
            changed = copy.deepcopy(self.candidate)
            changed['Config'].pop(key)
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'Config'):
                package.image_contract(self.base, changed, self.value)
        changed = copy.deepcopy(self.candidate)
        changed['RootFS']['Layers'] = ['old-business', 'runtime', 'binary', 'resources']
        with self.assertRaisesRegex(ValueError, 'layers'):
            package.image_contract(self.base, changed, self.value)

    def test_payload_mutation_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory/'sub2api').write_bytes(b'binary')
            (directory/'resources').mkdir()
            (directory/'resources/pricing.json').write_text('{}')
            value = dict(self.value, format=1,
                         source={'commit': COMMIT, 'clean': True},
                         binary={'path': 'sub2api', 'bytes': 6, 'sha256': build.sha(directory/'sub2api')},
                         resources=build.files(directory/'resources'))
            path = directory/'manifest.json'
            path.write_text(json.dumps(value))
            package.manifest(path)
            (directory/'sub2api').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'verification'):
                package.manifest(path)

    def test_runtime_layout_binds_manifest_and_classic_config_ids(self):
        config = b'{"os":"linux"}'
        config_id = 'sha256:'+hashlib.sha256(config).hexdigest()
        image = json.dumps({'config': {'digest': config_id}}).encode()
        digest = 'sha256:'+hashlib.sha256(image).hexdigest()
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary)
            entries = {'oci-layout': b'{"imageLayoutVersion":"1.0.0"}',
                       'index.json': json.dumps({'manifests': [{'digest': digest}]}).encode(),
                       'blobs/sha256/'+digest[7:]: image, 'blobs/sha256/'+config_id[7:]: config}

            def save():
                with tarfile.open(work/'base.tar', 'w') as tar:
                    for name, content in entries.items():
                        member = tarfile.TarInfo(name)
                        member.size = len(content)
                        tar.addfile(member, io.BytesIO(content))

            save()
            for identity in (config_id, digest):
                with self.subTest(identity=identity):
                    self.assertEqual(package.runtime_layout(work/'base.tar', work/identity[7:], identity), digest)
            with self.assertRaisesRegex(ValueError, 'differs from inspected'):
                package.runtime_layout(work/'base.tar', work/'wrong', 'sha256:'+'f'*64)
            entries['blobs/sha256/'+config_id[7:]] = b'changed'
            save()
            with self.assertRaisesRegex(ValueError, 'blob digest'):
                package.runtime_layout(work/'base.tar', work/'changed', digest)

    def test_buildkit_uses_a_pinned_local_context_and_returns_an_untagged_id(self):
        base_id, digest, candidate_id = ('sha256:'+char*64 for char in 'abc')
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary).resolve()
            context = work/'context'

            def docker(args, check):
                self.assertTrue(check)
                if args[:3] == ['docker', 'image', 'save']:
                    self.assertEqual(args[-1], base_id)
                    return
                self.assertEqual(args[:2], ['docker', 'build'])
                self.assertIn(f'runtime=oci-layout://{work}/runtime@{digest}', args)
                self.assertIn('--network=none', args)
                self.assertIn('--pull=false', args)
                self.assertNotIn('-t', args)
                self.assertNotIn('--tag', args)
                self.assertEqual(args[-1], str(context))
                Path(args[args.index('--iidfile')+1]).write_text(candidate_id)

            with patch.object(package.subprocess, 'run', side_effect=docker), \
                    patch.object(package, 'runtime_layout', return_value=digest), \
                    patch.object(package, 'inspect', return_value={'Id': candidate_id}) as inspect:
                candidate, identity = package.build_candidate(work, context, {'Id': base_id}, self.value)
                self.assertEqual((candidate['Id'], identity), (candidate_id, digest))
                inspect.assert_called_once_with(candidate_id)
                inspect.return_value = {'Id': base_id}
                with self.assertRaisesRegex(ValueError, 'BuildKit result'):
                    package.build_candidate(work, context, {'Id': base_id}, self.value)

    def test_tag_and_receipt_follow_verified_image_only(self):
        base_id, candidate_id, digest = ('sha256:'+char*64 for char in 'abc')
        base = dict(self.base, Id=base_id, Os='linux', Architecture='amd64')
        candidate = dict(self.candidate, Id=candidate_id, Size=100)
        for case in ('success', 'manifest changed', 'bad resource', 'tag raced'):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as temporary:
                directory = Path(temporary)
                (directory/'sub2api').write_bytes(b'binary')
                (directory/'resources').mkdir()
                (directory/'resources/pricing.json').write_text('{}')
                binary_sha = build.sha(directory/'sub2api')
                candidate['Config']['Labels']['io.ritel.binary.sha256'] = binary_sha
                value = dict(self.value, format=1, source={'commit': COMMIT, 'clean': True},
                             binary={'path': 'sub2api', 'bytes': 6, 'sha256': binary_sha},
                             resources=build.files(directory/'resources'))
                path = directory/'manifest.json'
                path.write_text(json.dumps(value))
                tag = 'example:release'
                args = ['package-runtime.py', '--manifest', str(path), '--runtime-image',
                        'example/runtime@'+digest, '--tag', tag]
                tagged = []

                def run(command):
                    if command[:3] == ['docker', 'image', 'tag']:
                        tagged.append(command[3:])
                        return ''
                    self.assertIn('--pull=never', command)
                    if base_id in command:
                        return ''
                    self.assertIn(candidate_id, command)
                    if case == 'manifest changed':
                        path.write_text('{}')
                    resource = 'x'*64 if case == 'bad resource' else value['resources']['pricing.json']
                    return binary_sha+'  /app/sub2api\n'+resource+'  /app/resources/pricing.json'

                final = base if case == 'tag raced' else candidate
                with patch('sys.argv', args), patch.object(package, 'run', side_effect=run), \
                        patch.object(package, 'inspect', side_effect=[base, final]), \
                        patch.object(package, 'build_candidate', return_value=(candidate, digest)):
                    if case == 'success':
                        package.main()
                    else:
                        with self.assertRaisesRegex(ValueError, 'manifest changed|resource hash|target tag'):
                            package.main()
                self.assertEqual(tagged, [[candidate_id, tag]] if case in ('success', 'tag raced') else [])
                receipts = list(directory.glob('image-*.json'))
                self.assertEqual(len(receipts), int(case == 'success'))
                if receipts:
                    receipt = json.loads(receipts[0].read_bytes())
                    self.assertEqual(receipt['image'], candidate_id)
                    self.assertEqual(receipt['runtime_manifest'], digest)


if __name__ == '__main__':
    unittest.main()

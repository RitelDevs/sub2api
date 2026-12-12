"""Offline orchestration/contract checks; these do not claim a compiled release."""
import argparse
import copy
import hashlib
import importlib.util
import io
import json
from pathlib import Path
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
                      'https://example.com?q=x', 'https://example.com#x', 'https://example.com\n']:
            with self.subTest(value=value), self.assertRaises(argparse.ArgumentTypeError):
                build.origin(value)

    def test_symlink_resource_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory/'file').write_text('data')
            (directory/'alias').symlink_to(directory/'file')
            with self.assertRaisesRegex(ValueError, 'symlinks'):
                build.files(directory)

    def test_frontend_precedes_embed_and_build_and_date_is_fixed(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary).resolve()
            root, output = parent/'source', parent/'artifact'
            (root/'frontend').mkdir(parents=True)
            (root/'backend/resources').mkdir(parents=True)
            (root/'backend/internal/web').mkdir(parents=True)
            (root/'frontend/package.json').write_text('{"packageManager":"pnpm@9.15.9"}')
            for name in ['frontend/pnpm-lock.yaml', 'backend/go.mod', 'backend/go.sum', 'backend/resources/pricing.json']:
                (root/name).write_text('fixture')
            (root/'backend/go.mod').write_text('module fixture\n\ngo 1.27.3\n')
            commands = []

            def capture(args):
                if args[:3] == ['git', 'rev-parse', 'HEAD']:
                    return COMMIT
                if args[:3] == ['git', 'rev-parse', 'HEAD^{tree}']:
                    return 'b'*40
                if args[:2] == ['git', 'status']:
                    return ''
                if args[:2] == ['git', 'show']:
                    return '1700000000'
                if args == ['go-fixture', 'version']:
                    return 'go1.27.3'
                if args == ['go-fixture', 'env', 'GOHOSTOS', 'GOHOSTARCH']:
                    return 'darwin\narm64'
                if args[:3] == ['go-fixture', 'version', '-m']:
                    return COMMIT+' vcs.modified=false'
                if args == ['pnpm-fixture', '--version']:
                    return '9.15.9'
                if args == ['node', '--version']:
                    return 'v24.0.0'
                raise AssertionError(args)

            def run(args, **kwargs):
                commands.append((args, kwargs))
                if args[0] == 'pnpm-fixture':
                    dist = root/'frontend/dist'
                    (dist/'assets').mkdir(parents=True)
                    (dist/'index.html').write_text('<script src="/assets/app.js"></script>')
                    (dist/'assets/app.js').write_text('fixture')
                elif args[1] == 'build':
                    self.assertEqual(build.files(root/'backend/internal/web/dist'), build.files(root/'frontend/dist'))
                    (output/'sub2api').write_bytes(b'fixture executable')

            argv = ['build-local.py', '--ritel', '--version', '2.21.5.13-ritel.forwarding1', '--go', 'go-fixture',
                    '--pnpm', 'pnpm-fixture', '--offline', '--output', str(output)]
            with patch.object(build, 'ROOT', root), patch.object(build, 'capture', side_effect=capture), \
                    patch.object(build.subprocess, 'run', side_effect=run), patch('sys.argv', argv), \
                    patch.dict(build.os.environ, {}, clear=True):
                build.main()
            result = json.loads((output/'manifest.json').read_text())
            self.assertEqual([command[0][0] for command in commands], ['pnpm-fixture', 'go-fixture', 'go-fixture'])
            self.assertEqual(commands[0][0][5:], ['--config', 'vite.config.ts', '--outDir', 'dist'])
            self.assertEqual(result['build_date'], '2023-11-14T22:13:20Z')
            self.assertEqual(result['source']['commit'], COMMIT)
            self.assertEqual(result['public_origins']['console'], 'https://dash.ritel.si')
            test_env = commands[1][1]['env']
            self.assertEqual(commands[1][0][1], 'test')
            self.assertEqual((test_env['GOOS'], test_env['GOARCH']), ('darwin', 'arm64'))
            environment = commands[-1][1]['env']
            self.assertEqual((environment['GOOS'], environment['GOARCH']), ('linux', 'amd64'))
            self.assertEqual(environment['CGO_ENABLED'], '0')
            self.assertEqual(environment['GOPROXY'], 'off')
            self.assertIn('-trimpath', commands[-1][0])
            self.assertEqual(result['binary']['sha256'], build.sha(output/'sub2api'))

    def test_shadow_vite_config_fails_even_when_git_is_clean(self):
        for name in ('vite.config.js', 'vite.config.mjs'):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temporary:
                root, output = Path(temporary)/'source', Path(temporary)/'artifact'
                (root/'frontend').mkdir(parents=True)
                (root/'frontend/vite.config.ts').write_text('export default {}')
                (root/'frontend'/name).write_text('export default { base: "/stale/" }')
                before = {'commit': COMMIT, 'clean': True, 'epoch': 1700000000}
                with patch.object(build, 'ROOT', root), patch.object(build, 'source', return_value=before), \
                        patch('sys.argv', ['build-local.py', '--version', '1.0', '--output', str(output)]), \
                        patch('sys.stderr', new_callable=io.StringIO) as errors, \
                        patch.object(build, 'capture') as capture, self.assertRaises(SystemExit):
                    build.main()
                self.assertIn(name, errors.getvalue())
                capture.assert_not_called()
                self.assertFalse(output.exists())

    def test_dirty_tree_fails_before_output_or_tool_execution(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)/'artifact'
            before = {'commit': COMMIT, 'tree': 'b'*40, 'clean': False, 'epoch': 1700000000}
            with patch.object(build, 'ROOT', Path(temporary)/'source'), \
                    patch.object(build, 'source', return_value=before), \
                    patch('sys.argv', ['build-local.py', '--version', '1.0', '--output', str(output)]), \
                    patch.object(build.subprocess, 'run') as run, self.assertRaises(SystemExit):
                build.main()
            run.assert_not_called()
            self.assertFalse(output.exists())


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

#!/usr/bin/env python3
"""Build a portable Ritel console or a Linux server with a verified console."""
import argparse
import datetime
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = 'contracts/console.openapi.json'
CONSOLE_INPUTS = ('ritel-console/package.json', 'ritel-console/pnpm-lock.yaml', 'ritel-console/vite.config.ts', CONTRACT)
GO_INPUTS = ('backend/go.mod', 'backend/go.sum')
RITEL = {'account': 'https://account.ritel.si', 'console': 'https://dash.ritel.si'}
VERSION = re.compile(r'[A-Za-z0-9][A-Za-z0-9.+_-]*')
GIT_ID = re.compile(r'[0-9a-f]{40}')


def sha(path):
    checksum = hashlib.sha256()
    with Path(path).open('rb') as stream:
        while chunk := stream.read(1024 * 1024):
            checksum.update(chunk)
    return checksum.hexdigest()


def digest(value):
    data = json.dumps(value, sort_keys=True, separators=(',', ':')).encode()
    return hashlib.sha256(data).hexdigest()


def files(directory):
    result = {}

    def visit(path):
        if path.is_symlink():
            raise ValueError(f'symlinks are not release inputs: {path}')
        if path.is_dir():
            for child in sorted(path.iterdir()):
                visit(child)
        elif path.is_file() and path != directory:
            result[path.relative_to(directory).as_posix()] = sha(path)
        else:
            raise ValueError(f'missing or invalid release input: {path}')

    visit(directory)
    return result


def input_sha(name):
    path = ROOT/name
    if path.resolve() != path or not path.is_file():
        raise ValueError(f'missing or unsafe build input: {name}')
    return sha(path)


def inputs(names):
    return {name: input_sha(name) for name in names}


def capture(args, env=None, **kwargs):
    return subprocess.check_output(args, cwd=ROOT, text=True, env=env, **kwargs).strip()


def origin(value):
    if value == '':
        return value
    try:
        parsed = urlsplit(value)
        host = parsed.hostname
        port = parsed.port
    except ValueError as error:
        raise argparse.ArgumentTypeError('invalid HTTPS origin') from error
    authority = f'[{host}]' if host and ':' in host else host
    if port is not None and port != 443:
        authority = f'{authority}:{port}'
    if not host or value != f'https://{authority}' or re.search(r'[\s\\\x00-\x1f]', value):
        raise argparse.ArgumentTypeError('expected an exact HTTPS origin without a path or credentials')
    return value


def source():
    commit = capture(['git', 'rev-parse', 'HEAD'])
    if not GIT_ID.fullmatch(commit):
        raise ValueError('a Git commit is required')
    return {'commit': commit, 'tree': capture(['git', 'rev-parse', 'HEAD^{tree}']),
            'clean': not capture(['git', 'status', '--porcelain=v1'], dict(os.environ, GIT_OPTIONAL_LOCKS='0')),
            'epoch': int(capture(['git', 'show', '-s', '--format=%ct', 'HEAD']))}


def build_date(epoch):
    if type(epoch) is not int or epoch < 0:
        raise ValueError('source date epoch must be a nonnegative integer')
    return datetime.datetime.fromtimestamp(epoch, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


class EntryAssets(HTMLParser):
    """Check local entry points even if an incomplete dist was hashed as-is."""
    def __init__(self):
        super().__init__()
        self.paths = set()
        self.has_entry = False

    def handle_starttag(self, tag, attrs):
        attr = {'script': 'src', 'link': 'href', 'img': 'src'}.get(tag)
        ref = dict(attrs).get(attr)
        if not ref:
            return
        url = urlsplit(ref)
        if url.scheme or url.netloc or not url.path:
            return
        path = unquote(url.path).removeprefix('/').removeprefix('./')
        self.paths.add(path)
        if tag == 'script' and path.startswith('assets/') and path.endswith('.js'):
            self.has_entry = True


def dist_files(directory):
    assets = files(directory)
    if 'index.html' not in assets:
        raise ValueError('console dist is missing index.html')
    entry = EntryAssets()
    entry.feed((directory/'index.html').read_text(encoding='utf-8'))
    entry.close()
    if not entry.has_entry:
        raise ValueError('console index.html is missing its assets/*.js entry')
    for name in entry.paths:
        if name not in assets or not (directory/name).stat().st_size:
            raise ValueError(f'missing or empty console asset: {name}')
    return assets


def check_metadata(data, origins):
    if not isinstance(data, dict) or type(data.get('format')) is not int or data['format'] != 1:
        raise ValueError('unsupported console.json format')
    src, tools, recorded = data.get('source'), data.get('tools'), data.get('inputs')
    if (not isinstance(src, dict) or src.get('clean') is not True or src.get('path') != 'ritel-console'
            or not all(isinstance(src.get(key), str) and GIT_ID.fullmatch(src[key]) for key in ('commit', 'tree'))
            or type(src.get('epoch')) is not int or src['epoch'] < 0):
        raise ValueError('invalid console.json source')
    if (not isinstance(data.get('version'), str) or not VERSION.fullmatch(data['version'])
            or data.get('build_date') != build_date(data.get('source_date_epoch'))):
        raise ValueError('invalid console.json version or build date')
    if (not isinstance(tools, dict) or tools.keys() != {'node', 'pnpm'}
            or not all(isinstance(v, str) and VERSION.fullmatch(v) for v in tools.values())):
        raise ValueError('invalid console.json tool versions')
    if (not isinstance(recorded, dict) or recorded.keys() != set(CONSOLE_INPUTS)
            or not all(isinstance(v, str) and re.fullmatch('[0-9a-f]{64}', v) for v in recorded.values())):
        raise ValueError('invalid console.json input hashes')
    if data.get('public_origins') != origins:
        raise ValueError('console public origins differ from the requested pair')
    if recorded[CONTRACT] != input_sha(CONTRACT):
        raise ValueError(f'console contract differs from {CONTRACT}')
    if data.get('artifact_sha256') != digest({k: v for k, v in data.items() if k != 'artifact_sha256'}):
        raise ValueError('console.json checksum mismatch')


def unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError('duplicate field in console.json')
    return fields


def verify_console(directory, origins):
    if directory.is_symlink():
        raise ValueError('console directory must not be a symlink')
    manifest = directory/'console.json'
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError('missing or unsafe console.json')
    if {p.name for p in directory.iterdir()} != {'console.json', 'dist'}:
        raise ValueError('expected only console.json and dist/ in the console directory')
    raw = manifest.read_bytes()
    data = json.loads(raw, object_pairs_hook=unique_fields)
    check_metadata(data, origins)
    actual = dist_files(directory/'dist')
    expected = data.get('files')
    if not isinstance(expected, dict):
        raise ValueError('invalid console.json files')
    for name in sorted(actual.keys() | expected.keys()):
        if name not in actual or actual[name] != expected.get(name):
            raise ValueError(f'console dist file list or SHA-256 mismatch: {name}')
    return dict(data, manifest_sha256=hashlib.sha256(raw).hexdigest())


def check_frontend():
    for name in ('vite.config.js', 'vite.config.mjs', '.env', '.env.local', '.env.production', '.env.production.local'):
        path = ROOT/'ritel-console'/name
        if path.is_symlink() or path.exists():
            raise ValueError(f'local override ritel-console/{name} is not allowed in a release build')


def run(output, name, command, cwd, env):
    print('START '+name, flush=True)
    with (output/(name+'.log')).open('x') as log:
        subprocess.run(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
    print('PASS '+name, flush=True)


def write_json(path, value):
    with path.open('x', encoding='utf-8') as stream:
        stream.write(json.dumps(value, sort_keys=True, indent=2)+'\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--console-only', action='store_true', help='build only the portable Ritel console')
    mode.add_argument('--console', type=Path, help='embed this prebuilt console directory without Node or pnpm')
    mode.add_argument('--check-console', type=Path, help='verify a console directory and its pairing without writing files')
    parser.add_argument('--ritel', action='store_true', help='use the public account.ritel.si / dash.ritel.si origins')
    parser.add_argument('--wrapped-skill-ready', action='store_true',
                        help='enable the annual summary skill in a new --ritel console build')
    parser.add_argument('--account-origin', type=origin)
    parser.add_argument('--console-origin', type=origin)
    parser.add_argument('--go', default=os.environ.get('GO', 'go'))
    parser.add_argument('--pnpm', default='pnpm')
    parser.add_argument('--arch', choices=('amd64', 'arm64'), default='amd64')
    parser.add_argument('--version')
    parser.add_argument('--output', type=Path, help='new output directory; defaults to the local cache')
    parser.add_argument('--offline', action='store_true', help='require dependencies already in local caches')
    parser.add_argument('--plan', action='store_true', help='show the plan without building')
    args = parser.parse_args()
    if args.wrapped_skill_ready:
        # Keep argparse abbreviations for existing options, but require this opt-in in full.
        if '--wrapped-skill-ready' not in sys.argv[1:] or not args.ritel or args.console or args.check_console:
            parser.error('use --wrapped-skill-ready only with --ritel when building the console from source')
    origins = dict(RITEL) if args.ritel else {'account': '', 'console': ''}
    for key, value in [('account', args.account_origin), ('console', args.console_origin)]:
        if value is not None:
            if args.ritel and value != RITEL[key]:
                parser.error('--ritel requires the public Ritel origins')
            origins[key] = value
    if bool(origins['account']) != bool(origins['console']):
        parser.error('account and console origins must be supplied together')
    try:
        build(args, origins)
    except (ValueError, OSError, OverflowError) as error:
        parser.error(str(error))


def build_console(command, output, directory, release, env, package, *, wrapped_skill_ready=False):
    origins = release['public_origins']
    env = dict(env, VITE_RITEL_ACCOUNT_ORIGIN=origins['account'], VITE_RITEL_CONSOLE_ORIGIN=origins['console'])
    tools = {'node': capture(['node', '--version'], env), 'pnpm': capture([command[0], '--version'], env)}
    if package['packageManager'] != 'pnpm@'+tools['pnpm']:
        raise ValueError('pnpm must match ritel-console/package.json packageManager exactly')

    if directory != output:
        directory.mkdir()
    if wrapped_skill_ready:
        env['VITE_WRAPPED_SKILL_READY'] = 'true'
    run(output, 'frontend', command, ROOT, env)
    check_frontend()
    assets = dist_files(directory/'dist')
    if source() != release['source'] or inputs(CONSOLE_INPUTS) != release['inputs']:
        raise ValueError('source or console inputs changed during the build')
    data = dict(release, source=dict(release['source'], path='ritel-console'), tools=tools, files=assets)
    data['artifact_sha256'] = digest(data)
    if directory == output:
        (output/'frontend.log').unlink()
    write_json(directory/'console.json', data)
    return verify_console(directory, origins)


def build_server(command, output, directory, console, release, env):
    go = command[0]
    recorded = inputs(GO_INPUTS)
    env = dict(env, GOTOOLCHAIN='local', CGO_ENABLED='0')
    go_version = capture([go, 'version'], env)
    expected_go = re.search(r'^go ([0-9.]+)$', (ROOT/'backend/go.mod').read_text(), re.MULTILINE)
    if not expected_go or not re.search(r'\bgo'+re.escape(expected_go[1])+r'\b', go_version):
        raise ValueError('Go must match the toolchain version in backend/go.mod')
    host_os, host_arch = capture([go, 'env', 'GOHOSTOS', 'GOHOSTARCH'], env).splitlines()
    embedded = ROOT/'backend/internal/web/dist'
    if embedded.is_symlink() or embedded.resolve() != embedded:
        raise ValueError('unsafe generated embed directory')
    if embedded.exists():
        shutil.rmtree(embedded)
    shutil.copytree(directory/'dist', embedded, symlinks=True)
    if files(embedded) != console['files']:
        raise ValueError('frontend embed copy differs')
    run(output, 'web-embed-test', [go, 'test', '-mod=readonly', '-tags', 'embed', './internal/web'],
        ROOT/'backend', dict(env, GOOS=host_os, GOARCH=host_arch))
    target_os, target_arch = release['platform'].split('/')
    run(output, 'backend', command, ROOT/'backend', dict(env, GOOS=target_os, GOARCH=target_arch))
    binary = output/'sub2api'
    commit = release['source']['commit']
    info = capture([go, 'version', '-m', str(binary)], env)
    if not {f'vcs.revision={commit}', 'vcs.modified=false'}.issubset(info.split()):
        raise ValueError('binary VCS provenance differs')
    (output/'go-build-info.txt').write_text(info+'\n')
    if (host_os, host_arch) == (target_os, target_arch):
        version_output = capture([str(binary), '--version'], stderr=subprocess.STDOUT)
        if release['version'] not in version_output or commit[:9] not in version_output:
            raise ValueError('built binary version differs')
        (output/'version.txt').write_text(version_output+'\n')
    resources = files(ROOT/'backend/resources')
    shutil.copytree(ROOT/'backend/resources', output/'resources', symlinks=True)
    if (source() != release['source'] or files(embedded) != console['files'] or inputs(GO_INPUTS) != recorded
            or files(output/'resources') != resources or verify_console(directory, release['public_origins']) != console):
        raise ValueError('source, resources or console changed during the build')
    # Preserve format 1 while keeping the producer's provenance separate from the Go build.
    result = dict(release, tools=dict(console['tools'], go=go_version), inputs={**console['inputs'], **recorded},
                  binary={'path': 'sub2api', 'bytes': binary.stat().st_size, 'sha256': sha(binary)},
                  frontend=console['files'], resources=resources,
                  console={key: value for key, value in console.items() if key != 'files'})
    write_json(output/'manifest.json', result)
    print(json.dumps({'manifest': str(output/'manifest.json'), 'sha256': sha(output/'manifest.json'),
                      'console': str(directory), 'artifact_sha256': console['artifact_sha256'],
                      'binary_sha256': result['binary']['sha256'], 'binary_bytes': result['binary']['bytes']}))


def print_console(directory, console):
    print(json.dumps({'console': str(directory), 'manifest': str(directory/'console.json'),
                      'sha256': console['manifest_sha256'], 'artifact_sha256': console['artifact_sha256'],
                      'version': console['version'], 'source': console['source'],
                      'public_origins': console['public_origins'], 'contract_sha256': console['inputs'][CONTRACT]}))


def build(args, origins):
    external = args.check_console or args.console
    if external:
        directory = external.expanduser().absolute()
        console = verify_console(directory, origins)
        # Resolve parent aliases (e.g. macOS /var) only after rejecting a symlink at the artifact root.
        directory = directory.resolve()
        if args.check_console:
            print_console(directory, console)
            return

    before = source()
    if not args.plan and not before['clean']:
        raise ValueError('release builds require a clean, committed source tree')
    if not external:
        if not args.plan:
            check_frontend()
        recorded = inputs(CONSOLE_INPUTS)
        package = json.loads((ROOT/'ritel-console/package.json').read_bytes())
    if args.console_only:
        version = args.version or package['version']
    else:
        version = args.version or capture(['sh', 'backend/scripts/resolve-version.sh'])
    if not isinstance(version, str) or not VERSION.fullmatch(version):
        raise ValueError('version contains unsupported characters')
    epoch = int(os.environ.get('SOURCE_DATE_EPOCH', before['epoch']))
    date = build_date(epoch)
    release = {'format': 1, 'source': before, 'version': version, 'build_date': date,
               'source_date_epoch': epoch, 'public_origins': origins}
    cache = Path(os.environ.get('XDG_CACHE_HOME', Path.home()/'.cache'))/'sub2api-build'/before['commit']
    variant = console['artifact_sha256'] if external else digest([version, epoch, origins])
    target = 'console' if args.console_only else args.arch
    if args.wrapped_skill_ready:
        target += '-wrapped'
    output = (args.output or cache/f'{target}-{variant}').expanduser().absolute()
    if output.is_symlink() or output.resolve().is_relative_to(ROOT):
        raise ValueError('keep release artifacts outside the source tree and avoid symlinks')
    output = output.resolve()
    steps = []
    if external:
        if directory.is_relative_to(ROOT/'backend/internal/web/dist'):
            raise ValueError('console input must be outside the generated embed directory')
        if output.is_relative_to(directory):
            raise ValueError('output must be outside the input console directory')
    else:
        directory = output if args.console_only else output/'console'
        frontend = [args.pnpm, '--dir', 'ritel-console', 'run', 'build', '--config', 'vite.config.ts',
                    '--outDir', str(directory/'dist')]
        steps.append(frontend)
    if not args.console_only:
        flags = f'-s -w -X main.Version={version} -X main.Commit={before["commit"]} -X main.Date={date} -X main.BuildType=release'
        backend = [args.go, 'build', '-mod=readonly', '-tags', 'embed', '-trimpath', '-ldflags', flags,
                   '-o', str(output/'sub2api'), './cmd/server']
        steps.append(backend)
    if args.plan:
        options = {'wrapped_skill_ready': True} if args.wrapped_skill_ready else {}
        print(json.dumps({'source': before, 'version': version, 'date': date, 'output': str(output),
                          **options,
                          'public_origins': origins, 'console': str(directory), 'contract': CONTRACT,
                          'contract_sha256': (console['inputs'] if external else recorded)[CONTRACT],
                          'console_manifest_sha256': console['manifest_sha256'] if external else None,
                          'console_source': console['source'] if external else dict(before, path='ritel-console'),
                          'console_version': console['version'] if external else version, 'steps': steps}, indent=2))
        return
    if output.exists():
        raise ValueError('output already exists; choose a new output directory')
    env = {key: value for key, value in os.environ.items() if not key.startswith('VITE_')}
    env.update(SOURCE_DATE_EPOCH=str(epoch))
    if args.offline:
        env.update(GOPROXY='off', GOSUMDB='off', npm_config_offline='true', COREPACK_ENABLE_NETWORK='0')
    output.mkdir(parents=True, mode=0o700)
    if not external:
        console = build_console(frontend, output, directory, dict(release, inputs=recorded), env, package,
                                wrapped_skill_ready=args.wrapped_skill_ready)
        if args.console_only:
            print_console(directory, console)
            return
    build_server(backend, output, directory, console, dict(release, platform='linux/'+args.arch), env)


if __name__ == '__main__':
    main()

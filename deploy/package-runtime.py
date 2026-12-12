#!/usr/bin/env python3
"""Package a verified local artifact on a fixed runtime, without compilation."""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('local_build', ROOT/'deploy/build-local.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def run(args):
    return subprocess.check_output(args, text=True).strip()


def inspect(name):
    return json.loads(run(['docker', 'image', 'inspect', name]))[0]


def manifest(path, data=None):
    path = path.resolve()
    value = json.loads(path.read_bytes() if data is None else data)
    binary = value['binary']
    if (value['format'] != 1 or value['source']['clean'] is not True
            or not re.fullmatch(r'[0-9a-f]{40}', value['source']['commit'])
            or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.+_-]*', value['version'])
            or binary['path'] != 'sub2api'
            or (path.parent/'sub2api').is_symlink()
            or (path.parent/'resources').is_symlink()
            or build.sha(path.parent/'sub2api') != binary['sha256']
            or (path.parent/'sub2api').stat().st_size != binary['bytes']
            or build.files(path.parent/'resources') != value['resources']):
        raise ValueError('artifact manifest or payload verification failed')
    return value


def runtime_layout(archive, layout, image_id):
    """Copy only OCI content from a local image save and pin the exported identity."""
    blobs = layout/'blobs/sha256'
    blobs.mkdir(parents=True)
    with tarfile.open(archive) as saved:
        for entry in saved:
            blob = re.fullmatch(r'blobs/sha256/([a-f0-9]{64})', entry.name)
            if not blob and entry.name not in ('oci-layout', 'index.json'):
                continue
            if not entry.isfile():
                raise ValueError('invalid runtime layout member')
            target = layout/entry.name
            with saved.extractfile(entry) as source, target.open('xb') as dest:
                shutil.copyfileobj(source, dest)
            if blob and build.sha(target) != blob[1]:
                raise ValueError('runtime blob digest mismatch')
    if not (layout/'oci-layout').is_file() or not (layout/'index.json').is_file():
        raise ValueError('docker image save must support OCI image layouts')
    # Containerd reports a manifest/index ID. The classic store reports a
    # config ID, so bind that ID to its exported manifest before using it.
    for descriptor in json.loads((layout/'index.json').read_bytes())['manifests']:
        digest = descriptor['digest']
        if not re.fullmatch(r'sha256:[a-f0-9]{64}', digest):
            raise ValueError('invalid runtime descriptor')
        image = json.loads((blobs/digest[7:]).read_bytes())
        if image_id in (digest, image.get('config', {}).get('digest')):
            return digest
    raise ValueError('exported runtime differs from inspected image')


def build_candidate(work, context, base, value):
    archive, layout, iid = work/'runtime.tar', work/'runtime', work/'image.id'
    subprocess.run(['docker', 'image', 'save', '--output', str(archive), base['Id']], check=True)
    digest = runtime_layout(archive, layout, base['Id'])
    # A named OCI context resolves locally. A Dockerfile FROM sha256:... is a
    # registry reference even with --pull=false and --network=none.
    subprocess.run(['docker', 'build', '--network=none', '--pull=false', '--no-cache',
                    '--platform', value['platform'], '--load', '--provenance=false',
                    '--build-context', f'runtime=oci-layout://{layout}@{digest}',
                    '--iidfile', str(iid), '--build-arg', 'VERSION='+value['version'],
                    '--build-arg', 'COMMIT='+value['source']['commit'],
                    '--build-arg', 'BINARY_SHA256='+value['binary']['sha256'], str(context)], check=True)
    image_id = iid.read_text().strip()
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', image_id):
        raise ValueError('invalid BuildKit image ID')
    candidate = inspect(image_id)
    if candidate['Id'] != image_id:
        raise ValueError('loaded image differs from BuildKit result')
    return candidate, digest


def image_contract(base, candidate, value):
    old, new = copy.deepcopy(base['Config']), copy.deepcopy(candidate['Config'])
    old_labels = old.pop('Labels', None) or {}
    new_labels = new.pop('Labels', None) or {}
    # Docker legacy builders may include their intermediate image bookkeeping.
    old.pop('Image', None)
    new.pop('Image', None)
    expected = dict(old_labels, **{'org.opencontainers.image.version': value['version'],
                                   'org.opencontainers.image.source': 'https://github.com/RitelDevs/sub2api',
                                   'org.opencontainers.image.revision': value['source']['commit'],
                                   'io.ritel.binary.sha256': value['binary']['sha256']})
    if old != new or new_labels != expected:
        raise ValueError('runtime image Config changed')
    layers = base['RootFS']['Layers']
    if candidate['RootFS']['Layers'][:-2] != layers or len(candidate['RootFS']['Layers']) != len(layers)+2:
        raise ValueError('image must contain only runtime + binary + resource layers')
    if candidate['Os']+'/'+candidate['Architecture'] != value['platform']:
        raise ValueError('candidate platform differs from artifact')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True, type=Path)
    parser.add_argument('--runtime-image', required=True, help='immutable sha256 image ID or repository@sha256 digest')
    parser.add_argument('--tag', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'(?:sha256:|[A-Za-z0-9][A-Za-z0-9._:/-]*@sha256:)[0-9a-f]{64}', args.runtime_image):
        parser.error('runtime-image must be immutable')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/-]*', args.tag):
        parser.error('unsupported image tag')
    path = args.manifest.resolve()
    data = path.read_bytes()
    value = manifest(path, data)
    base = inspect(args.runtime_image)
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', base['Id']):
        parser.error('invalid local runtime image ID')
    if args.runtime_image.startswith('sha256:') and args.runtime_image != base['Id']:
        parser.error('runtime image ID differs from requested identity')
    if (base['Os']+'/'+base['Architecture'] != value['platform']
            or len(base['RootFS']['Layers']) > 4):
        parser.error('expected a small, independently verified runtime baseline')
    probe = ['docker', 'run', '--rm', '--pull=never', '--network=none', '--read-only',
             '--cap-drop=ALL', '--security-opt=no-new-privileges:true', '--pids-limit=32',
             '--memory=128m', '--user=1000:1000', '--entrypoint=/bin/sh']
    # A missing visible binary alone is not proof about historical layers:
    # creation/approval of the runtime baseline is a separate release gate.
    run(probe+[base['Id'], '-ec',
               'test ! -e /app/sub2api; test -x /app/docker-entrypoint.sh; pg_dump --version; psql --version'])
    with tempfile.TemporaryDirectory(prefix='sub2api-package-') as temporary:
        work = Path(temporary).resolve()
        context = work/'context'
        context.mkdir()
        shutil.copyfile(path.parent/'sub2api', context/'sub2api')
        (context/'sub2api').chmod(0o755)
        shutil.copytree(path.parent/'resources', context/'resources', symlinks=True)
        shutil.copyfile(ROOT/'deploy/Dockerfile.runtime', context/'Dockerfile')
        (context/'.dockerignore').write_text('*\n!Dockerfile\n!sub2api\n!resources/\n!resources/**\n')
        if build.sha(context/'sub2api') != value['binary']['sha256'] or build.files(context/'resources') != value['resources']:
            raise ValueError('packaging context differs from artifact')
        candidate, runtime_digest = build_candidate(work, context, base, value)
    image_contract(base, candidate, value)
    resources = value['resources']
    observed = run(probe+[candidate['Id'], '-ec',
                          'test "$(stat -c %u:%g:%a /app/sub2api)" = 1000:1000:755; sha256sum /app/sub2api "$@"',
                          'verify', *('/app/resources/'+name for name in resources)])
    if [line.split()[0] for line in observed.splitlines()] != [value['binary']['sha256'], *resources.values()]:
        raise ValueError('packaged binary or resource hash differs')
    if path.read_bytes() != data:
        raise ValueError('artifact manifest changed during packaging')
    # Never resolve the candidate through a mutable tag before verification.
    run(['docker', 'image', 'tag', candidate['Id'], args.tag])
    if inspect(args.tag)['Id'] != candidate['Id']:
        raise ValueError('target tag changed during packaging')
    result = {'format': 1, 'image': candidate['Id'], 'runtime_image': base['Id'],
              'runtime_manifest': runtime_digest, 'manifest_sha256': hashlib.sha256(data).hexdigest(),
              'commit': value['source']['commit'],
              'binary_sha256': value['binary']['sha256'], 'bytes': candidate['Size'],
              'runtime_layers': len(base['RootFS']['Layers']), 'layers': len(candidate['RootFS']['Layers']),
              'runtime_config_preserved': True, 'previous_application_image_used': False}
    receipt = path.parent/('image-'+candidate['Id'][7:19]+'.json')
    with receipt.open('x') as stream:
        stream.write(json.dumps(result, sort_keys=True, indent=2)+'\n')
    print(json.dumps(result))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Archive the working frontend/Studio sources and record exactly which bytes were used."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

PREFIX = 'ritel-prism-source/'
FIXED_TIME = (2026, 12, 2, 0, 0, 0)
PUBLIC_BASE = 'https://raw.githubusercontent.com/RitelDevs/sub2api/'
PRISM_COMMIT = 'bf64fdc9ced2e485b60816e334601a565e1e144b'
# Known input directories. New implementation files, including untracked files, are captured from the working tree.
FRONTEND_DIRS = {'src', 'public', 'design-studio', 'build', 'scripts'}
FRONTEND_CONFIGS = {'.eslintignore', '.eslintrc.cjs', '.npmrc', 'index.html', 'package.json', 'pnpm-lock.yaml',
                    'postcss.config.js', 'tailwind.config.js', 'tsconfig.json', 'tsconfig.node.json', 'vite.config.ts', 'vitest.config.ts'}
ROOT_DOCS = {'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'README_EN.md', 'README.en.md'}
GENERATED_DIRS = {'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report', '__pycache__', '.cache', '.git'}
PRIVATE_SUFFIXES = {'.pem', '.p12', '.pfx', '.jks', '.key', '.sqlite', '.db', '.log', '.pyc', '.tsbuildinfo'}


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def include(path):
    parts = path.parts
    name = path.name
    if any(part.startswith('.env') or part in GENERATED_DIRS for part in parts):
        return False
    if name in {'.DS_Store', '.npmrc.user'} or path.suffix in PRIVATE_SUFFIXES:
        return False
    if (name in ROOT_DOCS and len(parts) == 1) or parts[0] == 'LICENSES' or parts[:2] == ('docs', 'legal'):
        return True
    if parts[0] != 'frontend' or len(parts) < 2:
        return False
    if len(parts) == 2:
        return name in FRONTEND_CONFIGS or name.endswith('.md')
    return parts[1] in FRONTEND_DIRS


def studio_public(root):
    prefix = Path('frontend/public/brand')
    selected = {prefix / 'brand.css', prefix / 'font-preloads.json'}
    catalog = json.loads((root / prefix / 'font-preloads.json').read_text())
    for face in catalog['fonts']:
        selected.add(Path('frontend/public') / face['href'].split('?', 1)[0].lstrip('/'))
    for style in ['Medium', 'Regular']:
        selected.add(prefix / f'fonts/ibmplexmono/woff2/IBMPlexMono-{style}-unicode-0040.woff2')
    return selected


def add(archive, path, data, executable=False):
    entry = ZipInfo(PREFIX + str(path), FIXED_TIME)
    entry.compress_type = ZIP_DEFLATED
    entry.external_attr = (0o100755 if executable else 0o100644) << 16
    archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=6)


RESTORE = '''#!/usr/bin/env python3
"""Optional recovery of exact upstream font bytes for regenerating the bundled font subsets."""
import hashlib, json, os
from pathlib import Path
from urllib.request import urlopen
from tempfile import NamedTemporaryFile
root=Path(__file__).resolve().parent
catalog=json.loads((root/'SOURCE-MANIFEST.json').read_text())['optional_font_sources']
for name, spec in catalog.items():
    path=root/name
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==spec['sha256']: continue
    with urlopen(spec['url'],timeout=120) as response: data=response.read()
    if len(data)!=spec['bytes'] or hashlib.sha256(data).hexdigest()!=spec['sha256']: raise ValueError('Unexpected upstream bytes for '+name)
    path.parent.mkdir(parents=True,exist_ok=True)
    with NamedTemporaryFile(dir=path.parent,delete=False) as tmp: tmp.write(data); staging=tmp.name
    os.replace(staging,path)
    print(name)
'''


def instructions(mode, revision):
    product = '''\nTo compile the production frontend, from `frontend/` run `pnpm run build`. Vite writes the site to `../backend/internal/web/dist`. For an alternative target run `pnpm run build --outDir dist`. The server is a separate deliverable.\n''' if mode == 'product' else ''
    product += '\nTo rebuild the Spectrum workspace, run `node design-studio/build.mjs ../index.html --spectrum` from `frontend/`. Place `prism-studio-source.zip` next to that HTML for the source download. The previous three-way comparison uses `--compare`.\n'
    return f'''# Ritel.SI frontend corresponding source\n\nThis {mode} archive contains the editable source and build inputs for the distributed Ritel.SI + Obsidian Prism {"frontend and Studio" if mode == "product" else "single-file Studio"}. Source files come from the checked-out working tree, including uncommitted edits. The upstream Sub2API base is `RitelDevs/sub2api@{revision}`. `SOURCE-MANIFEST.json` lists the exact paths and SHA-256 digests, working-tree changes and recovery URLs.\n\n## Build\n\nUse Node 22 or later, as required by `frontend/package.json`, and pnpm 9.15.9. From the extracted folder run the following commands.\n\n```sh\ncd frontend\npnpm install --frozen-lockfile\nnode design-studio/build.mjs ../prism-studio.html\n```\n\nThe HTML can be opened directly in a modern browser. The browser uses its embedded scripts, styles, fonts and synthetic data. Installing dependencies the first time requires the npm registry or a populated local pnpm store. With a populated pnpm store, `pnpm install --offline --frozen-lockfile` works. The build does not require any external font service or real accounts.\n{product}\n## Corresponding source and attribution\n\nThe original Sub2API frontend sources keep their notices and LGPL-3.0-or-later terms. The compiled frontend and Studio that combine these with the original Obsidian Prism visual modules are distributed subject to GPL-3.0. The separately identified optical modules and adaptations use GPL-3.0-only. Original system and renderer by RMvdesi, [Obsidian Prism]({"https://github.com/RMvdesi/obsidian-prism/tree/"+PRISM_COMMIT}), adapted for Ritel.SI on 2026-12-02. The full GPL-3.0, original NOTICE, third-party notices and citation are in `frontend/src/design/console/prism/upstream/`. Fonts, brand assets and other libraries retain their own licenses. Official source code references in `THIRD_PARTY_NOTICES.md` also describe components of the separate upstream backend.\n\nAll font files used during a normal build of this artifact are present. To regenerate or study the original font subsets, `python3 restore-font-inputs.py` retrieves exact, unchanged additional source fonts from the pinned Sub2API Git revision and verifies each SHA-256. The font regeneration sources and instructions are in `frontend/design-studio/prepare_fonts.py` and `frontend/public/brand/`. Use `frontend/src/design/console/prism/upstream/prepare.mjs` when updating derived optical modules from the fixed original commit.\n'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--studio', action='store_true', help='Include the exact runtime assets of the single-file Studio instead of the whole product font library.')
    args = parser.parse_args()
    root = args.checkout.resolve()
    dest = args.output
    if not dest.is_absolute() or root in dest.resolve().parents:
        parser.error('Pass an absolute archive path outside the source checkout.')
    revision = git(root, 'rev-parse', '--verify', 'HEAD').decode().strip()
    listed = git(root, 'ls-files', '-c', '-o', '--exclude-standard', '-z', '--', 'frontend', 'LICENSE', 'LICENSES', 'THIRD_PARTY_NOTICES.md', 'README*', 'docs/legal')
    files = sorted({Path(os.fsdecode(p)) for p in listed.split(b'\0') if p and include(Path(os.fsdecode(p)))})
    altered = git(root, 'diff', '--name-only', '-z', 'HEAD', '--', 'frontend/public/brand/fonts')
    changed_fonts = {Path(os.fsdecode(p)) for p in altered.split(b'\0') if p}
    pinned_font_blobs = git(root, 'ls-tree', '-r', '--name-only', '-z', 'HEAD', 'frontend/public/brand/fonts')
    recoverable = {Path(os.fsdecode(p)) for p in pinned_font_blobs.split(b'\0') if p} - changed_fonts
    active_fonts = studio_public(root)
    mode = 'studio' if args.studio else 'product'
    manifest = {'edition': mode, 'base_commit': revision, 'prism_commit': PRISM_COMMIT, 'files': {}, 'optional_font_sources': {}, 'working_tree_changes': []}
    dest.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=dest.parent, suffix='.tmp', delete=False) as temp:
        staging = Path(temp.name)
    try:
        with ZipFile(staging, 'w') as archive:
            for path in files:
                source = root / path
                if not source.exists():  # tracked deletion in the working tree
                    continue
                if source.is_symlink() or not source.is_file():
                    raise ValueError(f'Review non-regular source input {path}')
                font = path.parts[:4] == ('frontend', 'public', 'brand', 'fonts')
                optional = font and path in recoverable and (path.suffix == '.ttf' or (args.studio and path.suffix == '.woff2' and path not in active_fonts))
                data = source.read_bytes()
                if path.name == '.npmrc' and any(marker in data.lower() for marker in (b'_auth', b'password', b'token')):
                    raise ValueError('Private registry credentials found in frontend/.npmrc')
                info = {'bytes': len(data), 'sha256': digest(data)}
                if optional:
                    # The small edition needs only the optional title master and UI source files to regenerate its subsets.
                    if not args.studio or path.suffix == '.ttf' or 'notosanscjkhk' in path.parts:
                        manifest['optional_font_sources'][str(path)] = {**info, 'url': PUBLIC_BASE+revision+'/'+path.as_posix()}
                    continue
                manifest['files'][str(path)] = info
                add(archive, path, data, bool(source.stat().st_mode & 0o111))
            status = git(root, 'status', '--short', '-z', '--untracked-files=all', '--no-renames', '--', 'frontend', 'LICENSES', 'THIRD_PARTY_NOTICES.md')
            manifest['working_tree_changes'] = [os.fsdecode(row) for row in status.split(b'\0') if row and os.fsdecode(row[3:]) in manifest['files']]
            add(archive, 'SOURCE-BUILD.md', instructions(mode,revision).encode())
            add(archive, 'restore-font-inputs.py', RESTORE.encode(), True)
            add(archive, 'SOURCE-MANIFEST.json', (json.dumps(manifest,indent=2,ensure_ascii=False)+'\n').encode())
        os.replace(staging,dest)
    finally:
        if staging.exists(): staging.unlink()
    print(f'{dest}: {len(manifest["files"])} source files, {dest.stat().st_size:,} bytes, SHA-256 {digest(dest.read_bytes())}')


if __name__ == '__main__':
    main()

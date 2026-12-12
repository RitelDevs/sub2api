#!/usr/bin/env python3
"""Create or verify the visual module's corresponding-source ZIP."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent
frontend = root.parents[4]
output = root / 'prism-optics-source.zip'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true', help='Compare the archived files with their sources')
args = parser.parse_args()
paths = sorted(path for path in root.iterdir() if path.is_file() and path != output and path.name != '.DS_Store')
paths.extend(sorted(p for p in (root / 'grokbot').rglob('*') if p.is_file() and p.name != '.DS_Store'))
paths.extend([root.parent / 'optionalEffect.ts', frontend / 'src/utils/routeLoadRecovery.ts'])
for name in ['PrismSkyline.vue', 'skyline.css', 'CompanionWorld.vue', 'companionSurfaces.ts', 'companionTravel.ts']:
    paths.append(root.parent / 'workspace' / name)
files = {'frontend/' + path.relative_to(frontend).as_posix(): path for path in paths}
if args.check:
    with ZipFile(output) as archive:
        if sorted(archive.namelist()) != sorted(files):
            raise SystemExit(f'{output.name} has a different file list. Run package-source.py to update it.')
        for name, path in files.items():
            if archive.read(name) != path.read_bytes():
                raise SystemExit(f'Outdated source: {name}. Run package-source.py to update the archive.')
else:
    with ZipFile(output, 'w') as archive:
        for name, path in files.items():
            entry = ZipInfo(name, (2026, 12, 2, 0, 0, 0))
            entry.compress_type = ZIP_DEFLATED
            archive.writestr(entry, path.read_bytes())
print(f'{output.name}: {len(paths)} files, {output.stat().st_size} bytes')

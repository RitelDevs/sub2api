#!/usr/bin/env python3
"""Read-only, bidirectional review of a committed Ritel / Ranxi merge."""
import argparse
import json
from collections import Counter
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def commit(ref):
    return git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').decode().strip()


def tree(ref):
    # Include file mode and object type, even for symlinks and submodules.
    entries = git('ls-tree', '-rz', ref).split(b'\0')
    return {path.decode(errors='surrogateescape'): obj for entry in entries if entry
            for obj, path in [entry.split(b'\t', 1)]}


def classify(base, local, upstream, result):
    changed_local, changed_upstream = local != base, upstream != base
    if not (changed_local or changed_upstream):
        return None
    # A deletion of a file edited on one or both sides also loses that edit.
    if result == base or (result is None and local is not None and upstream is not None):
        if changed_local and changed_upstream:
            return 'lost-both'
        return 'lost-local' if changed_local else 'lost-upstream'
    if not (changed_local and changed_upstream) or local == upstream:
        return None
    if result == local:
        return 'both-kept-local'
    if result == upstream:
        return 'both-kept-upstream'
    return 'both-edited'


def workflow_status(path, kind, ours, theirs, final):
    if path in final:
        return 'active-workflow'
    # Unchanged inputs produce no diff, but retiring them still requires an exact archive.
    if path in ours and ours[path] == theirs.get(path):
        expected = ours[path]
    elif kind in ('lost-local', 'lost-upstream'):
        expected = (ours if kind == 'lost-local' else theirs)[path]
    else:
        # Preserve intentional deletions and unresolved two-sided conflicts.
        return kind
    archived = path.replace('.github/workflows/', '.github/workflow-archive/ritel-2027/', 1)
    return 'archived-verbatim' if final.get(archived) == expected else 'lost-workflow'


def reviewed_ports(path, upstream, candidate, ours, theirs, final):
    if not path:
        return {}
    review = json.loads(path.read_text(encoding='utf-8'))
    reviewed = commit(review['reviewed'])
    if upstream != review['upstream'] or git('merge-base', '--all', reviewed, candidate).splitlines() != [reviewed.encode()]:
        raise SystemExit('Port review does not match the pinned upstream or candidate history.')
    snapshot = tree(reviewed)
    for old, new in review['ports'].items():
        if (old not in theirs or old in ours or old in final or old in snapshot
                or new not in final or final[new] != snapshot.get(new) or final[new] == ours.get(new)):
            raise SystemExit(f'Stale port review: {old} -> {new}')
    return review['ports']


def audit(local, upstream, candidate, frontend=None, verbose=False, ports=None, workflow_archive=None):
    refs = [local, upstream] + ([frontend] if frontend else [])
    for ref in refs:
        if git('merge-base', '--all', ref, candidate).splitlines() != [ref.encode()]:
            raise SystemExit(f'{ref} is not an ancestor of {candidate}')
    bases = git('merge-base', '--all', local, upstream).decode().splitlines()
    if len(bases) != 1 or (frontend and git('merge-base', '--all', frontend, upstream).decode().splitlines() != bases):
        raise SystemExit('Expected a single common upstream baseline. Review the merge graph first.')
    base, ours, theirs, final = map(tree, (bases[0], local, upstream, candidate))
    if frontend:
        # The redesign also owned its frontend workflow before it was archived.
        def frontend_path(name):
            return name.startswith(('frontend/', '.github/workflows/frontend-'))

        ours = {k: v for k, v in ours.items() if not frontend_path(k)}
        ours.update({k: v for k, v in tree(frontend).items() if frontend_path(k)})
    moved = reviewed_ports(ports, upstream, candidate, ours, theirs, final)
    counts = Counter()
    print(f'base={bases[0]} local={local} upstream={upstream} frontend={frontend or local} candidate={candidate}')
    for path in sorted(base.keys() | ours.keys() | theirs.keys() | final.keys()):
        kind = classify(base.get(path), ours.get(path), theirs.get(path), final.get(path))
        if kind == 'lost-upstream' and path in moved:
            kind = 'reviewed-port'
        if path.startswith('.github/workflows/') and path.endswith(('.yml', '.yaml')):
            if workflow_archive and path not in final and path in theirs and theirs[path] != base.get(path):
                archived = path.replace('.github/workflows/', f'.github/workflow-archive/{workflow_archive}/', 1)
                kind = 'archived-verbatim' if final.get(archived) == theirs[path] else 'lost-workflow'
            else:
                kind = workflow_status(path, kind, ours, theirs, final)
        if kind:
            counts[kind] += 1
            if verbose or kind != 'both-edited':
                print(f'[{kind}] {path}')
    print(' '.join(f'{k}={v}' for k, v in sorted(counts.items())))
    print('Review both-* paths manually. Tree comparison cannot prove that individual hunks survived.')
    return int(any(kind.startswith('lost-') or kind == 'active-workflow' for kind in counts))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('local', type=commit, help='Ritel revision before upstream integration')
    parser.add_argument('upstream', type=commit, help='pinned Ranxi tag or commit')
    parser.add_argument('candidate', type=commit, help='committed result (working tree is ignored)')
    parser.add_argument('--frontend', type=commit, help='separate Ritel frontend branch before integration')
    parser.add_argument('--ports', type=Path, help='explicit version-bound review of relocated upstream additions')
    parser.add_argument('--verbose', action='store_true', help='also list manually combined files')
    raise SystemExit(audit(**vars(parser.parse_args())))

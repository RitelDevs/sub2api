"""Exercise the review command on independent Git histories, never the working tree."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class MergeReviewTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.command = self.root / 'tools/audit_upstream_merge.py'
        self.command.parent.mkdir()
        shutil.copyfile(Path(__file__).with_name(self.command.name), self.command)
        self.git('init', '-q')

    def git(self, *args):
        return subprocess.check_output(['git', '-c', 'user.name=Review', '-c', 'user.email=review@example.invalid',
                                        *args], cwd=self.root, text=True).strip()

    def snapshot(self, files, *parents):
        self.git('read-tree', '--empty')
        for name, value in files.items():
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(value)
            self.git('add', '--', name)
        return self.git('commit-tree', self.git('write-tree'), '-m', 'fixture',
                        *(arg for parent in parents for arg in ('-p', parent)))

    def test_archive_includes_unchanged_and_one_sided_workflows(self):
        common = '.github/workflows/common.yaml'
        new = '.github/workflows/added.yml'
        base = self.snapshot({common: 'original'})
        local = self.snapshot({common: 'original', 'local': 'local'}, base)
        upstream = self.snapshot({common: 'original', new: 'added'}, base)
        archive = '.github/workflow-archive/ritel-2027/'
        files = {'local': 'local', archive + 'added.yml': 'added'}
        for content, expected in [('stale', 1), (None, 1), ('original', 0)]:
            with self.subTest(content=content):
                tree = dict(files)
                if content is not None:
                    tree[archive + 'common.yaml'] = content
                candidate = self.snapshot(tree, local, upstream)
                result = subprocess.run([sys.executable, self.command, local, upstream, candidate],
                                        cwd=self.root, capture_output=True, text=True)
                self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
                self.assertIn(common if expected else 'archived-verbatim=2', result.stdout)

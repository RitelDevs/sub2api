"""Run the public command against small, disposable Git histories, entirely offline."""
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[1]
RANXI = 'https://github.com/ranxi2001/sub2api.git'


class UpdateTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name).resolve()/'repo'
        self.repo.mkdir()
        self.git('init', '-q', '-b', 'production')
        self.git('config', 'user.email', 'fixture@example.invalid')
        self.git('config', 'user.name', 'Fixture')
        self.git('remote', 'add', 'upstream', RANXI)
        self.save('frontend/page', 'original')
        self.save('backend/model', 'original')
        self.commit('base')
        base = self.git('rev-parse', 'HEAD')
        mirror = self.git('rev-parse', 'HEAD:frontend')
        self.save('frontend/page', 'new mirror')
        self.save('backend/model', 'new model')
        self.commit('release')
        self.pin()
        self.git('switch', '-qc', 'ritel-main', base)
        self.save('ritel-console/page', 'ours')
        self.save('tools/ranxi.lock.json', json.dumps(dict(repository=RANXI, branch='production', tag='v1.0.0',
                                                         commit=base, frontend_tree=mirror)))
        for name in ('ritel', 'tools/ritel_upstream.py', 'tools/ritel_upstream_report.py', 'tools/audit_upstream_merge.py'):
            shutil.copy2(ROOT/name, self.repo/name)
        self.commit('independent console')
        self.candidate = self.repo.parent/'repo-ranxi-v1.0.1'

    def save(self, name, content):
        path = self.repo/name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(content)

    def git(self, *args, cwd=None):
        return subprocess.check_output(['git', *args], cwd=cwd or self.repo, text=True).strip()

    def pin(self):
        self.git('tag', '-a', 'v1.0.1', '-m', 'annotated')
        self.git('update-ref', 'refs/ritel/ranxi/production', 'HEAD')
        self.git('update-ref', 'refs/ritel/ranxi/tags/v1.0.1', 'v1.0.1')

    def commit(self, name):
        self.git('add', '.')
        self.git('commit', '-qm', name)

    def cli(self, *args, ok=True, cwd=None):
        result = subprocess.run(['./ritel', 'upstream', *args], cwd=cwd or self.repo, text=True,
                                env=dict(os.environ, GIT_ALLOW_PROTOCOL=''), capture_output=True)
        self.assertEqual(result.returncode == 0, ok, result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_sync_keeps_source_and_stops_before_commit(self):
        before = self.git('rev-parse', 'HEAD')
        self.cli('check', '--offline')
        self.cli('sync', 'v1.0.1', '--offline')
        self.assertEqual(self.git('status', '--porcelain'), '')
        self.assertEqual(self.git('rev-parse', 'HEAD', cwd=self.candidate), before)
        self.assertEqual(self.git('rev-parse', 'MERGE_HEAD', cwd=self.candidate), self.git('rev-parse', 'production'))
        self.assertEqual((self.candidate/'frontend/page').read_text(), 'new mirror')
        self.assertEqual((self.candidate/'ritel-console/page').read_text(), 'ours')
        self.git('commit', '-qm', 'reviewed', cwd=self.candidate)
        self.cli('audit', before, cwd=self.candidate)
        self.cli('check', '--offline', cwd=self.candidate)
        self.cli('sync', 'v1.0.1', '--offline', cwd=self.candidate)
        (self.candidate/'ritel-console/page').write_text('lost')
        self.git('commit', '-qam', 'unintended console replacement', cwd=self.candidate)
        self.cli('audit', before, cwd=self.candidate, ok=False)

    def test_mirror_and_workflows_are_guarded(self):
        self.save('frontend/page', 'local edit')
        self.cli('check', '--offline', ok=False)
        self.commit('accidental change')
        self.cli('check', '--offline', ok=False)
        self.save('frontend/page', 'original')
        self.commit('restore')
        self.save('.github/workflows/new.yml', 'active')
        self.cli('check', '--offline', ok=False)

    def test_refuse_wrong_source_dirty_checkout_or_unreleased_commit(self):
        self.save('in-progress', 'wsl')
        self.cli('sync', '--offline', 'v1.0.1', ok=False)
        self.commit('local')
        self.git('remote', 'set-url', 'upstream', 'https://github.com/Wei-Shaw/sub2api.git')
        self.cli('sync', '--offline', 'v1.0.1', ok=False)
        self.git('remote', 'set-url', 'upstream', RANXI)
        self.git('update-ref', 'refs/ritel/ranxi/production', 'HEAD')
        self.cli('sync', '--offline', 'v1.0.1', ok=False)
        self.assertFalse(self.candidate.exists())
        self.assertEqual((self.repo/'in-progress').read_text(), 'wsl')

    def test_conflict_is_reviewable_in_new_worktree_only(self):
        self.save('backend/model', 'local model')
        self.commit('local backend')
        self.cli('sync', '--offline', 'v1.0.1', ok=False)
        self.assertIn('UU backend/model', self.git('status', '--porcelain', cwd=self.candidate))
        self.assertEqual((self.repo/'backend/model').read_text(), 'local model')
        self.assertEqual(self.git('status', '--porcelain'), '')
        self.git('merge', '--abort', cwd=self.candidate)
        self.assertEqual(self.git('status', '--porcelain', cwd=self.candidate), '')

    def test_upstream_workflow_cannot_be_committed_as_active_by_sync(self):
        self.git('switch', '-q', 'production')
        self.save('.github/workflows/new.yml', 'upstream only')
        self.commit('new workflow')
        self.git('update-ref', 'refs/ritel/ranxi/production', 'HEAD')
        self.git('update-ref', 'refs/ritel/ranxi/tags/v1.0.2', 'HEAD')
        self.git('switch', '-q', 'ritel-main')
        work = self.repo.parent/'repo-ranxi-v1.0.2'
        self.cli('sync', '--offline', 'v1.0.2')
        self.assertFalse((work/'.github/workflows/new.yml').exists())
        self.assertEqual((work/'.github/workflow-archive/ranxi-v1.0.2/new.yml').read_text(), 'upstream only')
        self.git('commit', '-qm', 'reviewed', cwd=work)
        self.cli('audit', 'HEAD^1', cwd=work)

    def test_changed_workflow_is_archived_even_with_a_backend_conflict(self):
        self.git('switch', '-q', 'production')
        self.save('.github/workflows/ci.yml', 'old')
        self.commit('old workflow')
        base = self.git('rev-parse', 'HEAD')
        self.save('.github/workflows/ci.yml', 'new')
        self.save('backend/model', 'competing backend patch')
        self.commit('new workflow and backend')
        self.git('update-ref', 'refs/ritel/ranxi/production', 'HEAD')
        self.git('update-ref', 'refs/ritel/ranxi/tags/v1.0.3', 'HEAD')
        self.git('switch', '-qc', 'with-archives', base)
        self.git('restore', '--source=ritel-main', '--staged', '--worktree', '--', 'ritel', 'tools', 'ritel-console')
        self.git('rm', '-q', '.github/workflows/ci.yml')
        self.save('tools/ranxi.lock.json', json.dumps(dict(repository=RANXI, branch='production', tag='v1.0.2',
                                                         commit=base, frontend_tree=self.git('rev-parse', 'HEAD:frontend'))))
        self.save('backend/model', 'ours')
        self.commit('retire CI and fix model')
        work = self.repo.parent/'repo-ranxi-v1.0.3'
        self.cli('sync', '--offline', 'v1.0.3', ok=False)
        self.assertIn('UU backend/model', self.git('status', '--porcelain', cwd=work))
        self.assertFalse((work/'.github/workflows/ci.yml').exists())
        self.assertEqual((work/'.github/workflow-archive/ranxi-v1.0.3/ci.yml').read_text(), 'new')
        self.assertEqual(json.loads((work/'tools/ranxi.lock.json').read_text())['tag'], 'v1.0.3')

    def test_release_listing_peels_annotated_tags_and_ignores_prereleases(self):
        from tools.ritel_upstream import releases, version
        head, tags = releases('head refs/heads/production\nold refs/tags/v1.0.9\nobject refs/tags/v1.0.10\n'
                              'release refs/tags/v1.0.10^{}\nbeta refs/tags/v1.1.0-rc.1')
        self.assertEqual(head, 'head')
        self.assertEqual(tags, {'v1.0.9': 'old', 'v1.0.10': 'release'})
        self.assertEqual(max(tags, key=version), 'v1.0.10')

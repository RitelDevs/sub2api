"""Read-only report tests. No repository setup, working-tree edits or network."""
import contextlib
import io
import json
import subprocess
import unittest
from unittest.mock import patch

if __package__:
    from . import ritel_upstream_report as upstream
else:
    import ritel_upstream_report as upstream


def index(row):
    return {(c['kind'], c['name']): c for c in row['evidence']}


class UpstreamReportTest(unittest.TestCase):
    def test_route_changes_keep_both_locations_and_distinguish_removal(self):
        base = '''v1 := r.Group("/api/v1")
admin := v1.Group("/admin")
admin.GET("/items", oldHandler)
admin.POST("/old", h.Create)'''
        target = base.replace('oldHandler', 'stepUpAuth, newHandler').replace('/old', '/new')
        target = '// moved\n' + target
        row = upstream.finding('backend/internal/server/router.go', 'M', base, target)
        clues = index(row)
        self.assertEqual(row['priority'], 'P0')
        self.assertIn('权限', row['categories'])
        self.assertNotIn(('API 路由', 'Group /api/v1'), clues)
        changed = clues['API 路由', 'GET /api/v1/admin/items']
        self.assertEqual((changed['change'], changed['base_line'], changed['target_line']), ('M', 3, 4))
        self.assertEqual(clues['API 路由', 'POST /api/v1/admin/old']['change'], 'D')
        self.assertEqual(clues['API 路由', 'POST /api/v1/admin/new']['change'], 'A')

    def test_schema_direction_and_inline_fields(self):
        source = '''type UpdateRequest struct {
  FeatureEnabled *bool `json:"feature_enabled,omitempty"`
}
var in struct {
  Amount int `json:"amount"`
}
c.JSON(200, gin.H{"updated": true})
internal := map[string]any{"internal_only": "private"}'''
        row = upstream.finding('backend/internal/handler/example.go', 'A', '', source)
        self.assertIn('开关', row['categories'])
        self.assertIn(('请求字段', 'UpdateRequest.feature_enabled'), index(row))
        self.assertIn(('请求字段', 'in.amount'), index(row))
        self.assertIn(('响应字段', 'updated'), index(row))
        self.assertNotIn('internal_only', str(row))
        base = 'export interface Result {id:number;active?:boolean}'
        target = 'export interface Result {\n id: number\n active: boolean\n}'
        clues = index(upstream.finding('frontend/src/types/index.ts', 'M', base, target))
        self.assertNotIn(('响应字段', 'Result.id'), clues)
        self.assertEqual(clues['响应字段', 'Result.active']['change'], 'M')

    def test_no_source_values_or_untrusted_markdown_in_either_format(self):
        source = '''const message = "private-message"
api.put<{updated: boolean}>(`/supplier/${privateID}?token=private-query`, {name: "private-name"})
api.get('https://private-host.invalid/')
const password = 'private-password' // private-comment'''
        files = [('frontend/src/views/`\nBad.vue', 'A', '', source),
                 ('backend/migrations/001.sql', 'A', '', "INSERT INTO t VALUES ('private-data');")]
        with patch.object(upstream, 'resolve', side_effect=['a'*40, 'b'*40]), patch.object(upstream, 'changes', return_value=files):
            result = upstream.report('base', 'target')
        for output in (json.dumps(result), '\n'.join(upstream.markdown(result))):
            self.assertNotIn('private', output)
            self.assertNotIn('`\nBad', output)
            self.assertIn('PUT /supplier/:param', output)
        view = next(f for f in result['findings'] if '页面' in f['categories'])
        self.assertIn(('请求字段', 'name'), index(view))
        self.assertIn(('响应字段', 'updated'), index(view))

    def test_deleted_paths_and_low_signal_files(self):
        files = [b'backend/migrations/001.sql', b'frontend/src/views/Old Page.vue', b'asset.bin']
        raw = b''.join(b':100644 000000 ' + b'a'*40 + b' ' + b'0'*40 + b' D\0' + p + b'\0' for p in files)
        with patch.object(upstream, 'git', side_effect=[raw, b'a'*40 + b' blob 0\n\n']):
            rows = [upstream.finding(*entry) for entry in upstream.changes('base', 'target')]
        self.assertEqual([f['path'] for f in rows], [p.decode() for p in files])
        self.assertTrue(all(f['status'] == 'D' and '删除' in f['categories'] for f in rows))
        self.assertIn('迁移', rows[0]['categories'])
        self.assertIn('页面', rows[1]['categories'])
        component = upstream.finding('frontend/src/components/Status.vue', 'A', '', '<p role="alert"/>')
        self.assertEqual(component['priority'], 'P2')
        self.assertEqual(upstream.finding('docs/test.md', 'M', '', '')['priority'], '可忽略')

    def test_git_failure_emits_no_partial_report_or_git_diagnostics(self):
        error = subprocess.CalledProcessError(128, ['git', 'private-ref'], stderr=b'private-error')
        out, err = io.StringIO(), io.StringIO()
        with patch.object(upstream, 'git', side_effect=error), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            with self.assertRaises(SystemExit) as failure:
                upstream.main(['HEAD', 'bad-ref', '--json'])
        self.assertNotEqual(failure.exception.code, 0)
        self.assertEqual(out.getvalue(), '')
        self.assertNotIn('private', err.getvalue())


if __name__ == '__main__':
    unittest.main()

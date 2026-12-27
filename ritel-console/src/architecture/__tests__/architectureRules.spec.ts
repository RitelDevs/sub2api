// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { configPath, inspectArchitecture, compareBudgets } from '../../../dev/checks/architectureRules.mjs'

const budgets = { route: 4, editor: 3, shared: 5, composable: 2 }
const entry = { maxLines: 7, target: '提取支付渠道面板' }
const editor = 'src/features/settings/payment/ProviderDialog.vue'

function check(files: Record<string, string>, entries: Record<string, unknown> = {}) {
  return inspectArchitecture({ version: 1, budgets, entries }, Object.keys(files), (path: string) => files[path])
}

function vue(lines: number) {
  return '<template><main /></template>' + '\n'.repeat(lines)
}

describe('production file budgets', () => {
  it.each([
    ['src/App.vue', 'shared'],
    ['src/views/admin/Header.vue', 'shared'],
    ['src/other/a/b/c/DialogPreview.vue', 'shared'],
    ['src/views/RootView.vue', 'route'],
    ['src/views/admin/ops/nested/OpsView.vue', 'route'],
    ['src/features/auth/OAuthView.vue', 'route'],
    ['src/components/common/NoticeModal.vue', 'editor'],
    [editor, 'editor'],
    ['src/views/admin/settings/EmailEditor.vue', 'editor'],
    ['src/forms/AccountForm.vue', 'editor'],
    ['src/features/useSession.ts', 'composable'],
    ['src/features/admin/settings/payment/useDraft.ts', 'composable'],
    ['src/composables/useTable.ts', 'composable'],
  ] as const)('applies the correct limit to %s', (path, kind) => {
    const budget = budgets[kind]
    const source = kind === 'composable' ? 'export {}' + '\n'.repeat(budget) : vue(budget)
    const { reports, issues } = check({ [path]: source })
    expect(reports).toEqual([expect.objectContaining({ path, kind, budget, lines: budget })])
    expect(issues).toEqual([])
    expect(check({ [path]: source + '\n' }).issues).toEqual([
      expect.objectContaining({ path, rule: 'budget', line: budget + 1 }),
    ])
  })

  it.each([
    ['', 0], ['a\nb\n', 2], ['a\r\nb\r\n', 2], ['a\n\n', 2], ['a\nb', 1],
  ] as const)('matches wc -l for %j', (source, lines) => {
    expect(check({ 'src/App.vue': source }).reports[0].lines).toBe(lines)
  })

  it('skips tests, fixtures, declarations and unrelated scripts before reading them', () => {
    const paths = [
      'src/__tests__/Fixture.vue', 'src/features/a/__tests__/nested/useDraft.ts',
      'src/features/b/useDraft.spec.ts', 'src/composables/useDraft.test.ts',
      'src/features/a/Panel.spec.vue', 'src/features/a/__mocks__/Draft.vue',
      'src/__fixtures__/PageView.vue', 'src/features/a/useDraft.d.ts',
      'src/utils/useTable.ts', 'src/views/admin/useSettings.ts', 'dev/mock/Page.vue',
    ]
    const result = inspectArchitecture({ version: 1, budgets, entries: {} }, paths, () => {
      throw new Error('unexpected file read')
    })
    expect(result).toEqual({ reports: [], issues: [] })
  })
})

describe('page-debt.json', () => {
  it('allows a registered file to shrink or stay at its cap, but never to exceed it', () => {
    const entries = { [editor]: entry }
    expect(check({ [editor]: vue(6) }, entries).issues).toEqual([])
    expect(check({ [editor]: vue(7) }, entries).issues).toEqual([])
    expect(check({ [editor]: vue(8) }, entries).issues).toEqual([
      expect.objectContaining({ path: editor, rule: 'max-lines', line: 8, message: expect.stringContaining('7') }),
    ])
  })

  it('retires entries as soon as a file meets its regular budget', () => {
    expect(check({ [editor]: vue(3) }, { [editor]: entry }).issues).toEqual([
      expect.objectContaining({ path: configPath, rule: 'debt-unused', message: expect.stringContaining(editor) }),
    ])
  })

  it('enforces the registered cap for feature composables too', () => {
    const path = 'src/features/settings/payment/useProviders.ts'
    const entries = { [path]: { ...entry, maxLines: 3 } }
    expect(check({ [path]: 'export {}\n\n\n' }, entries).issues).toEqual([])
    expect(check({ [path]: 'export {}\n\n\n\n' }, entries).issues).toEqual([
      expect.objectContaining({ path, rule: 'max-lines', line: 4 }),
    ])
  })

  it('rejects missing and out-of-scope entries without transferring a cap to a namesake', () => {
    const moved = 'src/features/billing/ProviderDialog.vue'
    const helper = 'src/features/settings/pricing.ts'
    const test = 'src/composables/useTable.spec.ts'
    const { issues } = check({ [moved]: vue(4), [helper]: 'export {}', [test]: '' },
      { [editor]: entry, [helper]: entry, [test]: entry })
    expect(issues).toHaveLength(4)
    expect(issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: moved, rule: 'budget' }),
      expect.objectContaining({ rule: 'debt-missing', message: expect.stringContaining(editor) }),
      expect.objectContaining({ rule: 'debt-unused', message: expect.stringContaining(helper) }),
      expect.objectContaining({ rule: 'debt-unused', message: expect.stringContaining(test) }),
    ]))
  })

  it.each([
    null, {}, { target: 'draft' }, { maxLines: 7 }, { ...entry, target: ' \t' }, { ...entry, target: 1 },
    { ...entry, maxLines: '7' }, { ...entry, maxLines: 0 }, { ...entry, maxLines: 4.5 },
  ])('rejects incomplete or malformed metadata %j', invalid => {
    expect(check({ [editor]: vue(4) }, { [editor]: invalid }).issues).toEqual([
      expect.objectContaining({ rule: 'debt-entry', message: expect.stringContaining(editor) }),
    ])
  })

  it.each([
    null, { version: 2, budgets, entries: {} }, { version: 1, budgets, entries: [] },
    { version: 1, budgets }, { version: 1, entries: {} },
    { version: 1, budgets: { ...budgets, composable: undefined }, entries: {} },
    { version: 1, budgets: { ...budgets, shared: '900' }, entries: {} },
  ])('reports invalid configuration %j', invalid => {
    const { issues } = inspectArchitecture(invalid, [], () => '')
    expect(issues).toContainEqual(expect.objectContaining({ path: configPath, rule: 'config' }))
  })
})

describe('route dependencies', () => {
  it('checks both SFC scripts, preserving original line numbers even for registered editors', () => {
    const source = `<template><main /></template>
<script lang="ts">
import Page from
  '@/views/admin/BillingView.vue'
</script>
<script setup lang="ts">
const lazy = () => import('../../other/HistoryView.vue?component')
</script>`
    expect(check({ [editor]: source }, { [editor]: entry }).issues).toEqual([
      expect.objectContaining({ path: editor, rule: 'view-import', line: 4 }),
      expect.objectContaining({ path: editor, rule: 'view-import', line: 7 }),
    ])
  })

  it.each([
    ['src/features/settings/index.ts', "export { default as Page } from '@/views/PageView.vue'"],
    ['src/features/settings/model.ts', "import type Page from '../../views/admin/PageView.vue'"],
    ['src/features/settings/types.ts', "type Page = typeof import('@/features/auth/AuthView.vue')"],
    ['src/features/settings/useDraft.ts', 'const open = () => import(`/src/views/PageView.vue`)'],
    ['src/features/settings/adapter.js', "const Page = require('@/shared/../views/PageView.vue')"],
    ['src/features/settings/routes.ts', "import Page = require('@/views/PageView.vue')"],
    ['src/features/settings/Panel.vue', '<script src="@/views/PageView.vue?vue&type=script"></script>'],
    ['src/composables/useDraft.ts', "import '@/views/SettingsView.vue'"],
  ])('rejects direct page dependencies in %s', (path, source) => {
    expect(check({ [path]: source }).issues).toEqual([
      expect.objectContaining({ path, rule: 'view-import', line: 1 }),
    ])
  })

  it('allows normal panels, helpers and the route-to-feature direction, ignoring text and comments', () => {
    const files = {
      'src/features/settings/Panel.vue': `<template>import('@/views/FakeView.vue')</template>
<script setup lang="ts">
// import Fake from '@/views/FakeView.vue'
const example = "import('@/views/FakeView.vue')"
import Editor from '@/views/admin/settings/EmailEditor.vue'
import { parse } from '@/views/admin/helpers'
import ChartView from '@/components/common/ChartView.vue'
import Chart from 'charts/ChartView.vue'
</script>`,
      'src/views/admin/PageView.vue': `<script setup>import Panel from '@/features/settings/Panel.vue'</script>`,
      'src/features/settings/__tests__/Panel.spec.ts': "import Page from '@/views/PageView.vue'",
    }
    expect(check(files, { 'src/features/settings/Panel.vue': { ...entry, maxLines: 8 } }).issues).toEqual([])
  })

  it('surfaces parse errors instead of silently skipping broken modules', () => {
    const { issues } = check({ 'src/features/bad/Panel.vue': '<template><div></template>', 'src/features/bad/model.ts': 'const =' })
    expect(issues).toContainEqual(expect.objectContaining({ path: 'src/features/bad/Panel.vue', rule: 'parse' }))
    expect(issues).toContainEqual(expect.objectContaining({ path: 'src/features/bad/model.ts', rule: 'parse' }))
  })
})


describe('upstream merge guard', () => {
  it('rejects restored legacy entries even when they fit the size budget', () => {
    const files = { 'src/components/layout/AppSidebar.vue': vue(1), 'src/design/console/prism/preferences.ts': 'export {}' }
    expect(check(files).issues.map(issue => issue.path)).toEqual(Object.keys(files))
  })

  it('allows reductions but rejects both a new exception and a raised ceiling', () => {
    const baseline = { budgets, entries: { [editor]: entry } }
    expect(compareBudgets({ budgets, entries: {} }, baseline)).toEqual([])
    expect(compareBudgets({ budgets: { ...budgets, route: 5 }, entries: {
      [editor]: { ...entry, maxLines: 8 }, 'src/views/BadView.vue': entry,
    } }, baseline)).toHaveLength(3)
  })
})

import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import StatusBadge from '../StatusBadge.vue'

it.each([
  ['active', 'success'], ['success', 'success'], ['disabled', 'warning'], ['inactive', 'warning'],
  ['warning', 'warning'], ['danger', 'danger'], ['error', 'danger'], ['unknown', 'gray'],
])('renders %s as a non-interactive status', (status, tone) => {
  const badge = mount(StatusBadge, { props: { status, label: '说明' } })
  expect(badge.element.tagName).toBe('SPAN')
  expect(badge.text()).toBe('说明')
  expect(badge.classes()).toContain(`badge-${tone}`)
  expect(badge.classes()).not.toContain('chip')
})

it('updates the label and color together after syncing a manual price', async () => {
  const badge = mount(StatusBadge, { props: { status: 'manual', label: '手动', tone: 'orange' } })
  expect(badge.classes()).toContain('badge-orange')
  await badge.setProps({ status: 'synced', label: '同步', tone: 'info' })
  expect(badge.classes()).toContain('badge-info')
  expect(badge.attributes('data-status')).toBe('synced')
  expect(badge.text()).toBe('同步')
})

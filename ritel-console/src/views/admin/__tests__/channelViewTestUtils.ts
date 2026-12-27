import { createPinia } from 'pinia'
import { defineComponent, type Component } from 'vue'
import { routeLocationKey } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import { expect } from 'vitest'
import ChannelsView from '../ChannelsView.vue'

const DataTable = defineComponent({
  name: 'ChannelTableStub',
  inheritAttrs: false,
  props: { data: Array, selectedKeys: Array, selectable: Boolean },
  emits: ['update:selectedKeys', 'sort'],
  template: `<div><div v-for="row in data" :key="row.id" :data-row="row.id">
    <input v-if="selectable" type="checkbox" :data-row-select="row.id" :checked="selectedKeys.includes(row.id)"
      @change="$emit('update:selectedKeys', $event.target.checked ? [...selectedKeys, row.id] : selectedKeys.filter(key => key !== row.id))" />
    <slot name="cell-status" :row="row" />
    <slot name="cell-actions" :row="row" />
  </div><slot v-if="!data.length" name="empty" /></div>`,
})

export function mountChannelView(stubs: Record<string, Component | boolean> = {}, query = {}, attachTo?: HTMLElement) {
  return mount(ChannelsView, {
    attachTo,
    global: {
      plugins: [createPinia()],
      provide: { [routeLocationKey as symbol]: { query } },
      stubs: {
        AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
        TablePageLayout: { template: '<section><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>' },
        BaseDialog: { props: ['show'], template: '<section v-if="show"><slot /><slot name="footer" /></section>' },
        DataTable, ConfirmDialog: true, EmptyState: true, Select: true, Icon: true, PlatformIcon: true,
        PricingEntryCard: true,
        ...stubs,
      },
    },
  })
}

export type View = ReturnType<typeof mountChannelView>

export async function clickButton(wrapper: View, text: string) {
  const button = wrapper.findAll('button').find(button => button.text() === text)
  expect(button).toBeDefined()
  await button!.trigger('click')
  await flushPromises()
}

export function platformCheckbox(wrapper: View, platform: string) {
  const label = wrapper.findAll('label').find(label => label.text() === `admin.groups.platforms.${platform}`)
  expect(label).toBeDefined()
  return label!.get<HTMLInputElement>('input[type="checkbox"]')
}

export async function enablePlatform(wrapper: View, platform: string) {
  await platformCheckbox(wrapper, platform).setValue(true)
  await wrapper.get(`[data-testid="channel-tab-${platform}"]`).trigger('click')
}

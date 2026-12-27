import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'

const isV1 = vi.fn(() => false)
const isV3 = vi.fn(() => false)

vi.mock('@/utils/featureFlags', () => ({
  isChannelMonitorV1Mode: () => isV1(),
  isChannelMonitorV3Mode: () => isV3(),
}))

vi.mock('../ChannelStatusV1View.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusV1View', setup: () => () => h('div', { 'data-testid': 'v1' }) }),
}))
vi.mock('../ChannelStatusV2View.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusV2View', setup: () => () => h('div', { 'data-testid': 'v2' }) }),
}))
vi.mock('../ChannelStatusV3View.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusV3View', setup: () => () => h('div', { 'data-testid': 'v3' }) }),
}))

import ChannelStatusView from '../ChannelStatusView.vue'

const rendered = (wrapper: ReturnType<typeof mount>) =>
  ['v1', 'v2', 'v3'].filter((mode) => wrapper.find(`[data-testid="${mode}"]`).exists())

describe('ChannelStatusView mode switch', () => {
  it.each([
    { v1: false, v3: false, view: 'v2' },
    { v1: true, v3: false, view: 'v1' },
    { v1: false, v3: true, view: 'v3' },
  ])('renders only the $view monitor (v1 mode=$v1, v3 mode=$v3)', ({ v1, v3, view }) => {
    isV1.mockReturnValue(v1)
    isV3.mockReturnValue(v3)
    expect(rendered(mount(ChannelStatusView))).toEqual([view])
  })
})

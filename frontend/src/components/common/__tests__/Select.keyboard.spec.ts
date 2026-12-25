import { DOMWrapper, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import Select from '../Select.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof mount>
afterEach(() => { wrapper?.unmount(); document.body.innerHTML = '' })

async function press(key: string) {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await nextTick()
}

async function open(searchable: boolean | 'auto' = 'auto') {
  wrapper = mount(Select, {
    attachTo: document.body,
    props: { modelValue: 'alpha', searchable, options: [
      { value: 'alpha', label: 'Alpha' },
      { value: 'disabled', label: 'Disabled', disabled: true },
      { value: 'beta', label: 'Beta' },
    ] },
  })
  wrapper.get<HTMLButtonElement>('button').element.focus()
  await press('ArrowDown')
  await nextTick()
}

describe('Select keyboard focus', () => {
  it.each([false, true])('announces the highlighted enabled option (searchable: %s)', async searchable => {
    await open(searchable)
    const focused = document.activeElement!
    const active = () => document.getElementById(focused.getAttribute('aria-activedescendant') ?? '')
    expect(active()?.textContent).toContain('Alpha')
    await press('ArrowDown')
    expect(active()?.textContent).toContain('Beta')
    expect(active()?.classList.contains('select-option-focused')).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.setProps({ options: [] })
    await nextTick()
    expect(focused.hasAttribute('aria-activedescendant')).toBe(false)
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it.each([false, 'auto'] as const)('selects an enabled option without a search input (%s)', async (searchable) => {
    await open(searchable)
    expect(document.activeElement).toBe(document.querySelector('[role="listbox"]'))
    await press('ArrowDown')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(wrapper.get('button').element)
  })

  it('allows Escape to close a non-searchable dropdown and restore trigger focus', async () => {
    await open(false)
    await press('Escape')
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(document.activeElement).toBe(wrapper.get('button').element)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps focus in the search input when search is enabled', async () => {
    await open(true)
    expect(document.activeElement).toBe(document.querySelector('.select-search-input'))
    await press('ArrowDown')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
  })

  it('keeps the keyboard choice by value when another page arrives during search', async () => {
    await open(true)
    const input = document.querySelector<HTMLInputElement>('.select-search-input')!
    input.value = 'a'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    await press('ArrowDown')
    await wrapper.setProps({ options: [
      { value: 'alpha', label: 'Alpha' },
      { value: 'delta', label: 'Delta' },
      { value: 'beta', label: 'Beta (renamed)' },
    ] })
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
  })

  it('keeps the keyboard target when a different option appears under a stationary cursor', async () => {
    await open(false)
    const menu = document.querySelector<HTMLElement>('.select-options')!
    await press('ArrowDown')
    menu.children[0].dispatchEvent(new MouseEvent('mouseenter'))
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
  })

  it('keeps a hovered option and manual scroll position while more results arrive', async () => {
    await open(true)
    const menu = document.querySelector<HTMLElement>('.select-options')!
    menu.children[2].dispatchEvent(new MouseEvent('mousemove'))
    menu.scrollTop = 100
    await wrapper.setProps({ options: [...wrapper.props('options'), { value: 'new', label: 'New' }] })
    await nextTick()
    expect(menu.scrollTop).toBe(100)
    expect(menu.querySelector('.select-option-focused')?.textContent).toBe('Beta')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('Select IME keyboard input', () => {
  it.each(['Enter', 'Escape', 'ArrowDown', 'ArrowUp'])('leaves composing %s to the input method', async (key) => {
    wrapper = mount(Select, {
      attachTo: document.body,
      props: { modelValue: null, searchable: true, options: [
        { value: 'first', label: 'First' }, { value: 'second', label: 'Second' }
      ] }
    })
    await wrapper.get('button').trigger('click')
    await nextTick()
    const input = document.querySelector<HTMLInputElement>('.select-search-input')!
    expect(document.activeElement).toBe(input)
    const composing = new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(composing)
    await nextTick()
    expect(composing.defaultPrevented).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('true')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toEqual([['first']])
  })
})

async function openWithOptions(props: Record<string, unknown> = {}) {
  wrapper = mount(Select, {
    attachTo: document.body,
    props: {
      modelValue: 'gamma', searchable: true,
      options: [
        { value: 'alpha', label: 'Alpha' },
        { value: 'beta', label: 'Beta' },
        { value: 'gamma', label: 'Gamma' },
      ],
      ...props,
    },
  })
  await wrapper.get('button').trigger('click')
  await nextTick()
}

async function search(query: string) {
  const input = document.querySelector<HTMLInputElement>('.select-search-input')!
  await new DOMWrapper(input).setValue(query)
}

async function enter() {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await nextTick()
}

describe('Select highlight after result changes', () => {
  it('selects a filtered result when the previous highlight index is no longer valid', async () => {
    await openWithOptions()
    await search('alpha')
    await enter()
    expect(wrapper.emitted('update:modelValue')).toEqual([['alpha']])
  })

  it('restores keyboard selection after a search with no matches', async () => {
    await openWithOptions()
    await search('no matches')
    await enter()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await search('beta')
    await enter()
    expect(wrapper.emitted('update:modelValue')).toEqual([['beta']])
  })

  it('highlights the first enabled result when remote options arrive', async () => {
    await openWithOptions({ modelValue: null, remote: true, options: [] })
    await wrapper.setProps({ options: [
      { value: 'group', label: 'Group', kind: 'group', disabled: true },
      { value: 'result', label: 'Result' },
    ] })
    await enter()
    expect(wrapper.emitted('update:modelValue')).toEqual([['result']])
  })

  it('does not retain an old index that now points to a disabled option', async () => {
    await openWithOptions({ remote: true })
    await wrapper.setProps({ options: [
      { value: 'result', label: 'Result' },
      { value: 'other', label: 'Other' },
      { value: 'disabled', label: 'Disabled', disabled: true },
    ] })
    await enter()
    expect(wrapper.emitted('update:modelValue')).toEqual([['result']])
  })

  it('preserves the selected highlight when reopening after clearing a search', async () => {
    await openWithOptions()
    await search('alpha')
    await wrapper.get('button').trigger('click')
    await wrapper.get('button').trigger('click')
    await nextTick()
    await enter()
    expect(wrapper.emitted('update:modelValue')).toEqual([['gamma']])
  })
})

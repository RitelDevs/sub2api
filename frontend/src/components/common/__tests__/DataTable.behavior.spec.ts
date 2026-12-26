import { flushPromises, mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DataTable from '../DataTable.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('innerWidth', 1440)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('DataTable column layout', () => {
  it('allocates the remaining width by weight, respecting the table minimum and both selection modes', async () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const wrapper = mount(DataTable, { props: {
      columns: [
        { key: 'name', label: 'Name', minWidth: 200, weight: 2, primary: true },
        { key: 'region', label: 'Region', minWidth: 100 },
        { key: 'status', label: 'Status', width: 90 },
        { key: 'actions', label: 'Actions' },
        { key: 'notes', label: 'Notes', primary: false }
      ],
      data: [{ name: 'One' }], selectable: true, actionsCount: 5
    } })
    try {
      const container = wrapper.get<HTMLElement>('.table-wrapper').element
      const table = wrapper.get<HTMLTableElement>('table').element
      const widths = () => wrapper.findAll<HTMLTableColElement>('colgroup col').map(col => col.element.style.width)
      let width = 1022.9
      vi.spyOn(container, 'clientWidth', 'get').mockReturnValue(1050)
      vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width, 500))
      window.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(table.style.minWidth).toBe('722px')
      expect(widths()).toEqual(['84px', '400px', '200px', '90px', '204px', '44px'])
      await wrapper.setProps({ actionsCount: 6 })
      expect(widths()).toEqual(['84px', '376px', '188px', '90px', '240px', '44px'])
      width = 640
      window.dispatchEvent(new Event('resize'))
      await wrapper.setProps({ data: [{ id: 0, name: 'One' }] })
      expect(table.style.minWidth).toBe('786px')
      expect(widths()).toEqual(['112px', '200px', '100px', '90px', '240px', '44px'])
      expect(wrapper.get('th[data-column-key="id"]').text()).toContain('ID')
      expect(wrapper.get('[data-test="select-row"]').text()).toBe('0')
    } finally { wrapper.unmount() }
  })

  it('keeps both leading sticky cells and the trailing action cell only in the bounded layout', async () => {
    const wrapper = mount(DataTable, { props: {
      columns: ['select', 'name', 'actions', 'email', 'status'].map(key => ({ key, label: key })),
      data: [{ id: 1 }], open: false
    } })
    try {
      for (const row of ['thead', 'tbody']) {
        expect(wrapper.get(`${row} [data-column-key="select"]`).classes()).toContain('sticky-col-left-first')
        expect(wrapper.get(`${row} [data-column-key="name"]`).classes()).toContain('sticky-col-left-second')
        expect(wrapper.get(`${row} [data-column-key="actions"]:last-child`).classes()).toContain('sticky-col-right')
        expect(wrapper.get(`${row} [data-column-key="email"]`).classes()).toContain('px-4')
      }
      expect(wrapper.find('colgroup').exists()).toBe(false)
      await wrapper.setProps({ open: true })
      expect(wrapper.findAll('colgroup col')).toHaveLength(5)
      expect(wrapper.find('.sticky-col').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('leaves a controlled order to the parent and restores keyboard focus without moving detail fields', async () => {
    const columns = [
      { key: 'name', label: 'Name', primary: true }, { key: 'notes', label: 'Notes', primary: false },
      { key: 'region', label: 'Region' }, { key: 'actions', label: 'Actions' }
    ]
    const onColumnReorder = vi.fn()
    const wrapper = mount(DataTable, { attachTo: document.body, props: { columns, data: [{ id: 1 }], onColumnReorder } })
    try {
      const headers = () => wrapper.findAll('th[data-column-key]').map(cell => cell.attributes('data-column-key'))
      expect(wrapper.find('[aria-label="common.columnSettings"]').exists()).toBe(false)
      const handle = wrapper.get('th[data-column-key="region"] button')
      await handle.trigger('keydown', { key: 'Home' })
      await nextTick()
      expect(onColumnReorder).toHaveBeenCalledWith(['region', 'notes', 'name', 'actions'])
      expect(document.activeElement).toBe(handle.element)
      expect(headers()).toEqual(['name', 'region', 'actions'])
      await wrapper.setProps({ columns: [columns[2], columns[1], columns[0], columns[3]] })
      expect(headers()).toEqual(['region', 'name', 'actions'])
    } finally { wrapper.unmount() }
  })

  it('uses local preferences with a storage key even with a reorder listener, then resets the main row', async () => {
    const onColumnReorder = vi.fn()
    const wrapper = mount(DataTable, { attachTo: document.body, props: {
      columnOrderKey: 'preferences', onColumnReorder, primaryColumns: ['name', 'region'],
      columns: ['name', 'notes', 'region', 'actions'].map(key => ({ key, label: key })),
      data: [{ id: 1, name: 'One', notes: 'Memo', region: 'Tokyo' }]
    } })
    try {
      const headers = () => wrapper.findAll('th[data-column-key]').map(cell => cell.attributes('data-column-key'))
      await wrapper.get('th[data-column-key="region"] button').trigger('keydown', { key: 'Home' })
      expect(headers()).toEqual(['region', 'name', 'actions'])
      await wrapper.get('[aria-label="common.columnSettings"]').trigger('click')
      const dialog = document.querySelector<HTMLElement>('.column-settings-panel')!
      const inputs = Array.from(dialog.querySelectorAll('input'))
      expect(inputs.map(input => input.disabled)).toEqual([false, false, true, true])
      inputs[1].click()
      await nextTick()
      expect(headers()).toEqual(['region', 'notes', 'name', 'actions'])
      expect(wrapper.find('[data-test="toggle-details"]').exists()).toBe(false)
      expect(JSON.parse(localStorage.getItem('preferences')!).primary).toEqual({ notes: true })
      dialog.querySelector('button')!.click()
      await nextTick()
      expect(headers()).toEqual(['name', 'region', 'actions'])
      expect(onColumnReorder).toHaveBeenCalledTimes(1)
      expect(JSON.parse(localStorage.getItem('preferences')!)).toEqual({ version: 2, order: [], primary: {} })
    } finally { wrapper.unmount() }
  })
})

describe('DataTable row interactions', () => {
  it('restores numeric sort, preserves ties and falls back when the local sort column disappears', async () => {
    localStorage.setItem('sort', JSON.stringify({ key: 'amount', order: 'desc' }))
    const columns = ['name', 'amount'].map(key => ({ key, label: key, sortable: true }))
    const data = [
      { id: 1, name: 'B', amount: '2' }, { id: 2, name: 'D', amount: 10 },
      { id: 3, name: 'C', amount: 2 }, { id: 4, name: 'A', amount: null }
    ]
    const wrapper = mount(DataTable, { props: { columns, data, sortStorageKey: 'sort', defaultSortKey: 'name' } })
    try {
      const order = () => wrapper.findAll('tr.table-row').map(row => row.attributes('data-row-id'))
      await nextTick()
      expect(order()).toEqual(['4', '2', '1', '3'])
      await wrapper.get('th[data-column-key="amount"]').trigger('click')
      expect(order()).toEqual(['1', '3', '2', '4'])
      expect(JSON.parse(localStorage.getItem('sort')!)).toEqual({ key: 'amount', order: 'asc' })
      await wrapper.setProps({ columns: [columns[0]] })
      expect(order()).toEqual(['4', '1', '3', '2'])
      expect(JSON.parse(localStorage.getItem('sort')!)).toEqual({ key: 'name', order: 'asc' })
      expect(data.map(row => row.id)).toEqual([1, 2, 3, 4])
      expect(wrapper.emitted('sort')).toBeUndefined()
    } finally { wrapper.unmount() }
  })

  it.each([1440, 390])('uses sorted custom keys and preserves off-page selection in checkbox mode at %ipx', async width => {
    vi.stubGlobal('innerWidth', width)
    const wrapper = mount(DataTable, { attachTo: document.body, props: {
      columns: [{ key: 'name', label: 'Name', sortable: true }, { key: 'notes', label: 'Notes', primary: false }],
      data: [{ name: 'C' }, { name: 'B' }, { name: 'A' }], selectable: true, selectedKeys: ['other', '#B'],
      rowKey: row => `#${row.name}`, selectionLabel: row => `Select ${row.name}`, defaultSortKey: 'name'
    } })
    try {
      await nextTick()
      const all = wrapper.get<HTMLInputElement>('[data-test^="select-all"]')
      expect(all.element.indeterminate).toBe(true)
      expect(wrapper.get('[data-test="select-row"]').attributes('aria-label')).toBe('Select A')
      await all.setValue(true)
      expect(wrapper.emitted('update:selectedKeys')).toEqual([[['other', '#B', '#A', '#C']]])
      expect(wrapper.emitted('selectionChange')).toEqual(wrapper.emitted('update:selectedKeys'))
      await wrapper.setProps({ selectedKeys: ['other', '#B', '#A', '#C'] })
      expect(all.element.indeterminate).toBe(false)
      await all.setValue(false)
      expect(wrapper.emitted('selectionChange')?.at(-1)).toEqual([['other']])
      expect(wrapper.get('[data-test="toggle-details"]').attributes('aria-expanded')).toBe('false')
    } finally { wrapper.unmount() }
  })

  it('keeps the ID slot desktop-only and carries details and mixed selection across viewport changes', async () => {
    const wrapper = mount(DataTable, { props: {
      columns: [{ key: 'name', label: 'Name' }, { key: 'notes', label: 'Notes', primary: false }],
      data: [{ id: 0, name: 'A', notes: 'first' }, { id: 1, name: 'B', notes: 'second' }],
      selectedKeys: ['A'], rowKey: 'name', selectable: true, expandRowKey: 'A'
    }, slots: { 'cell-id': ({ value }) => h('em', `ID ${value}`) } })
    try {
      expect(wrapper.get('[data-test="select-row"]').text()).toBe('ID 0')
      const all = wrapper.get<HTMLInputElement>('input[data-test="select-all"]')
      expect(all.attributes('aria-checked')).toBe('mixed')
      expect(all.element.indeterminate).toBe(true)
      vi.stubGlobal('innerWidth', 390)
      window.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(wrapper.get('[data-test="select-all-mobile"]').attributes('aria-checked')).toBe('mixed')
      expect(wrapper.get('[data-test="select-row"]').text()).toBe('0')
      expect(wrapper.get('.table-details-grid dd').text()).toBe('first')
      await wrapper.get('[data-test="select-row"]').trigger('click')
      expect(wrapper.emitted('selectionChange')).toEqual([[[]]])
      expect(wrapper.get('[data-test="toggle-details"]').attributes('aria-expanded')).toBe('true')
    } finally { wrapper.unmount() }
  })

  it('temporarily expands action slots only for an enabled desktop measurement', async () => {
    const states: boolean[] = []
    const wrapper = mount(DataTable, { props: {
      columns: [{ key: 'actions', label: 'Actions' }], data: [{ id: 1 }]
    }, slots: { 'cell-actions': ({ expanded }) => {
      states.push(expanded)
      return h('div', [h('button', expanded ? 'More' : 'Edit')])
    } } })
    try {
      await flushPromises()
      expect(states).toContain(true)
      expect(wrapper.get('tbody button').text()).toBe('Edit')
      expect(wrapper.get('.table-wrapper').classes()).not.toContain('actions-expanded')
      states.length = 0
      await wrapper.setProps({ expandableActions: false, data: [{ id: 1 }, { id: 2 }] })
      await flushPromises()
      expect(states).not.toContain(true)
      expect(wrapper.findAll('tbody button')).toHaveLength(2)
    } finally { wrapper.unmount() }
  })
})

describe('DataTable rendering transitions', () => {
  it.each([1440, 390])('refreshes the empty and expanded slots for the same row key at %ipx', async width => {
    vi.stubGlobal('innerWidth', width)
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }, { key: 'notes', label: 'Notes', primary: false }],
        data: [], selectable: true, expandRowKey: 1,
        rowAttrs: row => ({ 'data-source': row.name })
      },
      slots: {
        empty: () => h('strong', 'No records'),
        'cell-notes': ({ value, row }) => h('em', `${row.name} / ${value}`)
      }
    })
    try {
      expect(wrapper.get('strong').text()).toBe('No records')
      await wrapper.setProps({ data: [{ id: 1, name: 'First', notes: 'Draft' }] })
      const detailId = wrapper.get('[data-test="toggle-details"]').attributes('aria-controls')
      expect(wrapper.get(`[id="${detailId}"] em`).text()).toBe('First / Draft')
      await wrapper.setProps({ data: [{ id: 1, name: 'Revised', notes: 'Final' }], loading: true })
      expect(wrapper.get('[data-source="Revised"]').attributes('data-index')).toBe('0')
      expect(wrapper.get(`[id="${detailId}"] em`).text()).toBe('Revised / Final')
      expect(wrapper.get('[role="status"]').text()).toBe('common.loading')
      await wrapper.setProps({ data: [], loading: false })
      expect(wrapper.find(`[id="${detailId}"]`).exists()).toBe(false)
      expect(wrapper.get('strong').text()).toBe('No records')
    } finally { wrapper.unmount() }
  })

  it('selects the full bounded page outside the rendered window and removes spacers at the threshold', async () => {
    // jsdom has no layout. Give the virtualizer a four-row viewport and real row heights.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('table-wrapper') ? 224 : 56
    })
    const data = Array.from({ length: 80 }, (_, id) => ({ id, name: `Row ${id}` }))
    const wrapper = mount(DataTable, { props: {
      columns: [{ key: 'name', label: 'Name' }], data,
      open: false, virtualizeThreshold: 4, selectable: true, selectedKeys: [90], overscan: 1
    } })
    try {
      await nextTick()
      const visible = () => wrapper.findAll('tr.table-row')
      expect(visible().length).toBeGreaterThan(0)
      expect(visible().length).toBeLessThan(data.length)
      expect(wrapper.find('tbody tr[aria-hidden="true"]').exists()).toBe(true)
      await wrapper.get('[data-test="select-all"]').trigger('click')
      expect(wrapper.emitted('update:selectedKeys')).toEqual([[[90, ...data.map(row => row.id)]]])
      await wrapper.setProps({ data: data.slice(-4) })
      expect(visible().map(row => row.attributes('data-row-id'))).toEqual(['76', '77', '78', '79'])
      expect(wrapper.find('tbody tr[aria-hidden="true"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })
})

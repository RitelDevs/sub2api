import { describe, expect, it, vi } from 'vitest'
import { client as apiClient, settle as flushPromises, analysis, choose, config, deferred, directory, fixture, overrideGet, reads, render, unmount, wrapper } from './prioritySchedulingFixture'

describe('priority shared performance scope', () => {
  it.each([
    { configured: [], groups: directory, expected: 17 },
    { configured: [999,11], groups: directory, expected: 11 },
    { configured: [999], groups: directory, expected: 17 },
    { configured: [], groups: [directory[0]!], expected: 11 },
    { configured: [], groups: [], expected: 0 },
  ])('selects the default group before its first analysis: $configured -> $expected', async ({ configured, groups, expected }) => {
    overrideGet((url, options) => {
      if (url === '/admin/priority-scheduling/config') return { data: { ...config, group_ids: configured } }
      if (url === '/admin/groups/all') return { data: groups.filter(group => group.platform === options.params.platform) }
      if (url === '/admin/priority-scheduling/models') {
        if (options.params.group_id === 999) throw Error('deleted group')
        return { data: { models: [`model-${options.params.group_id ?? 0}`] } }
      }
    })
    render(); await flushPromises()
    expect(reads()).toHaveLength(1)
    expect(reads()[0]![1]).toMatchObject({ params: { model: `model-${expected}`, minutes: 60, ...(expected ? { group_id: expected } : {}) } })
    expect((wrapper!.vm as any).selectedGroup).toBe(expected)
    expect(apiClient.put).not.toHaveBeenCalled(); expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('preserves manually selected ungrouped and custom public models on refresh', async () => {
    render(); await flushPromises()
    await choose('priority-group-filter','priorityScheduling.filters.ungrouped')
    await choose('priority-model-filter','another-model')
    await wrapper!.get('[data-testid="latency-refresh"]').trigger('click'); await flushPromises()
    expect((reads().at(-1)![1] as any).params).toEqual({ model: 'another-model', minutes: 60 })
  })

  it.each(['scope','window','logout','unmount'])('cancels old performance analysis on %s and rejects its late response', async action => {
    render(); await flushPromises()
    const pending = deferred<any>(); vi.mocked(apiClient.get).mockReturnValueOnce(pending.promise)
    const refresh = (wrapper!.vm as any).refresh(); await flushPromises()
    const signal = (reads().at(-1)![1] as any).signal
    if (action === 'scope') await choose('priority-group-filter','Composite (#23)')
    else if (action === 'window') await wrapper!.get('[data-testid="latency-window"]').setValue(15)
    else if (action === 'logout') fixture.auth.user = null
    else unmount()
    expect(signal.aborted).toBe(true)
    pending.resolve({ data: analysis({ model:'fixture-model',group_id:17,minutes:60 },3,'old') }); await refresh; await flushPromises()
    if (action === 'scope') expect((wrapper!.vm as any).snapshot.group_id).toBe(23)
    if (action === 'window') expect((wrapper!.vm as any).snapshot.window_minutes).toBe(15)
  })

  it('fences an in-flight read after saving without overwriting newer edits or selected scope', async () => {
    render(); await flushPromises()
    const pending=deferred<any>(); vi.mocked(apiClient.get).mockReturnValueOnce(pending.promise)
    const old=(wrapper!.vm as any).refresh(); await flushPromises()
    const saved=deferred<any>(); vi.mocked(apiClient.put).mockReturnValueOnce(saved.promise)
    const vm=wrapper!.vm as any; vm.draft.target_tps=40
    const saving=vm.save(); await flushPromises(); vm.draft.target_tps=60
    saved.resolve({data:{...config,target_tps:40}}); await saving; await flushPromises()
    pending.resolve({data:analysis({model:'fixture-model',group_id:17,minutes:60},3,'old')}); await old; await flushPromises()
    expect(vm.draft.target_tps).toBe(60); expect(vm.snapshot.config_revision).toBe('v1')
    expect(vm.selectedGroup).toBe(17)
  })

  it.each([{model:'other'},{group_id:23},{window_minutes:15},{history_ready:false},{history_status:'error'}])('rejects inconsistent or unavailable analysis %o', async change => {
    render(); await flushPromises()
    const bad=analysis({model:'fixture-model',group_id:17,minutes:60},3,'new')
    Object.assign(bad.snapshot,change); vi.mocked(apiClient.get).mockResolvedValueOnce({data:bad})
    await (wrapper!.vm as any).refresh(); await flushPromises()
    expect((wrapper!.vm as any).snapshot.config_revision).toBe('v1')
    expect(wrapper!.get('[data-testid="candidate-status"]').text()).toContain('priorityScheduling.reading.stale')
  })
})

describe('configured priority groups', () => {
  it('combines group catalogs, respects saved minutes and marks only failed groups stale', async () => {
    let failing = false
    overrideGet((url, options) => {
      if (url.endsWith('/config')) return { data: { ...config, group_ids: [11, 17], models: [], window_minutes: 45 } }
      if (url.endsWith('/models')) return { data: { models: options.params.group_id === 17 ? ['group-model'] : [] } }
      if (url.endsWith('/analysis') && failing && options.params.group_id === 11) throw Error('unavailable')
    })
    const w = render()
    await flushPromises()
    const matrices = () => w.findAll('[data-testid="group-matrix"]')
    expect(matrices().map(item => item.attributes('data-group-id'))).toEqual(['11', '17'])
    expect(reads().map(([, options]) => options?.params)).toEqual([
      { group_id: 11, model: 'group-model', minutes: 45 }, { group_id: 17, model: 'group-model', minutes: 45 },
    ])
    failing = true
    await w.get('[data-testid="latency-refresh"]').trigger('click')
    await flushPromises()
    expect(matrices()[0]!.text()).toContain('priorityScheduling.reading.stale')
    expect(matrices()[1]!.text()).toContain('priorityScheduling.filters.updated')
    expect(matrices()[0]!.text()).toContain('Fixture 1')
    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('keeps the analysis scope separate from the form until a successful save, including retry and zeros', async () => {
    const w = render()
    await flushPromises()
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    const form = w.get('[data-testid="priority-config"]')
    await form.get('[data-testid="groups"]').setValue('17，17')
    await form.get('input[type="checkbox"][value="11"]').setValue(true)
    await form.get('[data-testid="models"]').setValue(' A \nB\nA')
    await form.get('[data-testid="window_minutes"]').setValue(45)
    await form.get('[data-testid="latency_penalty_minutes"]').setValue(0)
    await form.get('[data-testid="recovery_exploration_percent"]').setValue(0)
    await form.get('[data-testid="error_rate_window_minutes"]').setValue(20)
    vi.mocked(apiClient.put).mockRejectedValueOnce(Error('unavailable'))
    await form.trigger('submit')
    await flushPromises()
    expect(reads()).toHaveLength(1)
    expect(form.get<HTMLInputElement>('[data-testid="groups"]').element.value).toBe('17, 11')
    await form.trigger('submit')
    await flushPromises()
    expect(apiClient.put).toHaveBeenLastCalledWith('/admin/priority-scheduling/config', expect.objectContaining({
      group_ids: [17, 11], models: ['A', 'B'], window_minutes: 45, latency_penalty_minutes: 0,
      recovery_exploration_percent: 0, error_rate_window_minutes: 20,
    }))
    expect(reads().slice(1).map(([, options]) => options?.params.group_id)).toEqual([17, 11])
    expect(w.get<HTMLSelectElement>('[data-testid="latency-window"]').element.value).toBe('45')
  })
})

describe('independent priority resources', () => {
  it('allows analysis during a config outage and restores the saved window on retry', async () => {
    let unavailable = true
    overrideGet(url => {
      if (url !== '/admin/priority-scheduling/config') return
      if (unavailable) throw Error('config unavailable')
      return { data: { ...config, window_minutes: 45 } }
    })
    const w = render()
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toContain('priorityScheduling.error')
    expect(w.find('[data-testid="priority-config"]').exists()).toBe(false)
    expect(reads().map(([, options]) => options?.params.minutes)).toEqual([60])
    expect(w.get('[data-testid="candidate-table"]').text()).toContain('Fixture 1')

    unavailable = false
    await w.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.find('[data-testid="priority-config"]').exists()).toBe(true)
    expect(reads().map(([, options]) => options?.params.minutes)).toEqual([60, 45])
    expect(w.get('[data-testid="candidate-table"]').text()).toContain('Fixture 1')
    expect(apiClient.put).not.toHaveBeenCalled()
  })

  it('can inspect every unrestricted group and cancels both old reads on scope change', async () => {
    const w = render()
    await flushPromises()
    const pending = deferred<any>()
    vi.mocked(apiClient.get).mockReturnValueOnce(pending.promise).mockReturnValueOnce(pending.promise)
    await w.get('[data-testid="latency-refresh"]').trigger('click')
    const calls = vi.mocked(apiClient.get).mock.calls.slice(-2)
    expect(calls.map(([url]) => url.split('/').at(-1))).toEqual(['analysis', 'snapshot'])
    await choose('priority-group-filter', 'priorityScheduling.dashboard.scope')
    expect(calls.every(([, options]) => options?.signal?.aborted)).toBe(true)
    pending.resolve({ data: analysis({ model: 'fixture-model', group_id: 17, minutes: 60 }, 1, 'old') })
    await flushPromises()
    const ids = w.findAll('[data-testid="group-matrix"]').map(node => Number(node.attributes('data-group-id')))
    expect(ids).toEqual(directory.map(group => group.id))
    expect(w.text()).not.toContain('priorityScheduling.configRevision old')
  })
})

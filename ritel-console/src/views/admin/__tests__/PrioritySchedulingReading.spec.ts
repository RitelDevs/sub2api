import { describe, expect, it, vi } from 'vitest'
import { client as apiClient, settle as flushPromises, analysis, deferred, fixture, overrideGet, reads, render, unmount, wrapper } from './prioritySchedulingFixture'

describe('priority performance reading lifecycle', () => {
  it('paginates the shared performance table and preserves the reader and unsaved draft on polling', async () => {
    vi.useFakeTimers(); overrideGet((url,options)=>url==='/admin/priority-scheduling/analysis'?{data:analysis(options.params,65)}:undefined)
    render(); await flushPromises()
    const pager=wrapper!.getComponent('[data-testid="candidate-pagination"]')
    pager.vm.$emit('update:pageSize',10);pager.vm.$emit('update:page',3);await flushPromises()
    await wrapper!.get('[data-testid="target_tps"]').setValue(45)
    await vi.advanceTimersByTimeAsync(30000);await flushPromises()
    expect(reads()).toHaveLength(2)
    expect(pager.props()).toMatchObject({page:3,pageSize:10})
    expect(wrapper!.get('[data-testid="candidate-table"]').text()).toContain('Fixture 21')
    expect((wrapper!.vm as any).draft.target_tps).toBe(45)
  })

  it('retains rows through pending reads and reports stale data on failure, then recovers', async () => {
    render();await flushPromises()
    const pending=deferred<any>();vi.mocked(apiClient.get).mockReturnValueOnce(pending.promise)
    const refresh=(wrapper!.vm as any).refresh();await flushPromises()
    expect(wrapper!.get('[data-testid="candidate-table"]').text()).toContain('Fixture 1')
    pending.reject(Error('fixture unavailable'));await refresh;await flushPromises()
    expect(wrapper!.get('[data-testid="candidate-status"]').text()).toContain('priorityScheduling.reading.stale')
    expect(wrapper!.get('[data-testid="candidate-table"]').text()).toContain('accountPerformance.unavailable')
    await (wrapper!.vm as any).refresh();await flushPromises()
    expect(wrapper!.get('[data-testid="candidate-table"]').text()).toContain('25.0 t/s')
  })

  it('does not overlap a slow read or restart polling after unmount', async () => {
    vi.useFakeTimers();const pending=deferred<any>()
    overrideGet((url)=>url==='/admin/priority-scheduling/analysis'?pending.promise:undefined)
    render();await flushPromises();await vi.advanceTimersByTimeAsync(90000)
    expect(reads()).toHaveLength(1)
    unmount();pending.resolve({data:analysis({model:'fixture-model',group_id:17,minutes:60})});await flushPromises()
    await vi.advanceTimersByTimeAsync(60000);expect(reads()).toHaveLength(1)
  })

  it.each(['logout','unmount'])('does not publish delayed initialization after %s', async action => {
    const pending=deferred<any>();vi.mocked(apiClient.get).mockReturnValueOnce(pending.promise)
    render();await flushPromises()
    if(action==='logout')fixture.auth.user=null;else unmount()
    pending.resolve({data:{group_ids:[],models:[]}});await flushPromises()
    expect(reads()).toHaveLength(0)
  })

  it('pauses polling while the tab is hidden', async () => {
    vi.useFakeTimers();render();await flushPromises()
    vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden')
    await vi.advanceTimersByTimeAsync(60000);expect(reads()).toHaveLength(1)
  })
})

describe('priority dashboard refresh controls', () => {
  it('allows manual refresh while polling is off and resumes after 30 seconds', async () => {
    vi.useFakeTimers()
    const w = render()
    await flushPromises()
    const auto = w.get('[data-testid="auto-refresh"]')
    await auto.trigger('click')
    expect(auto.attributes('aria-checked')).toBe('false')
    await vi.advanceTimersByTimeAsync(60000)
    expect(reads()).toHaveLength(1)
    await w.get('[data-testid="latency-refresh"]').trigger('click')
    await flushPromises()
    expect(reads()).toHaveLength(2)
    await auto.trigger('click')
    await vi.advanceTimersByTimeAsync(30000)
    expect(reads()).toHaveLength(3)
  })

  it('shows live ranking, dimensions and tie evidence only for a matching snapshot', async () => {
    const live = analysis({ model: 'fixture-model', group_id: 17, minutes: 60 }).snapshot
    live.selection_policy = 'capacity_first'
    Object.assign(live.candidates[1]!, {
      score: 95, load_percent: 37, reasons: ['prior_pool_median'], tier: 'insufficient', priority_tie_breaker: true,
      quality_score: 1, latency_score: 0.8, throughput_score: 0.9, cost_score: 0.7, economics_source: 'rate',
    })
    live.candidates[2]!.latency_recovery = true
    overrideGet(url => url.endsWith('/snapshot') ? { data: { snapshot: live } } : undefined)
    const w = render()
    await flushPromises()
    const matrix = w.get('[data-testid="group-matrix"]')
    expect(matrix.get('[data-reading-account]').text()).toContain('Fixture 2')
    expect(matrix.text()).toContain('37%')
    expect(matrix.text()).toContain('priorityScheduling.economics.rate')
    expect(matrix.get('[data-tier]').attributes('data-tier')).toBe('cold')
    expect(matrix.find('[data-tier="recovery"]').exists()).toBe(true)
    expect(matrix.get('[data-testid="score-bar"]').findAll('span')).toHaveLength(4)
    await matrix.get('[data-test="toggle-details"]').trigger('click')
    expect(matrix.text()).toContain('priorityScheduling.reasons.prior_pool_median')
    expect(matrix.text()).toContain('priorityScheduling.dashboard.tie')
    await w.get('[data-testid="latency-window"]').setValue(15)
    await flushPromises()
    expect(w.get('[data-testid="group-matrix"]').text()).toContain('priorityScheduling.dashboard.analysis')
    expect(w.get('[data-testid="candidate-table"]').text()).not.toContain('37%')
  })

  it('requests latency only on expansion and cancels outdated five-minute buckets', async () => {
    const pending = deferred<any>()
    const latency = analysis({ model: 'recent', group_id: 11, minutes: 15 }).latency
    const requests = () => vi.mocked(apiClient.get).mock.calls.filter(([url]) => url.endsWith('/latency'))
    overrideGet((url, options) => {
      if (url.endsWith('/latency')) return options.params.minutes === 60 ? pending.promise : { data: latency }
    })
    const w = render()
    await flushPromises()
    expect(requests()).toHaveLength(0)
    const panel = w.get<HTMLDetailsElement>('[data-testid="latency-panel"]')
    panel.element.open = true
    await panel.trigger('toggle')
    expect(requests()[0]![1]).toMatchObject({ params: { minutes: 60, bucket_minutes: 5 } })
    await w.get('[data-testid="latency-window"]').setValue(15)
    await flushPromises()
    expect(requests()[0]![1]?.signal?.aborted).toBe(true)
    expect(requests()[1]![1]).toMatchObject({ params: { minutes: 15, bucket_minutes: 5 } })
    pending.resolve({ data: { ...latency, model: 'outdated' } })
    await flushPromises()
    expect(panel.text()).toContain('recent')
    expect(panel.text()).toContain('priorityScheduling.latencyPanel.empty')
    expect(panel.text()).not.toContain('outdated')
  })
})

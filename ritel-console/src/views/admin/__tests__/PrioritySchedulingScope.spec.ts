import { describe, expect, it, vi } from 'vitest'
import { analysis, client, config, deferred, fixture, overrideGet, reads, render, settle } from './prioritySchedulingFixture'

const configPath = '/admin/priority-scheduling/config'
const control = '[data-testid="performance-scope"]'

describe('priority performance scope', () => {
  it.each([{}, { performance_scope: null }, { performance_scope: 'group' }])('keeps legacy settings editable and omits unsupported scope %o', async fields => {
    overrideGet(url => url === configPath ? { data: { ...config, ...fields } } : undefined)
    const w = render()
    await settle()
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    expect(w.find(control).exists()).toBe(false)
    await w.get('[data-testid="cache-weight"]').setValue(0)
    await w.get('form').trigger('submit')
    await settle()
    const payload = vi.mocked(client.put).mock.calls[0]![1]
    expect(payload).toMatchObject({ cache_weight: 0, models: ['fixture-model'] })
    expect(payload).not.toHaveProperty('performance_scope')
    expect(w.text()).toContain('priorityScheduling.saved')
  })

  it('applies the scope only after reading the saved configuration back', async () => {
    const readback = deferred<unknown>()
    let saved = false
    overrideGet(url => {
      if (url === configPath) return saved ? readback.promise : { data: { ...config, performance_scope: 'model' } }
    })
    const w = render()
    await settle()
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    const select = w.get<HTMLSelectElement>(control)
    expect(select.element.value).toBe('model')
    await select.setValue('account')
    expect(client.put).not.toHaveBeenCalled()
    saved = true
    await w.get('form').trigger('submit')
    await settle()
    expect(client.put).toHaveBeenCalledWith(configPath, expect.objectContaining({ performance_scope: 'account' }))
    expect(w.text()).not.toContain('priorityScheduling.saved')
    expect(reads()).toHaveLength(1)
    readback.resolve({ data: { ...config, performance_scope: 'account', window_minutes: 45 } })
    await settle()
    expect(w.text()).toContain('priorityScheduling.saved')
    expect(select.element.value).toBe('account')
    expect(reads().at(-1)?.[1]?.params).toEqual({ model: 'fixture-model', group_id: 17, minutes: 45 })
  })

  it('retries just the read after a successful PUT and respects a server that no longer returns scope', async () => {
    let attempt = 0
    overrideGet(url => {
      if (url !== configPath) return
      if (++attempt === 1) return { data: { ...config, performance_scope: 'account' } }
      if (attempt === 2) throw Error('read failed')
      return { data: config }
    })
    const w = render()
    await settle()
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    await w.get(control).setValue('model')
    await w.get('form').trigger('submit')
    await settle()
    expect(w.get('[role="alert"]').text()).toContain('priorityScheduling.performanceScope.readbackFailed')
    expect(w.get<HTMLSelectElement>(control).element.value).toBe('model')
    await w.get('[role="alert"] button').trigger('click')
    await settle()
    expect(client.put).toHaveBeenCalledTimes(1)
    expect(w.text()).not.toContain('priorityScheduling.saved')
    expect(w.get('[role="alert"]').text()).toContain('priorityScheduling.performanceScope.mismatch')
    expect(w.find(control).exists()).toBe(false)
    await w.get('form').trigger('submit')
    await settle()
    expect(vi.mocked(client.put).mock.calls[1]![1]).not.toHaveProperty('performance_scope')
  })

  it('drops old reads and never falls back to the last selection from the previous scope after a switch', async () => {
    const old = analysis({ model: 'fixture-model', group_id: 17, minutes: 60 }, 1).snapshot
    old.performance_scope = 'account'
    old.selection_policy = 'capacity_first'
    old.candidates[0]!.account_name = 'From old selection'
    const pending = deferred<unknown>()
    const readback = deferred<unknown>()
    let phase = 'initial'
    overrideGet(url => {
      if (url === configPath) return phase === 'initial' ? { data: { ...config, performance_scope: 'account' } } : readback.promise
      if (url.endsWith('/snapshot')) return { data: { snapshot: old } }
      if (url.endsWith('/analysis')) {
        if (phase === 'refresh') return pending.promise
        if (phase === 'saved') throw Error('new scope unavailable')
        return { data: { snapshot: { ...old, selection_policy: 'read_only_analysis' } } }
      }
    })
    const w = render()
    await settle()
    expect(w.text()).toContain('From old selection')
    phase = 'refresh'
    await w.get('[data-testid="latency-refresh"]').trigger('click')
    const signal = reads().at(-1)?.[1]?.signal
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    await w.get(control).setValue('model')
    phase = 'saved'
    await w.get('form').trigger('submit')
    await settle()
    expect(signal?.aborted).toBe(true)
    readback.resolve({ data: { ...config, performance_scope: 'model' } })
    await settle()
    pending.resolve({ data: { snapshot: old } })
    await settle()
    await w.get('[data-testid="priority-view-candidates"]').trigger('click')
    expect(w.text()).not.toContain('From old selection')
    expect(w.get('[role="alert"]').text()).toContain('GPT Standard (#17)')
  })

  it('cancels a delayed save readback when switching administrators', async () => {
    const readback = deferred<unknown>()
    let signal: AbortSignal | undefined
    overrideGet((url, options) => {
      if (url !== configPath) return
      if (fixture.auth.user.id === 2) return { data: config }
      if (!vi.mocked(client.put).mock.calls.length) return { data: { ...config, performance_scope: 'account' } }
      signal = options?.signal
      return readback.promise
    })
    const w = render()
    await settle()
    await w.get(control).setValue('model')
    await w.get('form').trigger('submit')
    await settle()
    fixture.auth.user = { id: 2, role: 'admin' }
    await settle()
    expect(signal?.aborted).toBe(true)
    readback.resolve({ data: { ...config, performance_scope: 'model', window_minutes: 45 } })
    await settle()
    expect(w.find(control).exists()).toBe(false)
    expect(w.get<HTMLSelectElement>('[data-testid="latency-window"]').element.value).toBe('60')
    expect(reads()).toHaveLength(2)
  })
})

describe('priority performance evidence', () => {
  it('uses account windows and keeps a separately recomputed model pool tied to its reviewed scope', async () => {
    const data = analysis({ model: 'fixture-model', group_id: 17, minutes: 60 }, 1)
    data.snapshot.performance_scope = 'account'
    const row = data.snapshot.candidates[0]!
    row.performance!.window_start = '2026-11-11T00:15:00Z'
    const latest = { ...data.snapshot, selection_policy: 'capacity_first', performance_scope: 'model' }
    let current = latest
    overrideGet(url => {
      if (url.endsWith('/analysis')) return { data }
      if (url.endsWith('/snapshot')) return { data: { snapshot: current } }
    })
    vi.mocked(client.post).mockResolvedValueOnce({ data: {
      before: latest, after: latest, timed_out: false,
      diff: [{ account_id: 1, account_name: 'Fixture 1', changed: true, old_score: 70, new_score: 75, old_weight: 1, new_weight: 2 }],
    } })
    const w = render()
    await settle()
    const matrix = w.get('[data-testid="group-matrix"]')
    expect(matrix.get('header').text()).toContain('priorityScheduling.performanceSourceAccount')
    expect(matrix.get('[data-metric="upstream"]').text()).toContain('45 common.minutes')
    expect(w.find(control).exists()).toBe(false)
    await w.get('[data-testid="recompute"]').trigger('click')
    await settle()
    expect(w.get('[data-testid="recompute-scope"]').text()).toContain('priorityScheduling.performanceSourceModel fixture-model')
    current = { ...latest, performance_scope: 'account' }
    await w.get('[data-testid="clear-changed-sticky"]').trigger('click')
    await settle()
    expect(w.find('[data-testid="clear-changed-sticky"]').exists()).toBe(false)
    expect(client.post).toHaveBeenCalledTimes(1)
  })

  it('separates measured zeros and per-metric sample counts from absent model data', async () => {
    overrideGet((url, options) => {
      if (!url.endsWith('/analysis')) return
      const data = analysis(options.params, 3)
      data.snapshot.performance_scope = 'model'
      const [measured, cold, missing] = data.snapshot.candidates
      Object.assign(measured!, { error_window_minutes: 10, error_rate: 0, error_smoothed_rate: 0, samples: 7 })
      Object.assign(measured!.performance!, { avg_ttft_ms: 0, ttft_samples: 7, tps_samples: 38, avg_cache_percent: 0, cache_samples: 8 })
      Object.assign(measured!.performance!.upstream_error!, { failures: 0, total: 12, percent: 0 })
      Object.assign(cold!.performance!, { avg_tps: null, avg_ttft_ms: null, avg_cache_percent: null, ttft_samples: 0, tps_samples: 0, cache_samples: 0 })
      Object.assign(cold!.performance!.upstream_error!, { failures: 0, total: 0, percent: null })
      Object.assign(cold!, { samples: 0, error_rate: null, error_smoothed_rate: 0, error_window_minutes: 10 })
      missing!.performance = undefined
      return { data }
    })
    const w = render()
    await settle()
    const row = (id: number) => w.get(`[data-reading-account="${id}"]`)
    expect(row(1).get('[data-metric="ttft"]').text()).toContain('0.00s')
    expect(row(1).get('[data-metric="ttft"]').text()).toContain('7 priorityScheduling.samples')
    expect(row(1).get('[data-metric="tps"]').text()).toContain('38 priorityScheduling.samples')
    const errors = row(1).get('[data-metric="upstream"]').text()
    expect(errors).toContain('0.0%')
    expect(errors).toContain('0 / 12')
    expect(errors).toContain('10 common.minutes')
    expect(row(2).text()).toContain('priorityScheduling.performanceScope.noUsage')
    expect(row(2).text()).toContain('priorityScheduling.errorNoSamples')
    expect(row(2).get('[data-metric="upstream"]').text()).not.toContain('0.0%')
    expect(row(3).text()).toContain('accountPerformance.uncollected')
    await row(1).get('[data-test="toggle-details"]').trigger('click')
    expect(w.get('[data-metric="cache"]').text()).toContain('0.0%')
    expect(w.get('[data-metric="cache"]').text()).toContain('8 priorityScheduling.samples')
  })

  it('labels each matrix from its snapshot, independent of the draft and profit window', async () => {
    overrideGet((url, options) => {
      if (url === configPath) return { data: { ...config, performance_scope: 'account', window_minutes: 15 } }
      if (url.endsWith('/analysis')) {
        const data = analysis(options.params, 2)
        data.snapshot.performance_scope = 'model'
        data.snapshot.candidates[0]!.performance = undefined
        data.snapshot.candidates[1]!.performance!.window_start = '2026-11-11T00:30:00Z'
        return { data }
      }
    })
    const w = render()
    await settle()
    const matrix = w.get('[data-testid="group-matrix"]')
    expect(matrix.get('header').text()).toContain('priorityScheduling.performanceSourceModel fixture-model')
    expect(matrix.text()).toContain('priorityScheduling.performanceColumnModel 30')
    expect(matrix.get('[data-testid="priority-analysis-notice"]').text()).toBe('priorityScheduling.analysis.modelNotice')
    expect(matrix.text()).toContain('priorityScheduling.window_minutes 15')
    expect(w.get<HTMLSelectElement>(control).element.value).toBe('account')
    expect(reads()[0]?.[1]?.params).toEqual({ model: 'fixture-model', group_id: 17, minutes: 15 })
  })

  it('does not invent a local HTTP source or a default window for incomplete evidence', async () => {
    overrideGet((url, options) => {
      if (!url.endsWith('/analysis')) return
      const data = analysis(options.params, 1)
      data.snapshot.performance_scope = 'account'
      const metrics = data.snapshot.candidates[0]!.performance!
      metrics.window_end = metrics.window_start
      metrics.upstream_error = undefined
      return { data }
    })
    const w = render()
    await settle()
    const table = w.get('[data-testid="candidate-table"]')
    expect(table.text()).not.toContain('accountPerformance.column 60')
    expect(table.get('[data-metric="upstream"]').text()).toBe('accountPerformance.uncollected')
  })

  it('explains the model error prior without replacing the measured HTTP rate with the scoring rate', async () => {
    overrideGet((url, options) => {
      if (url === configPath) return { data: { ...config, performance_scope: 'model' } }
      if (!url.endsWith('/analysis')) return
      const data = analysis(options.params, 1)
      data.snapshot.performance_scope = 'model'
      const row = data.snapshot.candidates[0]!
      Object.assign(row, { error_window_minutes: 10, error_prior_samples: 5, error_rate: 1, error_smoothed_rate: 1 / 6 })
      Object.assign(row.performance!.upstream_error!, { failures: 1, total: 1, percent: 100 })
      return { data }
    })
    const w = render()
    await settle()
    expect(w.get('[data-metric="upstream"]').text()).toContain('100.0% · 1 / 1')
    await w.get('[data-test="toggle-details"]').trigger('click')
    expect(w.text()).toContain('priorityScheduling.performanceScope.smoothed 16.7%')
    await w.get('[data-testid="priority-view-configuration"]').trigger('click')
    const advanced = w.get('[data-testid="advanced-settings"]')
    expect(advanced.text()).toContain('priorityScheduling.performanceScope.modelErrors')
    await w.get(control).setValue('account')
    expect(advanced.text()).toContain('priorityScheduling.performanceScope.accountErrors')
    expect(w.get('[data-testid="group-matrix"] header').text()).toContain('priorityScheduling.performanceSourceModel fixture-model')
  })
})

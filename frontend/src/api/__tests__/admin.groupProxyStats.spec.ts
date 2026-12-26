// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { groupsAPI } from '@/api/admin/groups'
import { proxiesAPI } from '@/api/admin/proxies'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: { get } }))

type ProxyStats = Awaited<ReturnType<typeof proxiesAPI.getStats>>
type GroupStats = Awaited<ReturnType<typeof groupsAPI.getStats>>

describe('admin proxy stats', () => {
  const windowStats = {
    total_accounts: 3, active_accounts: 1,
    request_window_start: '2026-12-01T10:00:00Z', request_window_end: '2026-12-01T11:00:00Z',
    request_scope: 'observed_application_operations_by_final_egress',
    success_rate_basis: 'completed_over_known_final_outcomes',
    average_latency_basis: 'operation_server_elapsed_ms',
    total_requests: 0, successful_requests: 0, success_rate: 0, success_rate_samples: 0,
    average_latency: 0, average_latency_samples: 0
  } as const

  const observations = [
    { ...windowStats, request_stats_status: 'no_data' },
    { ...windowStats, request_stats_status: 'unavailable' },
    {
      ...windowStats, request_stats_status: 'observed', total_requests: 2,
      success_rate_samples: 2, average_latency_samples: 2
    },
    {
      ...windowStats, request_stats_status: 'partial', total_requests: 3,
      successful_requests: 1, success_rate: 50, success_rate_samples: 2
    },
    {
      ...windowStats, request_stats_status: 'partial', total_requests: 1,
      average_latency: 10.5, average_latency_samples: 1
    }
  ] satisfies ProxyStats[]

  it.each(observations)(
    'preserves $request_stats_status with $success_rate_samples outcomes and $average_latency_samples timings',
    async data => {
      get.mockResolvedValueOnce({ data: { ...data } })
      await expect(proxiesAPI.getStats(7)).resolves.toStrictEqual(data)
      expect(get).toHaveBeenLastCalledWith('/admin/proxies/7/stats')
    }
  )

  it('leaves legacy placeholder values without an observation status', async () => {
    const data: ProxyStats = { total_accounts: 0, active_accounts: 0, total_requests: 0, success_rate: 100, average_latency: 0 }
    get.mockResolvedValueOnce({ data })
    expect(await proxiesAPI.getStats(7)).not.toHaveProperty('request_stats_status')
  })
})

describe('admin group stats', () => {
  it.each([
    { total_requests: 0, total_cost: 0 },
    { total_requests: 12, total_cost: 0 },
    { total_requests: 12, total_cost: 0.0125 }
  ])('preserves $total_requests requests at $total_cost USD', async usage => {
    const data: GroupStats = { total_api_keys: 2, active_api_keys: 0, ...usage }
    get.mockResolvedValueOnce({ data: { ...data } })
    await expect(groupsAPI.getStats(8)).resolves.toStrictEqual(data)
    expect(get).toHaveBeenLastCalledWith('/admin/groups/8/stats')
  })
})

it.each([
  { target: 'group', getStats: groupsAPI.getStats, status: 403 },
  { target: 'group', getStats: groupsAPI.getStats, status: 404 },
  { target: 'proxy', getStats: proxiesAPI.getStats, status: 404 }
])('propagates HTTP $status for $target stats', async ({ getStats, status }) => {
  const error = { status }
  get.mockRejectedValueOnce(error)
  await expect(getStats(99)).rejects.toBe(error)
})

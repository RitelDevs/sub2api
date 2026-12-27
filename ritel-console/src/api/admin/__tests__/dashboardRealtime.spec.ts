import { describe, expect, it, vi } from 'vitest'
import { dashboardAPI, readRealtimeMetric, type DashboardRealtimeMetrics } from '../dashboard'

const get = vi.hoisted(() => vi.fn())
vi.mock('../../client', () => ({ apiClient: { get } }))

const sample = {
  enabled: true, available: true, partial: false,
  window_start: '2026-12-25T00:00:00Z', window_end: '2026-12-25T00:01:00Z',
  active_requests: 6, requests_per_minute: 12, average_response_time: 110.5, error_rate: 0.1,
  availability: {
    active_requests: 'available', requests_per_minute: 'available',
    average_response_time: 'available', error_rate: 'available'
  }
} satisfies DashboardRealtimeMetrics

const zeros = { active_requests: 0, requests_per_minute: 0, average_response_time: 0, error_rate: 0 }

describe('admin dashboard realtime', () => {
  it('preserves the sample window, millisecond latency and fractional SLA error rate', async () => {
    get.mockResolvedValueOnce({ data: sample })
    const metrics = await dashboardAPI.getRealtimeMetrics()
    expect(get).toHaveBeenCalledWith('/admin/dashboard/realtime')
    expect(metrics).toEqual(sample)
    expect(readRealtimeMetric(metrics, 'average_response_time')).toEqual({ status: 'available', value: 110.5 })
    expect(readRealtimeMetric(metrics, 'error_rate')).toEqual({ status: 'available', value: 0.1 })
  })

  it('distinguishes an idle minute from absent duration and SLA samples', () => {
    const idle = {
      ...sample, ...zeros,
      availability: { ...sample.availability, average_response_time: 'no_data', error_rate: 'no_data' }
    } satisfies DashboardRealtimeMetrics
    expect(readRealtimeMetric(idle, 'active_requests')).toEqual({ status: 'available', value: 0 })
    expect(readRealtimeMetric(idle, 'requests_per_minute')).toEqual({ status: 'available', value: 0 })
    expect(readRealtimeMetric(idle, 'average_response_time')).toEqual({ status: 'no_data', value: null })
    expect(readRealtimeMetric(idle, 'error_rate')).toEqual({ status: 'no_data', value: null })
  })

  it('keeps measured zeroes when another source failed', () => {
    const partial = {
      ...sample, ...zeros, partial: true, requests_per_minute: 1,
      availability: { ...sample.availability, active_requests: 'unavailable' }
    } satisfies DashboardRealtimeMetrics
    expect(readRealtimeMetric(partial, 'active_requests')).toEqual({ status: 'unavailable', value: null })
    expect(readRealtimeMetric(partial, 'requests_per_minute')).toEqual({ status: 'available', value: 1 })
    expect(readRealtimeMetric(partial, 'average_response_time')).toEqual({ status: 'available', value: 0 })
    expect(readRealtimeMetric(partial, 'error_rate')).toEqual({ status: 'available', value: 0 })
  })

  it('keeps empty results distinct from an Ops failure even if no number can be shown', () => {
    const partial = {
      ...sample, ...zeros, partial: true,
      availability: {
        active_requests: 'no_data', requests_per_minute: 'unavailable',
        average_response_time: 'no_data', error_rate: 'unavailable'
      }
    } satisfies DashboardRealtimeMetrics
    expect(readRealtimeMetric(partial, 'active_requests')).toEqual({ status: 'no_data', value: null })
    expect(readRealtimeMetric(partial, 'requests_per_minute')).toEqual({ status: 'unavailable', value: null })
    expect(readRealtimeMetric(partial, 'error_rate')).toEqual({ status: 'unavailable', value: null })
  })

  it('hides stale values when monitoring is off and rejects unverified readings', () => {
    expect(readRealtimeMetric({ ...sample, enabled: false }, 'active_requests')).toEqual({ status: 'disabled', value: null })
    const unavailable = { status: 'unavailable', value: null }
    expect(readRealtimeMetric({ ...sample, available: false }, 'active_requests')).toEqual(unavailable)
    expect(readRealtimeMetric(zeros, 'requests_per_minute')).toEqual(unavailable)
    expect(readRealtimeMetric({ ...sample, availability: {} }, 'error_rate')).toEqual(unavailable)
    expect(readRealtimeMetric({ ...sample, error_rate: 2 }, 'error_rate')).toEqual(unavailable)
    expect(readRealtimeMetric({ ...sample, active_requests: -1 }, 'active_requests')).toEqual(unavailable)
    expect(readRealtimeMetric({ ...sample, average_response_time: NaN }, 'average_response_time')).toEqual(unavailable)
  })

  it('propagates request errors without manufacturing an idle sample', async () => {
    const error = new Error('Network unavailable')
    get.mockRejectedValueOnce(error)
    await expect(dashboardAPI.getRealtimeMetrics()).rejects.toBe(error)
  })
})

import { describe, expect, it } from 'vitest'
import type { MonitorCoverage, MonitorMatrixBucket, MonitorMatrixRow } from '@/api/channelMonitorV2'
import { recentModelState } from '../modelStatus'

const now = Date.parse('2026-12-25T12:00:00Z')
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
const coverage = { data_through: ago(1), bucket_seconds: 300 } as MonitorCoverage
const bucket = (minutes: number, error: number, slow = false): MonitorMatrixBucket => ({
  bucket_start: ago(minutes),
  metrics: { request_count: 0, has_samples: true, error_rate: error },
  health: {
    minimum_sample: 50, overall: 'critical', cache: 'critical',
    error_rate: error > 0 ? 'critical' : 'healthy', ttft: slow ? 'warning' : 'healthy',
  },
} as MonitorMatrixBucket)
const state = (...buckets: MonitorMatrixBucket[]) => recentModelState({ buckets } as MonitorMatrixRow, coverage, now)

describe('recent model traffic', () => {
  it('uses the latest judged error and latency bands independently of cache health', () => {
    expect(state(bucket(10, 1), bucket(5, 0))).toBe('operational')
    expect(state(bucket(5, 0, true))).toBe('slow')
    expect(state(bucket(5, 0.25))).toBe('degraded')
    expect(state(bucket(5, 1))).toBe('down')
  })
  it('never turns quiet, stale, future or insufficient samples into a current verdict', () => {
    const quiet = bucket(5, 0)
    quiet.health.overall = 'unknown'
    quiet.health.error_rate = 'unknown'
    expect(state()).toBe('unknown')
    expect(state(quiet)).toBe('unknown')
    expect(state(bucket(10, 1), quiet)).toBe('down')
    expect(state(bucket(25, 0), quiet, bucket(-5, 0))).toBe('unknown')
    expect(state({ ...quiet, metrics: { ...quiet.metrics, has_samples: false } })).toBe('unknown')
    expect(recentModelState({ buckets: [bucket(5, 0)] } as MonitorMatrixRow, coverage, now + 30 * 60_000)).toBe('unknown')
  })
})

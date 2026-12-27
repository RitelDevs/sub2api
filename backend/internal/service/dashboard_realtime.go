package service

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/sync/singleflight"
)

const (
	dashboardRealtimeTTL     = 3 * time.Second
	dashboardRealtimeTimeout = 2 * time.Second

	metricAvailable   = "available"
	metricNoData      = "no_data"
	metricUnavailable = "unavailable"
)

// DashboardRealtimeMetrics keeps the four legacy numbers. Availability is
// authoritative when a zero could also mean no samples or a failed read.
type DashboardRealtimeMetrics struct {
	ActiveRequests      int64   `json:"active_requests"`
	RequestsPerMinute   int64   `json:"requests_per_minute"`
	AverageResponseTime float64 `json:"average_response_time"` // milliseconds
	ErrorRate           float64 `json:"error_rate"`            // SLA errors / SLA requests, 0..1

	WindowStart  time.Time                     `json:"window_start"`
	WindowEnd    time.Time                     `json:"window_end"`
	Enabled      *bool                         `json:"enabled,omitempty"` // Absent when the switch could not be read.
	Available    bool                          `json:"available"`
	Partial      bool                          `json:"partial"`
	Availability dashboardRealtimeAvailability `json:"availability"`
}

type dashboardRealtimeAvailability struct {
	ActiveRequests      string `json:"active_requests"`
	RequestsPerMinute   string `json:"requests_per_minute"`
	AverageResponseTime string `json:"average_response_time"`
	ErrorRate           string `json:"error_rate"`
}

type dashboardRealtimeCache struct {
	last atomic.Pointer[DashboardRealtimeMetrics]
	load singleflight.Group
}

func emptyDashboardRealtime(end time.Time) DashboardRealtimeMetrics {
	return DashboardRealtimeMetrics{
		WindowStart: end.Add(-time.Minute), WindowEnd: end,
		Availability: dashboardRealtimeAvailability{
			ActiveRequests: metricUnavailable, RequestsPerMinute: metricUnavailable,
			AverageResponseTime: metricUnavailable, ErrorRate: metricUnavailable,
		},
	}
}

// The switch is checked per request. Keep its pointer out of shared samples.
func (m DashboardRealtimeMetrics) withEnabled(enabled bool) DashboardRealtimeMetrics {
	m.Enabled = &enabled
	return m
}

// GetRealtimeMetrics shares one bounded, global sample across dashboard polls.
// A disconnected waiter must not cancel the sample for other administrators.
func (s *DashboardService) GetRealtimeMetrics(ctx context.Context) DashboardRealtimeMetrics {
	// Respect both the global and realtime switches before serving even a
	// cached sample. The separate historical dashboard remains independent.
	if s == nil || s.ops == nil || ctx.Err() != nil {
		return emptyDashboardRealtime(time.Now().UTC())
	}
	checkCtx, cancel := context.WithTimeout(ctx, dashboardRealtimeTimeout)
	defer cancel()
	enabled, err := s.ops.readRealtimeMonitoringEnabled(checkCtx)
	if err != nil || checkCtx.Err() != nil {
		return emptyDashboardRealtime(time.Now().UTC())
	}
	if !enabled {
		return emptyDashboardRealtime(time.Now().UTC()).withEnabled(false)
	}
	if cached := s.realtime.last.Load(); cached != nil && time.Since(cached.WindowEnd) < dashboardRealtimeTTL {
		return cached.withEnabled(true)
	}
	result := s.realtime.load.DoChan("global", func() (any, error) {
		if cached := s.realtime.last.Load(); cached != nil && time.Since(cached.WindowEnd) < dashboardRealtimeTTL {
			return *cached, nil
		}
		readCtx, stop := context.WithTimeout(context.WithoutCancel(ctx), dashboardRealtimeTimeout)
		defer stop()
		sample := s.collectDashboardRealtime(readCtx, time.Now().UTC())
		s.realtime.last.Store(&sample)
		return sample, nil
	})
	select {
	case r := <-result:
		return r.Val.(DashboardRealtimeMetrics).withEnabled(true)
	case <-ctx.Done():
		return emptyDashboardRealtime(time.Now().UTC())
	}
}

type dashboardLatencyReader interface {
	GetDashboardAverageDuration(ctx context.Context, start, end time.Time) (*float64, error)
}

func (s *DashboardService) collectDashboardRealtime(ctx context.Context, end time.Time) DashboardRealtimeMetrics {
	m := emptyDashboardRealtime(end)
	var wg sync.WaitGroup
	// Distinct sources write disjoint fields. A slow/missing source cannot
	// discard another source's successful measurement.
	wg.Go(func() {
		w, err := s.ops.GetWindowStats(ctx, m.WindowStart, m.WindowEnd)
		if err != nil || w == nil {
			return
		}
		// Same final outcomes and SLA exclusions as Ops. Never reconstruct
		// counts from rounded QPS or derive errors from a zero-denominator SLA.
		m.RequestsPerMinute = w.SuccessCount + w.ErrorCountTotal
		m.Availability.RequestsPerMinute = metricAvailable
		m.Availability.ErrorRate = metricNoData
		if w.RequestCountSLA > 0 {
			m.ErrorRate = float64(w.ErrorCountSLA) / float64(w.RequestCountSLA)
			m.Availability.ErrorRate = metricAvailable
		}
	})
	wg.Go(func() {
		reader, ok := s.usageRepo.(dashboardLatencyReader)
		if !ok {
			return
		}
		avg, err := reader.GetDashboardAverageDuration(ctx, m.WindowStart, m.WindowEnd)
		if err != nil {
			return
		}
		m.Availability.AverageResponseTime = metricNoData
		if avg != nil {
			m.AverageResponseTime = *avg
			m.Availability.AverageResponseTime = metricAvailable
		}
	})
	wg.Go(func() {
		m.ActiveRequests, m.Availability.ActiveRequests = s.dashboardActiveRequests(ctx)
	})
	wg.Wait()
	failed := false
	for _, status := range []string{m.Availability.ActiveRequests, m.Availability.RequestsPerMinute, m.Availability.AverageResponseTime, m.Availability.ErrorRate} {
		failed = failed || status == metricUnavailable
		m.Available = m.Available || status != metricUnavailable
	}
	m.Partial = m.Available && failed
	return m
}

type dashboardAccountIDReader interface {
	ListDashboardAccountIDs(ctx context.Context, after int64, limit int) ([]int64, error)
}

type dashboardAccountOccupancySource interface {
	ReportsGlobalAccountOccupancy() bool
}

// Count account slots exactly once, including Live leases. The best-effort Ops
// load map hides failed batches, and the Redis cleanup index omits Live leases.
func (s *DashboardService) dashboardActiveRequests(ctx context.Context) (int64, string) {
	if s.ops == nil || s.ops.concurrencyService == nil || s.ops.concurrencyService.cache == nil {
		return 0, metricUnavailable
	}
	// Skip account enumeration when the cache can only report reserved
	// capacity or local usage. Neither measures global active requests.
	source, ok := s.ops.concurrencyService.cache.(dashboardAccountOccupancySource)
	if ok && !source.ReportsGlobalAccountOccupancy() {
		return 0, metricUnavailable
	}
	reader, ok := s.ops.accountRepo.(dashboardAccountIDReader)
	if !ok {
		return 0, metricUnavailable
	}
	const pageSize = 1000
	var total, after int64
	for {
		ids, err := reader.ListDashboardAccountIDs(ctx, after, pageSize)
		if err != nil || ctx.Err() != nil {
			return 0, metricUnavailable
		}
		counts, err := s.ops.concurrencyService.GetAccountConcurrencySnapshot(ctx, ids)
		if err != nil {
			return 0, metricUnavailable
		}
		for _, id := range ids {
			if id <= after {
				return 0, metricUnavailable
			}
			total += int64(counts[id])
			after = id
		}
		if len(ids) < pageSize {
			if after == 0 {
				return 0, metricNoData
			}
			return total, metricAvailable
		}
	}
}

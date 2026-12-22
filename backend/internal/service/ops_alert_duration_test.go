//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type opsDurationRepo struct {
	opsRepoMock
	overview *OpsDashboardOverview
	err      error
	reads    int
	filter   OpsDashboardFilter
	rule     *OpsAlertRule
	active   *OpsAlertEvent
	fired    int
	resolved int
}

func (repo *opsDurationRepo) GetDashboardOverview(_ context.Context, filter *OpsDashboardFilter) (*OpsDashboardOverview, error) {
	repo.reads++
	repo.filter = *filter
	return repo.overview, repo.err
}

func (repo *opsDurationRepo) ListAlertRules(context.Context) ([]*OpsAlertRule, error) {
	return []*OpsAlertRule{repo.rule}, nil
}

func (repo *opsDurationRepo) GetActiveAlertEvent(context.Context, int64) (*OpsAlertEvent, error) {
	return repo.active, nil
}

func (repo *opsDurationRepo) CreateAlertEvent(_ context.Context, event *OpsAlertEvent) (*OpsAlertEvent, error) {
	repo.fired++
	event.ID = int64(repo.fired)
	repo.active = event
	return event, nil
}

func (repo *opsDurationRepo) UpdateAlertEventStatus(_ context.Context, id int64, status string, at *time.Time) error {
	if repo.active != nil && repo.active.ID == id && status == OpsAlertStatusResolved && at != nil {
		repo.active = nil
		repo.resolved++
	}
	return nil
}

func TestOpsAlertDurationMetric(test *testing.T) {
	end := time.Unix(1800000000, 0).UTC()
	start := end.Add(-5 * time.Minute)
	groupID := int64(71)
	samples, none := int64(8), int64(0)
	zero, p95, p99, invalid := 0, 2301, 3402, -1
	full := OpsPercentiles{P95: &p95, P99: &p99, SampleCount: &samples, PercentileMethod: "raw_exact"}
	for _, scenario := range []struct {
		name, metric string
		duration     OpsPercentiles
		want         int
		known        bool
	}{
		{"p95", "p95_latency_ms", full, p95, true},
		{"p99", "p99_latency_ms", full, p99, true},
		{"measured_zero", "p95_latency_ms", OpsPercentiles{P95: &zero, SampleCount: &samples, PercentileMethod: "raw_exact"}, 0, true},
		{"missing_p95", "p95_latency_ms", OpsPercentiles{P99: &p99, SampleCount: &samples, PercentileMethod: "raw_exact"}, 0, false},
		{"missing_p99", "p99_latency_ms", OpsPercentiles{P95: &p95, SampleCount: &samples, PercentileMethod: "raw_exact"}, 0, false},
		{"empty_window", "p99_latency_ms", OpsPercentiles{P99: &zero, SampleCount: &none, PercentileMethod: "raw_exact"}, 0, false},
		{"missing_count", "p99_latency_ms", OpsPercentiles{P99: &p99, PercentileMethod: "raw_exact"}, 0, false},
		{"unavailable", "p95_latency_ms", OpsPercentiles{PercentileMethod: "unavailable"}, 0, false},
		{"unavailable_with_value", "p95_latency_ms", OpsPercentiles{P95: &p95, SampleCount: &samples, PercentileMethod: "unavailable"}, 0, false},
		{"negative_duration", "p95_latency_ms", OpsPercentiles{P95: &invalid, SampleCount: &samples, PercentileMethod: "raw_exact"}, 0, false},
		{"missing_overview", "p99_latency_ms", full, 0, false},
		{"query_error", "p95_latency_ms", full, 0, false},
		{"unknown_metric", "p50_latency_ms", full, 0, false},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			repo := &opsDurationRepo{overview: &OpsDashboardOverview{Duration: scenario.duration, TTFT: OpsPercentiles{P95: &zero, P99: &zero, SampleCount: &samples}}}
			switch scenario.name {
			case "missing_overview":
				repo.overview = nil
			case "query_error":
				repo.err = context.DeadlineExceeded
			}
			evaluator := NewOpsAlertEvaluatorService(nil, repo, nil, nil, nil, nil)
			value, ok := evaluator.computeRuleMetric(test.Context(), &OpsAlertRule{MetricType: scenario.metric}, nil, start, end, PlatformOpenAI, &groupID)
			require.Equal(test, scenario.known, ok)
			require.Equal(test, float64(scenario.want), value)
			require.Equal(test, 1, repo.reads)
			require.Equal(test, OpsDashboardFilter{StartTime: start, EndTime: end, Platform: PlatformOpenAI, GroupID: &groupID, QueryMode: OpsQueryModeRaw}, repo.filter)
		})
	}
}

func TestOpsAlertDurationLifecycle(test *testing.T) {
	for _, metric := range []string{"p95_latency_ms", "p99_latency_ms"} {
		test.Run(metric, func(test *testing.T) {
			repo := &opsDurationRepo{rule: &OpsAlertRule{ID: 3, Enabled: true, MetricType: metric, Operator: ">", Threshold: 3000, WindowMinutes: 5, SustainedMinutes: 2}}
			evaluator := NewOpsAlertEvaluatorService(nil, repo, nil, nil, nil, nil)
			samples := int64(1)
			high, normal := 3001, 3000
			observe := func(current *int, fired, resolved int) {
				test.Helper()
				repo.overview = &OpsDashboardOverview{Duration: OpsPercentiles{P95: current, P99: current, SampleCount: &samples, PercentileMethod: "raw_exact"}}
				evaluator.evaluateOnce(time.Minute)
				require.Equal(test, fired, repo.fired)
				require.Equal(test, resolved, repo.resolved)
			}
			observe(&high, 0, 0)
			observe(nil, 0, 0)
			observe(&high, 0, 0)
			observe(&high, 1, 0)
			require.Equal(test, float64(high), *repo.active.MetricValue)
			observe(&high, 1, 0)
			observe(nil, 1, 0)
			observe(&high, 1, 0)
			observe(&normal, 1, 1)
			observe(&normal, 1, 1)
			require.Equal(test, 9, repo.reads)
		})
	}
}

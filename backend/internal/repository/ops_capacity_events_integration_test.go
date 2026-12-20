//go:build integration

package repository

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func createCapacityEventRule(test *testing.T, metric string, sustained int) (*opsRepository, *service.OpsAlertRule) {
	test.Helper()
	ctx := context.Background()
	repo := NewOpsRepository(integrationDB).(*opsRepository)
	rule := &service.OpsAlertRule{
		Name: fmt.Sprintf("private-fixture-%d", time.Now().UnixNano()), Description: "private-fixture",
		Enabled: true, Severity: "warning", MetricType: metric, Operator: "<", Threshold: 2,
		WindowMinutes: 5, SustainedMinutes: sustained, CooldownMinutes: 30,
	}
	if metric == "apikey_balance_exhausted_count" {
		rule.Operator, rule.Threshold = ">=", 1
	}
	rule, err := repo.CreateAlertRule(ctx, rule)
	require.NoError(test, err)
	test.Cleanup(func() {
		_, _ = integrationDB.ExecContext(ctx, "DELETE FROM settings WHERE key=$1", opsCapacityStateKey(rule.ID))
		_, _ = integrationDB.ExecContext(ctx, "DELETE FROM ops_alert_events WHERE rule_id=$1", rule.ID)
		_, _ = integrationDB.ExecContext(ctx, "DELETE FROM ops_alert_rules WHERE id=$1", rule.ID)
	})
	return repo, rule
}

func TestOpsCapacityEventsConcurrentBucketsAndRecovery(test *testing.T) {
	ctx := context.Background()
	repo, rule := createCapacityEventRule(test, "apikey_available_accounts", 2)
	start := time.Date(2025, 3, 10, 12, 0, 0, 0, time.UTC)
	legacy, err := repo.CreateAlertEvent(ctx, &service.OpsAlertEvent{RuleID: rule.ID, Status: "firing", Severity: "warning", Title: "legacy", FiredAt: start.Add(-time.Minute), Dimensions: map[string]any{"group_id": 12}})
	require.NoError(test, err)
	samples := []service.OpsCapacitySample{
		{GroupID: 12, Platform: "openai", Model: "gpt-6-luna", Value: 1, Unavailable: 2},
		{GroupID: 3, Platform: "openai", Model: "gpt-6-luna", Value: 1, Unavailable: 2},
		{GroupID: 3, Platform: "openai", Model: "gpt-6.3-astra", Value: 2},
	}
	parallel := func(minute int) []*service.OpsAlertEvent {
		test.Helper()
		type result struct {
			events []*service.OpsAlertEvent
			err    error
		}
		gate := make(chan struct{})
		results := make(chan result, 2)
		for index := range 2 {
			go func() {
				<-gate
				worker := NewOpsRepository(integrationDB).(*opsRepository)
				at := start.Add(time.Duration(minute)*time.Minute + time.Duration(index)*time.Second)
				events, err := worker.AdvanceOpsCapacityEvents(ctx, rule, samples, at, time.Minute)
				results <- result{events, err}
			}()
		}
		close(gate)
		first, second := <-results, <-results
		require.NoError(test, first.err)
		require.NoError(test, second.err)
		return append(first.events, second.events...)
	}
	require.Empty(test, parallel(0))
	changes := parallel(1)
	require.Len(test, changes, 1)
	first := changes[0]
	require.Equal(test, "firing", first.Status)
	require.Equal(test, "firing", first.Dimensions["kind"])
	require.Equal(test, "ops_capacity_v1", first.Dimensions["source"])
	require.Equal(test, []any{float64(3), float64(12)}, first.Dimensions["group_ids"])
	require.Equal(test, "gpt-6-luna", first.Dimensions["model"])
	require.Equal(test, "capacity", first.Dimensions["cause"])
	require.Equal(test, rule.MetricType, first.Dimensions["metric"])
	require.Equal(test, float64(2), first.Dimensions["unavailable"])
	require.Equal(test, float64(1), first.Dimensions["schema_version"])
	require.Equal(test, float64(1), first.Dimensions["confirmed_gap"])
	require.Equal(test, float64(1), first.Dimensions["value"])
	require.NotEmpty(test, first.Dimensions["transition_id"])
	require.NotContains(test, first.Title+first.Description, "private-fixture")
	require.False(test, first.EmailSent)
	for _, group := range []int64{3, 12, 20} {
		from := start.Add(-time.Minute)
		until := start.Add(2 * time.Minute)
		rows, err := repo.ListAlertEvents(ctx, &service.OpsAlertEventFilter{GroupID: &group, StartTime: &from, EndTime: &until})
		require.NoError(test, err)
		var matched []int64
		for _, row := range rows {
			if row.RuleID == rule.ID {
				matched = append(matched, row.ID)
			}
		}
		require.Equal(test, map[int64][]int64{3: {first.ID}, 12: {first.ID, legacy.ID}, 20: nil}[group], matched)
	}
	require.Empty(test, parallel(2))
	samples[1].Value = 0
	changes = parallel(3)
	require.Len(test, changes, 1)
	upgrade := changes[0]
	require.Equal(test, "escalated", upgrade.Dimensions["kind"])
	require.Equal(test, float64(2), upgrade.Dimensions["confirmed_gap"])
	require.Equal(test, "firing", upgrade.Status)
	require.NotEqual(test, first.ID, upgrade.ID)
	previous, err := repo.GetAlertEventByID(ctx, first.ID)
	require.NoError(test, err)
	require.Equal(test, "resolved", previous.Status)
	require.Equal(test, upgrade.Dimensions["transition_id"], previous.Dimensions["superseded_by_transition"])
	samples[0].Value, samples[1].Unknown = 2, 2
	require.Empty(test, parallel(4))
	samples[1].Value, samples[1].Unknown = 2, 0
	changes = parallel(5)
	require.Len(test, changes, 1)
	recovery := changes[0]
	require.Equal(test, "resolved", recovery.Status)
	require.NotNil(test, recovery.ResolvedAt)
	require.Equal(test, "resolved", recovery.Dimensions["kind"])
	require.Equal(test, float64(0), recovery.Dimensions["confirmed_gap"])
	require.Equal(test, float64(2), recovery.Dimensions["value"])
	require.Greater(test, recovery.ID, upgrade.ID)
	require.Empty(test, parallel(6))
	require.Empty(test, parallel(1))
	end := start.Add(7 * time.Minute)
	readback, err := repo.ListAlertEvents(ctx, &service.OpsAlertEventFilter{Platform: "openai", StartTime: &start, EndTime: &end, Status: "resolved"})
	require.NoError(test, err)
	var observed []string
	for _, event := range readback {
		if event.RuleID == rule.ID {
			observed = append(observed, event.Dimensions["kind"].(string))
		}
	}
	require.Equal(test, []string{"resolved", "escalated", "firing"}, observed)
	untouched, err := repo.GetAlertEventByID(ctx, legacy.ID)
	require.NoError(test, err)
	require.Equal(test, "firing", untouched.Status)
	var updated time.Time
	require.NoError(test, integrationDB.QueryRowContext(ctx, "SELECT updated_at FROM ops_alert_rules WHERE id=$1", rule.ID).Scan(&updated))
	require.True(test, rule.UpdatedAt.Equal(updated))
}

func TestOpsCapacityEventsStaleRuleAndCorruptState(test *testing.T) {
	ctx := context.Background()
	repo, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	start := time.Date(2025, 3, 11, 12, 0, 0, 0, time.UTC)
	samples := []service.OpsCapacitySample{{Platform: "openai", GroupID: 12, Model: "wallet", Value: 1}}
	events, err := repo.AdvanceOpsCapacityEvents(ctx, rule, samples, start, time.Minute)
	require.NoError(test, err)
	require.Len(test, events, 1)
	first := events[0]
	require.Equal(test, float64(12), first.Dimensions["group_id"])
	require.Equal(test, "balance", first.Dimensions["cause"])
	previous := *rule
	require.NoError(test, integrationDB.QueryRowContext(ctx, `UPDATE ops_alert_rules SET updated_at=updated_at+INTERVAL '1 second'
		WHERE id=$1 RETURNING updated_at`, rule.ID).Scan(&rule.UpdatedAt))
	events, err = repo.AdvanceOpsCapacityEvents(ctx, &previous, samples, start.Add(time.Minute), time.Minute)
	require.NoError(test, err)
	require.Empty(test, events)
	unchanged, err := repo.GetAlertEventByID(ctx, first.ID)
	require.NoError(test, err)
	require.Equal(test, "firing", unchanged.Status)
	events, err = repo.AdvanceOpsCapacityEvents(ctx, rule, samples, start.Add(time.Minute), time.Minute)
	require.NoError(test, err)
	require.Len(test, events, 1)
	second := events[0]
	require.NotEqual(test, first.Dimensions["transition_id"], second.Dimensions["transition_id"])
	archived, err := repo.GetAlertEventByID(ctx, first.ID)
	require.NoError(test, err)
	require.Equal(test, "resolved", archived.Status)
	require.NotEmpty(test, archived.Dimensions["superseded_by_rule_version"])
	_, err = integrationDB.ExecContext(ctx, `UPDATE settings SET value='{}' WHERE key=$1`, opsCapacityStateKey(rule.ID))
	require.NoError(test, err)
	samples[0].Value = 0
	for index := range 2 {
		events, err = repo.AdvanceOpsCapacityEvents(ctx, rule, samples, start.Add(time.Duration(index+2)*time.Minute), time.Minute)
		require.Error(test, err)
		require.Empty(test, events)
		_, err = integrationDB.ExecContext(ctx, `DELETE FROM settings WHERE key=$1`, opsCapacityStateKey(rule.ID))
		require.NoError(test, err)
	}
	active, err := repo.GetActiveAlertEvent(ctx, rule.ID)
	require.NoError(test, err)
	require.NotNil(test, active)
	require.Equal(test, second.ID, active.ID)
}

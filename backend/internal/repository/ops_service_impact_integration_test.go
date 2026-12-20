//go:build integration

package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type opsImpactFixture struct {
	repo            *opsRepository
	primary, backup *service.OpsAlertRule
	now             time.Time
}

func newOpsImpactFixture(test *testing.T) opsImpactFixture {
	test.Helper()
	repo, primary := createCapacityEventRule(test, "oauth_available_accounts", 2)
	_, backup := createCapacityEventRule(test, "apikey_available_accounts", 2)
	var now time.Time
	require.NoError(test, integrationDB.QueryRow("SELECT clock_timestamp()").Scan(&now))
	test.Cleanup(func() {
		_, _ = integrationDB.Exec("DELETE FROM settings WHERE key=$1", opsImpactStateKey(primary.ID, backup.ID))
	})
	return opsImpactFixture{repo: repo, primary: primary, backup: backup, now: now.UTC()}
}

func (fixture opsImpactFixture) observe(test *testing.T, observedAt, validUntil time.Time, samples ...service.OpsServiceImpactSample) []*service.OpsAlertEvent {
	test.Helper()
	events, err := fixture.repo.AdvanceOpsServiceImpact(context.Background(), fixture.primary, fixture.backup, samples, observedAt, validUntil, "", time.Time{})
	require.NoError(test, err)
	return events
}

func (fixture opsImpactFixture) failed(test *testing.T, scope string, at time.Time) []*service.OpsAlertEvent {
	test.Helper()
	events, err := fixture.repo.AdvanceOpsServiceImpact(context.Background(), fixture.primary, fixture.backup, nil, time.Time{}, time.Time{}, scope, at)
	require.NoError(test, err)
	return events
}

func (fixture opsImpactFixture) pending(test *testing.T, scope string, at time.Time) bool {
	test.Helper()
	pending, err := fixture.repo.PendingOpsServiceImpact(context.Background(), scope, at)
	require.NoError(test, err)
	return pending
}

func TestOpsServiceImpactPendingCurrentEvidenceOnly(test *testing.T) {
	fixture := newOpsImpactFixture(test)
	ctx := context.Background()
	at := func(second int) time.Time { return fixture.now.Add(time.Duration(second-30) * time.Second) }
	until := fixture.now.Add(time.Minute)
	zero := service.OpsServiceImpactSample{Scope: strings.Repeat("4", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
	unknown := zero
	unknown.State = "unknown"
	require.False(test, fixture.pending(test, zero.Scope, at(0)))
	require.Len(test, fixture.observe(test, at(1), until, zero), 1)
	require.False(test, fixture.pending(test, "", at(2)))
	require.False(test, fixture.pending(test, strings.Repeat("5", 32), at(2)))
	require.False(test, fixture.pending(test, zero.Scope, time.Time{}))
	require.False(test, fixture.pending(test, zero.Scope, at(0)))
	require.False(test, fixture.pending(test, zero.Scope, until))
	require.True(test, fixture.pending(test, zero.Scope, at(1)))
	require.True(test, fixture.pending(test, zero.Scope, at(2)))
	require.Empty(test, fixture.observe(test, at(3), until, unknown))
	require.False(test, fixture.pending(test, zero.Scope, at(4)))
	require.Empty(test, fixture.observe(test, at(5), until, zero))
	require.False(test, fixture.pending(test, zero.Scope, at(4)))
	require.True(test, fixture.pending(test, zero.Scope, at(6)))
	require.Empty(test, fixture.observe(test, at(7), until))
	require.False(test, fixture.pending(test, zero.Scope, at(8)))
	require.Empty(test, fixture.observe(test, at(9), until, zero))
	require.True(test, fixture.pending(test, zero.Scope, at(10)))
	require.NoError(test, integrationDB.QueryRowContext(ctx, `UPDATE ops_alert_rules SET updated_at=updated_at+interval '1 second'
		WHERE id=$1 RETURNING updated_at`, fixture.backup.ID).Scan(&fixture.backup.UpdatedAt))
	require.False(test, fixture.pending(test, zero.Scope, at(10)))
	require.Len(test, fixture.observe(test, at(11), until, zero), 1)
	require.True(test, fixture.pending(test, zero.Scope, at(12)))
	require.Len(test, fixture.failed(test, zero.Scope, at(12)), 1)
	require.False(test, fixture.pending(test, zero.Scope, at(13)))
}

func TestOpsServiceImpactRetireOnlyInactivePairs(test *testing.T) {
	for _, member := range []string{"primary", "backup"} {
		for _, change := range []string{"disabled", "deleted", "metric"} {
			test.Run(member+"/"+change, func(test *testing.T) {
				fixture := newOpsImpactFixture(test)
				ctx := context.Background()
				at := func(second int) time.Time { return fixture.now.Add(time.Duration(second-30) * time.Second) }
				until := fixture.now.Add(time.Minute)
				zero := service.OpsServiceImpactSample{Scope: strings.Repeat("6", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
				manual := zero
				manual.Scope = strings.Repeat("7", 32)
				opened := fixture.observe(test, at(0), until, zero, manual)
				require.Len(test, opened, 2)
				closedAt := at(1)
				require.NoError(test, fixture.repo.UpdateAlertEventStatus(ctx, opened[1].ID, service.OpsAlertStatusManualResolved, &closedAt))
				active := opened[0]
				sibling := fixture
				rule := *fixture.primary
				if member == "backup" {
					_, sibling.backup = createCapacityEventRule(test, fixture.backup.MetricType, 2)
					rule = *fixture.backup
					upgraded := fixture.failed(test, zero.Scope, at(1))
					require.Len(test, upgraded, 1)
					active = upgraded[0]
				} else {
					_, sibling.primary = createCapacityEventRule(test, fixture.primary.MetricType, 2)
				}
				test.Cleanup(func() {
					_, _ = integrationDB.Exec("DELETE FROM settings WHERE key=$1", opsImpactStateKey(sibling.primary.ID, sibling.backup.ID))
				})
				peers := sibling.observe(test, at(2), until, zero)
				require.Len(test, peers, 1)
				legacy, err := fixture.repo.CreateAlertEvent(ctx, &service.OpsAlertEvent{RuleID: fixture.primary.ID, Severity: "warning", Status: "firing", FiredAt: at(2), Dimensions: map[string]any{"source": "ops_capacity_v1"}})
				require.NoError(test, err)
				require.Empty(test, fixture.observe(test, at(3), until))
				require.NoError(test, fixture.repo.RetireInactiveOpsImpact(ctx))
				stillActive, err := fixture.repo.GetAlertEventByID(ctx, active.ID)
				require.NoError(test, err)
				require.Equal(test, "firing", stillActive.Status)
				var count int
				countEvents := `SELECT count(*) FROM ops_alert_events WHERE rule_id=$1`
				require.NoError(test, integrationDB.QueryRowContext(ctx, countEvents, fixture.primary.ID).Scan(&count))
				switch change {
				case "deleted":
					require.NoError(test, fixture.repo.DeleteAlertRule(ctx, rule.ID))
				case "disabled":
					rule.Enabled = false
					_, err = fixture.repo.UpdateAlertRule(ctx, &rule)
					require.NoError(test, err)
				case "metric":
					rule.MetricType = "apikey_balance_exhausted_count"
					_, err = fixture.repo.UpdateAlertRule(ctx, &rule)
					require.NoError(test, err)
				}
				require.NoError(test, fixture.repo.RetireInactiveOpsImpact(ctx))
				require.NoError(test, fixture.repo.RetireInactiveOpsImpact(ctx))
				retired, err := fixture.repo.GetAlertEventByID(ctx, active.ID)
				require.NoError(test, err)
				require.Equal(test, "resolved", retired.Status)
				require.NotNil(test, retired.ResolvedAt)
				require.NotEmpty(test, retired.Dimensions["superseded_by_rule_version"])
				require.NotContains(test, retired.Dimensions, "superseded_by_transition")
				for _, key := range []string{"kind", "stage", "incident_id", "incident_version", "transition_id"} {
					require.Equal(test, active.Dimensions[key], retired.Dimensions[key])
				}
				var after int
				require.NoError(test, integrationDB.QueryRowContext(ctx, countEvents, fixture.primary.ID).Scan(&after))
				require.Equal(test, count, after)
				for _, event := range []*service.OpsAlertEvent{peers[0], legacy, opened[1]} {
					preserved, err := fixture.repo.GetAlertEventByID(ctx, event.ID)
					require.NoError(test, err)
					expected := "firing"
					if event.ID == opened[1].ID {
						expected = service.OpsAlertStatusManualResolved
					}
					require.Equal(test, expected, preserved.Status)
					require.Equal(test, event.Dimensions, preserved.Dimensions)
				}
			})
		}
	}
}

func TestOpsServiceImpactConcurrentLifecycleAndScopes(test *testing.T) {
	fixture := newOpsImpactFixture(test)
	ctx := context.Background()
	first := service.OpsServiceImpactSample{Scope: strings.Repeat("a", 32), GroupID: 12, Model: "gpt-6.3-astra", State: "exhausted"}
	second := first
	second.Scope = strings.Repeat("b", 32)
	start := fixture.now.Add(-30 * time.Second)
	until := start.Add(time.Minute)
	parallel := func(at time.Time, failed string, samples ...service.OpsServiceImpactSample) []*service.OpsAlertEvent {
		test.Helper()
		type result struct {
			events []*service.OpsAlertEvent
			err    error
		}
		observedAt, validUntil, failedAt := at, until, time.Time{}
		if failed != "" {
			observedAt, validUntil, failedAt = time.Time{}, time.Time{}, at
		}
		gate := make(chan struct{})
		results := make(chan result, 2)
		for range 2 {
			go func() {
				<-gate
				worker := NewOpsRepository(integrationDB).(*opsRepository)
				events, err := worker.AdvanceOpsServiceImpact(ctx, fixture.primary, fixture.backup, samples, observedAt, validUntil, failed, failedAt)
				results <- result{events, err}
			}()
		}
		close(gate)
		left, right := <-results, <-results
		require.NoError(test, left.err)
		require.NoError(test, right.err)
		return append(left.events, right.events...)
	}
	check := func(event *service.OpsAlertEvent, kind, stage string, version int) {
		test.Helper()
		require.Equal(test, fixture.primary.ID, event.RuleID)
		require.Equal(test, "ops_service_impact_v2", event.Dimensions["source"])
		require.Equal(test, float64(2), event.Dimensions["schema_version"])
		require.Equal(test, "service_unavailable", event.Dimensions["metric"])
		require.Equal(test, "joint_capacity", event.Dimensions["cause"])
		require.Equal(test, true, event.Dimensions["confirmed"])
		require.Equal(test, "openai", event.Dimensions["platform"])
		require.Equal(test, first.Model, event.Dimensions["model"])
		require.Equal(test, float64(12), event.Dimensions["group_id"])
		require.Equal(test, []any{float64(12)}, event.Dimensions["group_ids"])
		require.Equal(test, kind, event.Dimensions["kind"])
		require.Equal(test, stage, event.Dimensions["stage"])
		require.Equal(test, float64(version), event.Dimensions["incident_version"])
		incidentID := event.Dimensions["incident_id"].(string)
		require.NoError(test, uuid.Validate(incidentID))
		require.Contains(test, event.Title, "该请求范围")
		require.Contains(test, event.Title, "事故 "+incidentID[:8])
		require.Contains(test, event.Description, event.Title)
		require.NotContains(test, event.Title, incidentID)
		require.NotContains(test, event.Description, incidentID)
		ruleVersion := max(fixture.primary.UpdatedAt.UnixMicro(), fixture.backup.UpdatedAt.UnixMicro())
		expected := fmt.Sprintf("%d:service_unavailable:openai:%s:joint_capacity:%d:%s:%d", fixture.primary.ID, first.Model, event.ID, kind, ruleVersion)
		require.Equal(test, expected, event.Dimensions["transition_id"])
		encoded, err := json.Marshal(event)
		require.NoError(test, err)
		for _, forbidden := range []string{"private-fixture", first.Scope, second.Scope, "api_key_id", "account_id", "scope", "user_id"} {
			require.NotContains(test, string(encoded), forbidden)
		}
	}
	require.Empty(test, fixture.failed(test, first.Scope, start))
	opened := parallel(start, "", first, second, first)
	require.Len(test, opened, 2)
	check(opened[0], "firing", "capacity_exhausted", 1)
	check(opened[1], "firing", "capacity_exhausted", 1)
	require.NotEqual(test, opened[0].Dimensions["incident_id"], opened[1].Dimensions["incident_id"])
	require.Empty(test, fixture.failed(test, strings.Repeat("f", 32), start))
	require.Empty(test, fixture.failed(test, first.Scope, start.Add(-time.Nanosecond)))
	upgraded := parallel(start, first.Scope)
	require.Len(test, upgraded, 1)
	check(upgraded[0], "escalated", "user_affected", 2)
	require.Equal(test, opened[0].Dimensions["incident_id"], upgraded[0].Dimensions["incident_id"])
	require.Empty(test, fixture.failed(test, first.Scope, start.Add(time.Second)))
	require.Empty(test, fixture.observe(test, start.Add(2*time.Second), until, first, second))
	first.State = "available"
	recovered := parallel(start.Add(3*time.Second), "", first, second)
	require.Len(test, recovered, 1)
	check(recovered[0], "resolved", "recovered", 3)
	require.Equal(test, "resolved", recovered[0].Status)
	require.Equal(test, opened[0].Dimensions["incident_id"], recovered[0].Dimensions["incident_id"])
	require.Empty(test, fixture.observe(test, start.Add(4*time.Second), until, first, second))
	require.Empty(test, fixture.failed(test, first.Scope, start.Add(5*time.Second)))
	stillOpen, err := fixture.repo.GetAlertEventByID(ctx, opened[1].ID)
	require.NoError(test, err)
	require.Equal(test, "firing", stillOpen.Status)
	closed, err := fixture.repo.GetAlertEventByID(ctx, opened[0].ID)
	require.NoError(test, err)
	require.Equal(test, "resolved", closed.Status)
	require.Equal(test, "firing", closed.Dimensions["kind"])
	require.Equal(test, opened[0].Dimensions["transition_id"], closed.Dimensions["transition_id"])
	first.State = "exhausted"
	reopened := fixture.observe(test, start.Add(6*time.Second), until, first, second)
	require.Len(test, reopened, 1)
	check(reopened[0], "firing", "capacity_exhausted", 1)
	require.NotEqual(test, opened[0].Dimensions["incident_id"], reopened[0].Dimensions["incident_id"])
	require.Empty(test, fixture.failed(test, first.Scope, start.Add(5*time.Second)))
}

func TestOpsServiceImpactClosedEventStopsSuccessors(test *testing.T) {
	for _, status := range []string{service.OpsAlertStatusManualResolved, service.OpsAlertStatusResolved, "deleted"} {
		for _, stage := range []string{"firing", "escalated"} {
			test.Run(stage+"/"+status, func(test *testing.T) {
				fixture := newOpsImpactFixture(test)
				ctx := context.Background()
				at := func(second int) time.Time { return fixture.now.Add(time.Duration(second-30) * time.Second) }
				until := fixture.now.Add(time.Minute)
				zero := service.OpsServiceImpactSample{Scope: strings.Repeat("c", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
				chain := fixture.observe(test, at(0), until, zero)
				require.Len(test, chain, 1)
				if stage == "escalated" {
					chain = append(chain, fixture.failed(test, zero.Scope, at(1))...)
					require.Len(test, chain, 2)
				}
				last := chain[len(chain)-1]
				expected := len(chain)
				closedAt := at(2)
				if status == "deleted" {
					_, err := integrationDB.ExecContext(ctx, "DELETE FROM ops_alert_events WHERE id=$1", last.ID)
					require.NoError(test, err)
					expected--
				} else {
					require.NoError(test, fixture.repo.UpdateAlertEventStatus(ctx, last.ID, status, &closedAt))
				}
				require.False(test, fixture.pending(test, zero.Scope, at(3)))
				require.Empty(test, fixture.failed(test, zero.Scope, at(3)))
				require.Empty(test, fixture.observe(test, at(4), until, zero))
				require.Empty(test, fixture.failed(test, zero.Scope, at(5)))
				if stage == "firing" {
					require.NoError(test, integrationDB.QueryRowContext(ctx, `UPDATE ops_alert_rules SET updated_at=updated_at+interval '1 second'
						WHERE id=$1 RETURNING updated_at`, fixture.primary.ID).Scan(&fixture.primary.UpdatedAt))
				}
				unknown, available := zero, zero
				unknown.State, available.State = "unknown", "available"
				require.Empty(test, fixture.observe(test, at(6), until, unknown))
				require.Empty(test, fixture.observe(test, at(7), until))
				require.Empty(test, fixture.observe(test, at(8), until, zero))
				require.Empty(test, fixture.failed(test, zero.Scope, at(9)))
				require.Empty(test, fixture.observe(test, at(10), until, available))
				require.Empty(test, fixture.observe(test, at(11), until, available))
				var count int
				require.NoError(test, integrationDB.QueryRowContext(ctx, `SELECT count(*) FROM ops_alert_events WHERE rule_id=$1`, fixture.primary.ID).Scan(&count))
				require.Equal(test, expected, count)
				if status != "deleted" {
					preserved, err := fixture.repo.GetAlertEventByID(ctx, last.ID)
					require.NoError(test, err)
					require.Equal(test, status, preserved.Status)
					require.NotNil(test, preserved.ResolvedAt)
					require.True(test, preserved.ResolvedAt.Equal(closedAt))
					require.Equal(test, last.Dimensions, preserved.Dimensions)
				}
				reopened := fixture.observe(test, at(12), until, zero)
				require.Len(test, reopened, 1)
				require.Equal(test, "firing", reopened[0].Dimensions["kind"])
				require.NotEqual(test, last.Dimensions["incident_id"], reopened[0].Dimensions["incident_id"])
			})
		}
	}
}

func TestOpsServiceImpactUnknownMissingExpiredAndOutOfOrder(test *testing.T) {
	fixture := newOpsImpactFixture(test)
	start := fixture.now.Add(-time.Minute)
	until := fixture.now.Add(time.Minute)
	at := func(seconds int) time.Time { return start.Add(time.Duration(seconds) * time.Second) }
	zero := service.OpsServiceImpactSample{Scope: strings.Repeat("2", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
	available, unknown, conflict := zero, zero, zero
	available.State, unknown.State, conflict.GroupID = "available", "unknown", 20
	bad := zero
	bad.Model = "gpt-untrusted-private-identifier"
	require.Empty(test, fixture.observe(test, at(0), until, bad, unknown))
	opened := fixture.observe(test, at(1), until, zero)
	require.Len(test, opened, 1)
	require.Empty(test, fixture.observe(test, at(2), at(3), available))
	require.Empty(test, fixture.failed(test, zero.Scope, at(2)))
	for index, observations := range [][]service.OpsServiceImpactSample{{unknown}, nil, {zero, available}, {conflict}} {
		second := 4 + index*4
		require.Empty(test, fixture.observe(test, at(second), until, zero))
		require.Empty(test, fixture.observe(test, at(second+1), until, observations...))
		require.Empty(test, fixture.observe(test, at(second), until, zero))
		require.Empty(test, fixture.failed(test, zero.Scope, at(second+2)))
	}
	require.Empty(test, fixture.observe(test, at(25), until, zero))
	require.Empty(test, fixture.failed(test, zero.Scope, at(24)))
	require.Empty(test, fixture.failed(test, zero.Scope, until.Add(time.Second)))
	upgrade := fixture.failed(test, zero.Scope, at(30))
	require.Len(test, upgrade, 1)
	require.Equal(test, opened[0].Dimensions["incident_id"], upgrade[0].Dimensions["incident_id"])
	require.Empty(test, fixture.observe(test, at(29), until, available))
	require.Empty(test, fixture.observe(test, at(31), until, unknown))
	require.Empty(test, fixture.observe(test, at(32), at(33), available))
	require.Empty(test, fixture.observe(test, at(33), until, conflict))
	recovery := fixture.observe(test, at(34), until, available)
	require.Len(test, recovery, 1)
	require.Equal(test, "recovered", recovery[0].Dimensions["stage"])
	require.Equal(test, opened[0].Dimensions["incident_id"], recovery[0].Dimensions["incident_id"])
}

func TestOpsServiceImpactExpiredProofAndConcurrentStalePoll(test *testing.T) {
	fixture := newOpsImpactFixture(test)
	ctx := context.Background()
	start := fixture.now.Add(-time.Minute)
	until := fixture.now.Add(time.Minute)
	zero := service.OpsServiceImpactSample{Scope: strings.Repeat("d", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
	opened := fixture.observe(test, start, until, zero)
	require.Len(test, opened, 1)
	_, err := integrationDB.ExecContext(ctx, `UPDATE settings SET value=jsonb_set(value::jsonb,'{valid_until}',
		to_jsonb(clock_timestamp() - interval '1 second'))::text WHERE key=$1`, opsImpactStateKey(fixture.primary.ID, fixture.backup.ID))
	require.NoError(test, err)
	require.False(test, fixture.pending(test, zero.Scope, start.Add(10*time.Second)))
	tryStale := func() {
		test.Helper()
		type result struct {
			events []*service.OpsAlertEvent
			err    error
		}
		gate := make(chan struct{})
		results := make(chan result, 2)
		go func() {
			<-gate
			events, err := fixture.repo.AdvanceOpsServiceImpact(ctx, fixture.primary, fixture.backup, []service.OpsServiceImpactSample{zero}, start, until, "", time.Time{})
			results <- result{events, err}
		}()
		go func() {
			<-gate
			events, err := fixture.repo.AdvanceOpsServiceImpact(ctx, fixture.primary, fixture.backup, nil, time.Time{}, time.Time{}, zero.Scope, start.Add(10*time.Second))
			results <- result{events, err}
		}()
		close(gate)
		for range 2 {
			change := <-results
			require.NoError(test, change.err)
			require.Empty(test, change.events)
		}
		require.Empty(test, fixture.failed(test, zero.Scope, start.Add(11*time.Second)))
	}
	tryStale()
	unknown := zero
	unknown.State = "unknown"
	require.Empty(test, fixture.observe(test, start.Add(time.Second), until, unknown))
	tryStale()
	require.Empty(test, fixture.observe(test, start.Add(2*time.Second), until, zero))
	upgraded := fixture.failed(test, zero.Scope, start.Add(12*time.Second))
	require.Len(test, upgraded, 1)
	require.Equal(test, opened[0].Dimensions["incident_id"], upgraded[0].Dimensions["incident_id"])
	require.Equal(test, "user_affected", upgraded[0].Dimensions["stage"])
}

func TestOpsServiceImpactRuleRevisionAndNoCrossSource(test *testing.T) {
	fixture := newOpsImpactFixture(test)
	ctx := context.Background()
	start := fixture.now.Add(-20 * time.Second)
	until := fixture.now.Add(time.Minute)
	legacy, err := fixture.repo.CreateAlertEvent(ctx, &service.OpsAlertEvent{RuleID: fixture.primary.ID, Severity: "warning", Status: "firing", FiredAt: start, Dimensions: map[string]any{"source": "ops_capacity_v1"}})
	require.NoError(test, err)
	zero := service.OpsServiceImpactSample{Scope: strings.Repeat("f", 32), GroupID: 12, Model: "gpt-6-luna", State: "exhausted"}
	opened := fixture.observe(test, start, until, zero)
	require.Len(test, opened, 1)
	old := *fixture.backup
	require.NoError(test, integrationDB.QueryRowContext(ctx, `UPDATE ops_alert_rules SET updated_at=updated_at+interval '1 second',
		filters='{"group_id":12}' WHERE id=$1 RETURNING updated_at`, old.ID).Scan(&fixture.backup.UpdatedAt))
	changes, err := fixture.repo.AdvanceOpsServiceImpact(ctx, fixture.primary, &old, nil, time.Time{}, time.Time{}, zero.Scope, start.Add(time.Second))
	require.NoError(test, err)
	require.Empty(test, changes)
	require.Empty(test, fixture.failed(test, zero.Scope, start.Add(time.Second)))
	other := zero
	other.GroupID, other.Scope = 20, strings.Repeat("e", 32)
	revised := fixture.observe(test, start.Add(2*time.Second), until, zero, other)
	require.Len(test, revised, 1)
	require.NotEqual(test, opened[0].Dimensions["incident_id"], revised[0].Dimensions["incident_id"])
	require.Empty(test, fixture.failed(test, other.Scope, start.Add(3*time.Second)))
	_, err = integrationDB.ExecContext(ctx, `UPDATE ops_alert_rules SET enabled=false WHERE id=$1`, fixture.primary.ID)
	require.NoError(test, err)
	require.Empty(test, fixture.failed(test, zero.Scope, start.Add(3*time.Second)))
	untouched, err := fixture.repo.GetAlertEventByID(ctx, legacy.ID)
	require.NoError(test, err)
	require.Equal(test, "firing", untouched.Status)
	require.NotContains(test, untouched.Dimensions, "superseded_by_transition")
}

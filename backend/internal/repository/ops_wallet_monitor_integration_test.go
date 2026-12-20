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

func walletOpsChange(incident string, version int, kind, stage, cause string, at time.Time) service.WalletMonitorChange {
	change := service.WalletMonitorChange{Scope: strings.Repeat("a", 64), Event: &service.WalletRiskEvent{
		IncidentID: incident, IncidentVersion: version, Kind: kind, Stage: stage, Cause: cause,
	}}
	change.State.ObservedAt = at
	return change
}

func writeWalletOps(ctx context.Context, change service.WalletMonitorChange) error {
	tx, err := integrationDB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := insertWalletMonitorEvent(ctx, tx, change); err != nil {
		return err
	}
	return tx.Commit()
}

func readWalletOps(test *testing.T, ruleID int64) []*service.OpsAlertEvent {
	test.Helper()
	rows, err := integrationDB.QueryContext(test.Context(), `SELECT id,rule_id,severity,status,title,COALESCE(description,''),
		metric_value,threshold_value,dimensions,fired_at,resolved_at,email_sent,created_at
		FROM ops_alert_events WHERE rule_id=$1 AND dimensions->>'source'='ops_wallet_monitor_v1' ORDER BY id`, ruleID)
	require.NoError(test, err)
	defer rows.Close()
	var events []*service.OpsAlertEvent
	for rows.Next() {
		event, err := scanOpsAlertEvent(rows)
		require.NoError(test, err)
		events = append(events, event)
	}
	require.NoError(test, rows.Err())
	return events
}

func TestWalletMonitorOpsLifecycleAndInventoryIsolation(test *testing.T) {
	ctx := test.Context()
	repo, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	rule.NotifyEmail = true
	rule.Filters = map[string]any{"platform": "openai"}
	rule, err := repo.UpdateAlertRule(ctx, rule)
	require.NoError(test, err)
	start := time.Now().UTC().Truncate(time.Minute).Add(-5 * time.Minute)
	samples := []service.OpsCapacitySample{{Platform: "openai", GroupID: 12, Model: "wallet", Value: 1}}
	inventory, err := repo.AdvanceOpsCapacityEvents(ctx, rule, samples, start, time.Minute)
	require.NoError(test, err)
	require.Len(test, inventory, 1)
	incident := uuid.NewString()
	opened := walletOpsChange(incident, 1, "firing", "warning", "amount", start.Add(time.Second))
	upgraded := walletOpsChange(incident, 2, "escalated", "urgent", "both", start.Add(2*time.Second))
	recovered := walletOpsChange(incident, 3, "resolved", "recovered", "both", start.Add(3*time.Second))
	for _, change := range []service.WalletMonitorChange{opened, opened, upgraded, upgraded, recovered, recovered, opened} {
		require.NoError(test, writeWalletOps(ctx, change))
	}
	events := readWalletOps(test, rule.ID)
	require.Len(test, events, 3)
	for index, expected := range []service.WalletMonitorChange{opened, upgraded, recovered} {
		event := events[index]
		require.Equal(test, "resolved", event.Status)
		require.NotNil(test, event.ResolvedAt)
		require.True(test, event.FiredAt.Equal(expected.State.ObservedAt))
		require.False(test, event.EmailSent)
		require.Nil(test, event.MetricValue)
		require.Nil(test, event.ThresholdValue)
		require.Empty(test, event.Description)
		require.Contains(test, event.Title, incident[:8])
		require.NotContains(test, event.Title, incident)
		fields := map[string]any{
			"source": "ops_wallet_monitor_v1", "schema_version": float64(1), "metric": "wallet_risk",
			"incident_id": incident, "incident_version": float64(index + 1),
			"transition_id": fmt.Sprintf("ops_wallet_monitor_v1:%s:%d", incident, index+1),
			"kind":          expected.Event.Kind, "stage": expected.Event.Stage, "cause": expected.Event.Cause,
		}
		if index < 2 {
			fields["superseded_by_transition"] = events[index+1].Dimensions["transition_id"]
		}
		require.Equal(test, fields, event.Dimensions)
		encoded, err := json.Marshal(event)
		require.NoError(test, err)
		for _, forbidden := range []string{opened.Scope, "private-fixture", "apikey_balance_exhausted_count", "account_id", "user_id", "api_key", "scope"} {
			require.NotContains(test, string(encoded), forbidden)
		}
	}
	unchanged, err := repo.GetAlertEventByID(ctx, inventory[0].ID)
	require.NoError(test, err)
	require.Equal(test, "firing", unchanged.Status)
	require.Equal(test, inventory[0].Dimensions, unchanged.Dimensions)
	urgent := walletOpsChange(uuid.NewString(), 1, "firing", "urgent", "time", start.Add(5*time.Second))
	require.NoError(test, writeWalletOps(ctx, urgent))
	samples[0].Value = 0
	resolved, err := repo.AdvanceOpsCapacityEvents(ctx, rule, samples, start.Add(time.Minute), time.Minute)
	require.NoError(test, err)
	require.Len(test, resolved, 1)
	require.Equal(test, "ops_capacity_v1", resolved[0].Dimensions["source"])
	require.Equal(test, "resolved", resolved[0].Status)
	events = readWalletOps(test, rule.ID)
	require.Len(test, events, 4)
	require.Equal(test, "firing", events[3].Status)
	require.Equal(test, "urgent", events[3].Dimensions["stage"])
	require.NoError(test, writeWalletOps(ctx, walletOpsChange(urgent.Event.IncidentID, 2, "resolved", "recovered", "time", start.Add(2*time.Minute))))
	require.Len(test, readWalletOps(test, rule.ID), 5)
}

func TestWalletMonitorOpsRequiresUniqueAuthorizedRule(test *testing.T) {
	ctx := test.Context()
	change := walletOpsChange(uuid.NewString(), 1, "firing", "urgent", "time", time.Now().UTC())
	require.NoError(test, writeWalletOps(ctx, change))
	repo, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	for _, filters := range []map[string]any{{"platform": "anthropic"}, {"group_id": 12}, {"region": "private-fixture"}, {"unknown": true}} {
		rule.Filters = filters
		_, err := repo.UpdateAlertRule(ctx, rule)
		require.NoError(test, err)
		require.NoError(test, writeWalletOps(ctx, change))
		require.Empty(test, readWalletOps(test, rule.ID))
	}
	rule.Filters, rule.Enabled = nil, false
	_, err := repo.UpdateAlertRule(ctx, rule)
	require.NoError(test, err)
	require.NoError(test, writeWalletOps(ctx, change))
	require.Empty(test, readWalletOps(test, rule.ID))
	rule.Enabled = true
	_, err = repo.UpdateAlertRule(ctx, rule)
	require.NoError(test, err)
	_, other := createCapacityEventRule(test, rule.MetricType, 1)
	require.NoError(test, writeWalletOps(ctx, change))
	require.Empty(test, readWalletOps(test, rule.ID))
	require.Empty(test, readWalletOps(test, other.ID))
	require.NoError(test, repo.DeleteAlertRule(ctx, other.ID))
	require.NoError(test, writeWalletOps(ctx, change))
	require.Len(test, readWalletOps(test, rule.ID), 1)
}

func TestWalletMonitorOpsManualClosureAndValidation(test *testing.T) {
	ctx := test.Context()
	repo, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	now := time.Now().UTC().Truncate(time.Second)
	incident := uuid.NewString()
	opened := walletOpsChange(incident, 1, "firing", "warning", "amount", now)
	upgraded := walletOpsChange(incident, 2, "escalated", "urgent", "time", now.Add(time.Second))
	recovered := walletOpsChange(incident, 2, "resolved", "recovered", "amount", now.Add(2*time.Second))
	for _, invalid := range []service.WalletMonitorChange{
		{}, upgraded, recovered,
		walletOpsChange("private-fixture", 1, "firing", "urgent", "amount", now),
		walletOpsChange(incident, 1, "firing", "urgent", "private-fixture", now),
		walletOpsChange(incident, 1, "firing", "private-fixture", "time", now),
		walletOpsChange(incident, 1, "private-fixture", "urgent", "time", now),
		walletOpsChange(incident, 2, "firing", "urgent", "time", now),
		walletOpsChange(incident, 1, "firing", "urgent", "time", time.Time{}),
	} {
		require.NoError(test, writeWalletOps(ctx, invalid))
	}
	require.Empty(test, readWalletOps(test, rule.ID))
	require.NoError(test, writeWalletOps(ctx, opened))
	require.NoError(test, writeWalletOps(ctx, walletOpsChange(incident, 2, "escalated", "urgent", "time", now.Add(-time.Second))))
	require.NoError(test, writeWalletOps(ctx, walletOpsChange(incident, 3, "resolved", "recovered", "time", now.Add(time.Second))))
	events := readWalletOps(test, rule.ID)
	require.Len(test, events, 1)
	require.NoError(test, repo.UpdateAlertEventStatus(ctx, events[0].ID, service.OpsAlertStatusManualResolved, &now))
	for _, replay := range []service.WalletMonitorChange{opened, upgraded, recovered} {
		require.NoError(test, writeWalletOps(ctx, replay))
	}
	closed := readWalletOps(test, rule.ID)
	require.Len(test, closed, 1)
	require.Equal(test, service.OpsAlertStatusManualResolved, closed[0].Status)
	require.Equal(test, events[0].Dimensions, closed[0].Dimensions)
}

func TestWalletMonitorOpsConcurrentTransitionsAndRollback(test *testing.T) {
	ctx := test.Context()
	_, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	now := time.Now().UTC().Truncate(time.Second)
	incident := uuid.NewString()
	opened := walletOpsChange(incident, 1, "firing", "warning", "amount", now)
	upgraded := walletOpsChange(incident, 2, "escalated", "urgent", "both", now.Add(time.Second))
	concurrent := func(change service.WalletMonitorChange) {
		test.Helper()
		gate := make(chan struct{})
		results := make(chan error, 2)
		for range 2 {
			go func() {
				<-gate
				results <- writeWalletOps(ctx, change)
			}()
		}
		close(gate)
		for range 2 {
			require.NoError(test, <-results)
		}
	}
	concurrent(opened)
	require.Len(test, readWalletOps(test, rule.ID), 1)
	tx, err := integrationDB.BeginTx(ctx, nil)
	require.NoError(test, err)
	defer tx.Rollback()
	require.NoError(test, insertWalletMonitorEvent(ctx, tx, upgraded))
	require.NoError(test, tx.Rollback())
	original := readWalletOps(test, rule.ID)
	require.Len(test, original, 1)
	require.Equal(test, "firing", original[0].Status)
	require.NotContains(test, original[0].Dimensions, "superseded_by_transition")
	concurrent(upgraded)
	concurrent(walletOpsChange(incident, 3, "resolved", "recovered", "both", now.Add(2*time.Second)))
	require.Len(test, readWalletOps(test, rule.ID), 3)
}

func TestWalletMonitorOpsPostgresToInMemoryQQ(test *testing.T) {
	ctx := test.Context()
	accounts, first, second, _ := newWalletMonitorRepoFixture(test)
	ops, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	start := time.Now().UTC().Truncate(time.Second).Add(-15 * time.Minute)
	type notice struct {
		Source        string `json:"source"`
		SchemaVersion int    `json:"schema_version"`
		Metric        string `json:"metric"`
		TransitionID  string `json:"transition_id"`
		service.WalletRiskEvent
	}
	latest := make(map[string]int)
	receipts := make(map[string]string)
	var delivered []notice
	receive := func(payload []byte) bool {
		var message notice
		if json.Unmarshal(payload, &message) != nil || message.Source != "ops_wallet_monitor_v1" || message.SchemaVersion != 1 ||
			message.Metric != "wallet_risk" || walletMonitorEventTitle(&message.WalletRiskEvent) == "" ||
			message.TransitionID != fmt.Sprintf("%s:%s:%d", message.Source, message.IncidentID, message.IncidentVersion) ||
			message.IncidentVersion <= latest[message.IncidentID] || receipts[message.TransitionID] != "" {
			return false
		}
		latest[message.IncidentID], receipts[message.TransitionID] = message.IncidentVersion, "pending"
		delivered = append(delivered, message)
		return true
	}
	confirm := func(transitionID string) bool {
		if receipts[transitionID] != "pending" {
			return false
		}
		receipts[transitionID] = "confirmed"
		return true
	}
	poll := func(expectedRows int) []byte {
		test.Helper()
		filter := &service.OpsAlertEventFilter{Limit: 1, StartTime: &start}
		var payload []byte
		var seen int
		for {
			page, err := ops.ListAlertEvents(ctx, filter)
			require.NoError(test, err)
			if len(page) == 0 {
				break
			}
			record := page[0]
			filter.BeforeFiredAt, filter.BeforeID = &record.FiredAt, &record.ID
			if record.RuleID != rule.ID || record.Dimensions["source"] != "ops_wallet_monitor_v1" {
				continue
			}
			seen++
			require.False(test, record.EmailSent)
			if record.Dimensions["superseded_by_transition"] != nil {
				require.Equal(test, "resolved", record.Status)
				continue
			}
			require.Nil(test, payload)
			fields := make(map[string]any)
			for _, field := range []string{"source", "schema_version", "metric", "transition_id", "incident_id", "incident_version", "kind", "stage", "cause"} {
				fields[field] = record.Dimensions[field]
			}
			payload, err = json.Marshal(fields)
			require.NoError(test, err)
		}
		require.Equal(test, expectedRows, seen)
		return payload
	}
	var incident string
	var priorPage []byte
	for index, sample := range []struct {
		amount      float64
		kind, stage string
	}{{10, "firing", "warning"}, {3, "escalated", "urgent"}, {11, "resolved", "recovered"}} {
		version := index + 1
		observed := time.Now().UTC().Truncate(time.Microsecond)
		snapshot := recoveryBalanceSnapshot()
		snapshot.LastAttemptAt, snapshot.Balance.LastAttemptAt, snapshot.Balance.ReceivedAt = observed, observed, &observed
		snapshot.Balance.Data["wallet_balance"], snapshot.Balance.Data["remaining"] = sample.amount, sample.amount
		change := walletMonitorRepoChange(test, accounts, first, second, int64(version), snapshot)
		states, err := accounts.LoadWalletMonitorStates(ctx, []string{change.Scope})
		require.NoError(test, err)
		prior := states[change.Scope]
		require.Equal(test, change.PreviousVersion, prior.Version)
		change.State.Risk, change.Event = service.AdvanceWalletRisk(prior.Risk, service.WalletRiskSample{At: observed, Valid: true, Unit: "USD", Amount: sample.amount})
		require.NotNil(test, change.Event)
		if index == 0 {
			incident = change.Event.IncidentID
		}
		applied, err := accounts.SaveWalletMonitor(ctx, change)
		require.NoError(test, err)
		require.True(test, applied)
		applied, err = accounts.SaveWalletMonitor(ctx, change)
		require.NoError(test, err)
		require.False(test, applied)
		payload := poll(version)
		transition := fmt.Sprintf("ops_wallet_monitor_v1:%s:%d", incident, version)
		expected := notice{Source: "ops_wallet_monitor_v1", SchemaVersion: 1, Metric: "wallet_risk", TransitionID: transition,
			WalletRiskEvent: service.WalletRiskEvent{IncidentID: incident, IncidentVersion: version, Kind: sample.kind, Stage: sample.stage, Cause: "amount"}}
		encoded, err := json.Marshal(expected)
		require.NoError(test, err)
		require.JSONEq(test, string(encoded), string(payload))
		obsolete := expected
		obsolete.SchemaVersion = 0
		oldSchema, err := json.Marshal(obsolete)
		require.NoError(test, err)
		require.False(test, receive(oldSchema))
		require.True(test, receive(payload))
		require.False(test, receive(poll(version)))
		if priorPage != nil {
			require.False(test, receive(priorPage))
		}
		require.False(test, confirm("unrelated"))
		require.Equal(test, "pending", receipts[transition])
		require.True(test, confirm(transition))
		require.False(test, confirm(transition))
		require.Equal(test, "confirmed", receipts[transition])
		require.False(test, receive(poll(version)))
		require.Len(test, delivered, version)
		require.Equal(test, expected, delivered[index])
		priorPage = payload
	}
	require.Len(test, receipts, 3)
}

func walletOpsReconcileFixture(test *testing.T) (*service.OpsAlertRule, func(bool), func(float64, string) service.WalletRiskState) {
	test.Helper()
	ctx := test.Context()
	accounts, first, second, _ := newWalletMonitorRepoFixture(test)
	ops, rule := createCapacityEventRule(test, "apikey_balance_exhausted_count", 1)
	enable := func(enabled bool) {
		test.Helper()
		rule.Enabled = enabled
		_, err := ops.UpdateAlertRule(ctx, rule)
		require.NoError(test, err)
	}
	var prior service.WalletMonitorState
	observe := func(amount float64, evidence string) service.WalletRiskState {
		test.Helper()
		snapshot := recoveryBalanceSnapshot()
		observed := snapshot.LastAttemptAt
		snapshot.Balance.Data["wallet_balance"], snapshot.Balance.Data["remaining"] = amount, amount
		change := walletMonitorRepoChange(test, accounts, first, second, prior.Version+1, snapshot)
		sample := service.WalletRiskSample{At: observed, Unit: "USD", Valid: true, Amount: amount}
		switch evidence {
		case "unknown":
			sample.Valid = false
			change.Balance.Status, change.Balance.LastError = service.UpstreamBillingProbeStatusFailed, "http_error"
		case "expired":
			change.Balance.FreshUntil = &observed
		case "spend":
			spend := 1.0
			sample.SpendSince = observed.Add(-time.Hour)
			if prior.Version != 0 {
				spend, sample.SpendSince = 1e-12, prior.ObservedAt
			}
			sample.Spend = &spend
		}
		change.State.Risk, change.Event = service.AdvanceWalletRisk(prior.Risk, sample)
		applied, err := accounts.SaveWalletMonitor(ctx, change)
		require.NoError(test, err)
		require.True(test, applied)
		states, err := accounts.LoadWalletMonitorStates(ctx, []string{change.Scope})
		require.NoError(test, err)
		prior = states[change.Scope]
		require.Equal(test, change.State.Version, prior.Version)
		return prior.Risk
	}
	return rule, enable, observe
}

func TestWalletMonitorOpsReconcileCurrentStageAfterRuleGap(test *testing.T) {
	rule, enable, observe := walletOpsReconcileFixture(test)
	enable(false)
	require.Nil(test, observe(10, "").Recorded)
	require.Nil(test, observe(3, "").Recorded)
	enable(true)
	require.Nil(test, observe(3, "unknown").Recorded)
	require.Nil(test, observe(3, "expired").Recorded)
	require.Empty(test, readWalletOps(test, rule.ID))
	current := observe(8, "")
	require.Equal(test, "urgent", current.Stage)
	require.Equal(test, "warning", current.CurrentStage)
	require.NotNil(test, current.Recorded)
	require.Equal(test, "warning", current.Recorded.Stage)
	require.Equal(test, 1, current.Recorded.IncidentVersion)
	enable(false)
	require.Equal(test, current.Recorded, observe(3, "").Recorded)
	enable(true)
	require.Equal(test, current.Recorded, observe(7, "").Recorded)
	require.Len(test, readWalletOps(test, rule.ID), 1)
	upgraded := observe(3, "")
	require.NotNil(test, upgraded.Recorded)
	require.Equal(test, "escalated", upgraded.Recorded.Kind)
	require.Equal(test, 2, upgraded.Recorded.IncidentVersion)
	require.Equal(test, upgraded.Recorded, observe(3, "").Recorded)
	enable(false)
	require.Equal(test, upgraded.Recorded, observe(11, "").Recorded)
	enable(true)
	require.Equal(test, upgraded.Recorded, observe(11, "unknown").Recorded)
	require.Equal(test, upgraded.Recorded, observe(11, "expired").Recorded)
	require.Len(test, readWalletOps(test, rule.ID), 2)
	require.Nil(test, observe(11, "").Recorded)
	require.Nil(test, observe(11, "").Recorded)
	rows := readWalletOps(test, rule.ID)
	require.Len(test, rows, 3)
	for index, stage := range []string{"warning", "urgent", "recovered"} {
		require.Equal(test, current.IncidentID, rows[index].Dimensions["incident_id"])
		require.Equal(test, float64(index+1), rows[index].Dimensions["incident_version"])
		require.Equal(test, stage, rows[index].Dimensions["stage"])
	}
}

func TestWalletMonitorOpsReconcileNoReplayOrManualRevival(test *testing.T) {
	rule, enable, observe := walletOpsReconcileFixture(test)
	ctx := test.Context()
	ops, duplicate := createCapacityEventRule(test, rule.MetricType, 1)
	require.Nil(test, observe(3, "").Recorded)
	require.Nil(test, observe(11, "").Recorded)
	require.NoError(test, ops.DeleteAlertRule(ctx, duplicate.ID))
	require.Nil(test, observe(11, "").Recorded)
	require.Empty(test, readWalletOps(test, rule.ID))
	first := observe(9, "")
	require.NotNil(test, first.Recorded)
	enable(false)
	observe(11, "")
	second := observe(3, "")
	require.NotEqual(test, first.IncidentID, second.IncidentID)
	enable(true)
	observe(8, "")
	rows := readWalletOps(test, rule.ID)
	require.Len(test, rows, 2)
	require.Equal(test, "resolved", rows[0].Status)
	require.Equal(test, rows[1].Dimensions["transition_id"], rows[0].Dimensions["superseded_by_transition"])
	require.Equal(test, second.IncidentID, rows[1].Dimensions["incident_id"])
	require.Equal(test, "warning", rows[1].Dimensions["stage"])
	closedAt := time.Now().UTC()
	require.NoError(test, ops.UpdateAlertEventStatus(ctx, rows[1].ID, service.OpsAlertStatusManualResolved, &closedAt))
	enable(false)
	observe(3, "")
	enable(true)
	observe(3, "")
	require.Nil(test, observe(11, "").Recorded)
	rows = readWalletOps(test, rule.ID)
	require.Len(test, rows, 2)
	require.Equal(test, service.OpsAlertStatusManualResolved, rows[1].Status)
	require.NotContains(test, rows[1].Dimensions, "superseded_by_transition")
	third := observe(3, "")
	require.NotNil(test, third.Recorded)
	require.NotEqual(test, second.IncidentID, third.Recorded.IncidentID)
	require.Len(test, readWalletOps(test, rule.ID), 3)
}

func TestWalletMonitorOpsReconcileTimeRecoveryRequiresCurrentForecast(test *testing.T) {
	rule, enable, observe := walletOpsReconcileFixture(test)
	opened := observe(12, "spend")
	require.NotNil(test, opened.Recorded)
	require.Equal(test, "time", opened.Recorded.Cause)
	enable(false)
	resolved := observe(11.999999999999, "spend")
	require.False(test, resolved.Fast())
	require.Equal(test, opened.Recorded, resolved.Recorded)
	enable(true)
	require.Equal(test, opened.Recorded, observe(12, "").Recorded)
	require.Len(test, readWalletOps(test, rule.ID), 1)
	require.Nil(test, observe(11.999999999999, "spend").Recorded)
	rows := readWalletOps(test, rule.ID)
	require.Len(test, rows, 2)
	require.Equal(test, "recovered", rows[1].Dimensions["stage"])
	require.Equal(test, "time", rows[1].Dimensions["cause"])
}

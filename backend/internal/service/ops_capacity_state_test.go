package service

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestOpsCapacityStateGroupsEscalatesAndRecoversOnce(test *testing.T) {
	rule := &OpsAlertRule{ID: 9, MetricType: "oauth_available_accounts", Enabled: true, Operator: "<", Threshold: 3, SustainedMinutes: 2, CooldownMinutes: 30}
	start := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	var state OpsCapacityState
	step := func(minute int, samples ...OpsCapacitySample) []OpsCapacityTransition {
		test.Helper()
		at := start.Add(time.Duration(minute) * time.Minute)
		next, events := AdvanceOpsCapacity(rule, state, samples, at, time.Minute)
		slices.Reverse(samples)
		repeated, replayEvents := AdvanceOpsCapacity(rule, state, samples, at, time.Minute)
		require.Equal(test, events, replayEvents)
		require.Equal(test, next, repeated)
		encoded, err := json.Marshal(next)
		require.NoError(test, err)
		state = OpsCapacityState{}
		require.NoError(test, json.Unmarshal(encoded, &state))
		return events
	}
	first := OpsCapacitySample{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6.3-astra", Value: 2, Cause: "capacity"}
	second, third := first, first
	second.GroupID = 3
	third.GroupID = 20
	require.Empty(test, step(0, first, second))
	require.Empty(test, step(0, first, second))
	events := step(1, first, second, first)
	require.Len(test, events, 1)
	require.Equal(test, "firing", events[0].Kind)
	require.Equal(test, []int64{3, 12}, events[0].GroupIDs)
	require.Equal(test, 2, events[0].Value)
	require.NotEmpty(test, events[0].ID)
	require.Contains(test, events[0].Summary(), "OAuth 可用 2")
	firstID := events[0].ID
	require.Empty(test, step(2, first, second, third))
	events = step(3, first, second, third)
	require.Len(test, events, 1)
	require.Equal(test, "escalated", events[0].Kind)
	require.Equal(test, []int64{3, 12, 20}, events[0].GroupIDs)
	require.NotEqual(test, firstID, events[0].ID)
	first.Value = 0
	events = step(4, first, second, third)
	require.Len(test, events, 1)
	require.Equal(test, "escalated", events[0].Kind)
	require.Zero(test, events[0].Value)
	first.Value, third.Value = 3, 4
	require.Empty(test, step(5, first, second, third))
	first.Value, third.Value = 0, 1
	require.Empty(test, step(6, first, second, third))
	require.Empty(test, step(7, first, second, third))
	first.Value, second.Value, third.Value = 4, 3, 3
	require.Empty(test, step(8, first, second))
	require.Empty(test, step(9))
	events = step(10, first, second, third)
	require.Len(test, events, 1)
	require.Equal(test, "resolved", events[0].Kind)
	require.Equal(test, []int64{3, 12, 20}, events[0].GroupIDs)
	require.Empty(test, step(11, first, second, third))
	first.Value = 1
	require.Empty(test, step(12, first))
	require.Empty(test, step(13, first))
	require.Empty(test, step(33, first))
	events = step(34, first)
	require.Len(test, events, 1)
	require.Equal(test, "firing", events[0].Kind)
	require.NotEqual(test, firstID, events[0].ID)
}

func TestOpsCapacityStateUnknownIsNotZeroOrRecovery(test *testing.T) {
	rule := &OpsAlertRule{ID: 10, MetricType: "apikey_available_accounts", Enabled: true, Operator: "<", Threshold: 2}
	sample := OpsCapacitySample{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6-luna", Cause: "capacity"}
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	var state OpsCapacityState
	for index, observation := range []struct {
		confirmed, unknown int
		want               string
	}{
		{0, 2, ""},
		{1, 1, ""},
		{1, 0, "firing"},
		{0, 1, ""},
		{0, 0, "escalated"},
		{0, 3, ""},
		{2, 1, "resolved"},
		{2, 0, ""},
	} {
		sample.Value, sample.Unknown = observation.confirmed, observation.unknown
		var events []OpsCapacityTransition
		state, events = AdvanceOpsCapacity(rule, state, []OpsCapacitySample{sample}, now.Add(time.Duration(index)*time.Minute), time.Minute)
		if observation.want == "" {
			require.Empty(test, events, "step %d", index)
			continue
		}
		require.Len(test, events, 1, "step %d", index)
		require.Equal(test, observation.want, events[0].Kind)
		require.Equal(test, observation.confirmed, events[0].Value)
		require.Equal(test, observation.unknown, events[0].Unknown)
	}
}

func TestOpsCapacityStateBalanceDedupAndFreshRecovery(test *testing.T) {
	rule := &OpsAlertRule{ID: 11, MetricType: "apikey_balance_exhausted_count", Enabled: true, Operator: ">=", Threshold: 1}
	start := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	first := OpsCapacitySample{GroupID: 3, Platform: PlatformOpenAI, Model: "wallet", Cause: "balance", Value: 1, Unknown: 2}
	second := first
	second.GroupID = 12
	state, changes := AdvanceOpsCapacity(rule, OpsCapacityState{}, []OpsCapacitySample{first, second}, start, time.Minute)
	require.Len(test, changes, 1)
	require.Equal(test, []int64{3, 12}, changes[0].GroupIDs)
	require.Equal(test, 1, changes[0].Value)
	first.Value = 2
	state, changes = AdvanceOpsCapacity(rule, state, []OpsCapacitySample{first, second}, start.Add(time.Minute), time.Minute)
	require.Len(test, changes, 1)
	require.Equal(test, "escalated", changes[0].Kind)
	first.Value, second.Value, second.Unknown = 0, 0, 0
	state, changes = AdvanceOpsCapacity(rule, state, []OpsCapacitySample{first, second}, start.Add(2*time.Minute), time.Minute)
	require.Empty(test, changes)
	first.Unknown = 0
	state, changes = AdvanceOpsCapacity(rule, state, []OpsCapacitySample{first, second}, start.Add(3*time.Minute), time.Minute)
	require.Len(test, changes, 1)
	require.Equal(test, "resolved", changes[0].Kind)
	_, changes = AdvanceOpsCapacity(rule, state, []OpsCapacitySample{first, second}, start.Add(4*time.Minute), time.Minute)
	require.Empty(test, changes)
}

func TestOpsCapacityStateScopeAndSanitization(test *testing.T) {
	rule := &OpsAlertRule{ID: 10, Name: "private-rule-name", MetricType: "apikey_available_accounts", Enabled: true, Operator: "<", Threshold: 2, Filters: map[string]any{"group_id": int64(12)}}
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	readings := []OpsCapacitySample{
		{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6.3-astra", Value: 2},
		{GroupID: 3, Platform: PlatformOpenAI, Model: "gpt-6.3-astra"},
		{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6-luna", Value: 1},
		{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6-luna", Value: 0, Unavailable: 3},
		{GroupID: 12, Platform: PlatformOpenAI, Model: "sk-private"},
		{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6\nprivate"},
		{GroupID: 12, Platform: PlatformOpenAI, Model: "gpt-6", Cause: "private"},
		{GroupID: 12, Platform: "private", Model: "gpt-6"},
	}
	state, events := AdvanceOpsCapacity(rule, OpsCapacityState{}, readings, now, time.Minute)
	require.Len(test, events, 1)
	require.Equal(test, "gpt-6-luna", events[0].Model)
	require.Equal(test, []int64{12}, events[0].GroupIDs)
	require.Equal(test, 0, events[0].Value)
	require.Equal(test, 3, events[0].Unavailable)
	encoded, err := json.Marshal([]any{state, events, events[0].Summary()})
	require.NoError(test, err)
	require.NotContains(test, string(encoded), "private")
	rule.Enabled = false
	_, events = AdvanceOpsCapacity(rule, OpsCapacityState{}, readings, now, time.Minute)
	require.Empty(test, events)
}

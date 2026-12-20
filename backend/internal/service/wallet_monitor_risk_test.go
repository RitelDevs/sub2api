package service

import (
	"encoding/json"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func walletRiskReading(minute int, amount float64, unit string) WalletRiskSample {
	return WalletRiskSample{At: time.Date(2026, 12, 20, 0, minute, 0, 0, time.UTC), Amount: amount, Unit: unit, Valid: true}
}

func walletRiskWithSpend(sample WalletRiskSample, spent float64, duration time.Duration) WalletRiskSample {
	sample.Spend, sample.SpendSince = &spent, sample.At.Add(-duration)
	return sample
}

func walletRiskRestart(test *testing.T, state WalletRiskState) WalletRiskState {
	test.Helper()
	encoded, err := json.Marshal(state)
	require.NoError(test, err)
	var resumed WalletRiskState
	require.NoError(test, json.Unmarshal(encoded, &resumed))
	require.Equal(test, state, resumed)
	return resumed
}

func TestWalletMonitorRiskLevels(test *testing.T) {
	for _, scenario := range []struct {
		name         string
		sample       WalletRiskSample
		stage, cause string
	}{
		{"above ten", walletRiskReading(0, math.Nextafter(10, 11), "USD"), "", ""},
		{"ten", walletRiskReading(0, 10, "USD"), "warning", "amount"},
		{"above three", walletRiskReading(0, math.Nextafter(3, 4), "USD"), "warning", "amount"},
		{"three", walletRiskReading(0, 3, "USD"), "urgent", "amount"},
		{"zero", walletRiskReading(0, 0, "USD"), "urgent", "amount"},
		{"verified debt", walletRiskReading(0, -1, "USD"), "urgent", "amount"},
		{"unverified negative", WalletRiskSample{At: walletRiskReading(0, 0, "USD").At, Amount: -1, Unit: "USD"}, "", ""},
		{"not dollars", walletRiskReading(0, 1, "CNY"), "", ""},
		{"unknown unit", walletRiskReading(0, 1, ""), "", ""},
		{"non finite", walletRiskReading(0, math.Inf(-1), "USD"), "", ""},
		{"not a number", walletRiskReading(0, math.NaN(), "USD"), "", ""},
		{"over one day", walletRiskWithSpend(walletRiskReading(0, math.Nextafter(12, 13), "USD"), 0.5, time.Hour), "", ""},
		{"one day", walletRiskWithSpend(walletRiskReading(0, 12, "USD"), 0.5, time.Hour), "warning", "time"},
		{"over six hours", walletRiskWithSpend(walletRiskReading(0, math.Nextafter(12, 13), "USD"), 2, time.Hour), "warning", "time"},
		{"six hours", walletRiskWithSpend(walletRiskReading(0, 12, "USD"), 2, time.Hour), "urgent", "time"},
		{"non dollar time", walletRiskWithSpend(walletRiskReading(0, 1, "points"), 0.5, time.Hour), "urgent", "time"},
		{"amount worse", walletRiskWithSpend(walletRiskReading(0, 3, "USD"), 0.1, time.Hour), "urgent", "amount"},
		{"time worse", walletRiskWithSpend(walletRiskReading(0, 8, "USD"), 2, time.Hour), "urgent", "both"},
		{"both warning", walletRiskWithSpend(walletRiskReading(0, 8, "USD"), 0.5, time.Hour), "warning", "both"},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			state, event := AdvanceWalletRisk(WalletRiskState{}, scenario.sample)
			require.Equal(test, scenario.stage != "", state.Fast())
			walletRiskRestart(test, state)
			if scenario.stage == "" {
				require.Nil(test, event)
				return
			}
			require.NotEmpty(test, state.IncidentID)
			require.Equal(test, &WalletRiskEvent{IncidentID: state.IncidentID, IncidentVersion: 1,
				Kind: "firing", Stage: scenario.stage, Cause: scenario.cause}, event)
		})
	}
}

func TestWalletMonitorRiskEpisodeAndReplay(test *testing.T) {
	state, opened := AdvanceWalletRisk(WalletRiskState{}, walletRiskReading(0, 10, "USD"))
	require.NotNil(test, opened)
	for _, minute := range []int{0, -1} {
		same, event := AdvanceWalletRisk(state, walletRiskReading(minute, 100, "USD"))
		require.Nil(test, event)
		require.Equal(test, state, same)
	}
	state, event := AdvanceWalletRisk(walletRiskRestart(test, state), walletRiskReading(5, 3, "USD"))
	require.Equal(test, &WalletRiskEvent{IncidentID: opened.IncidentID, IncidentVersion: 2, Kind: "escalated", Stage: "urgent", Cause: "amount"}, event)
	for _, sample := range []WalletRiskSample{
		walletRiskReading(10, 8, "USD"), walletRiskReading(15, 2, "USD"),
		walletRiskReading(20, 100, "CNY"), walletRiskReading(25, math.NaN(), "USD"),
		walletRiskReading(30, 3, "USD"),
	} {
		state, event = AdvanceWalletRisk(walletRiskRestart(test, state), sample)
		require.Nil(test, event)
		require.True(test, state.Fast())
		require.Equal(test, "USD", state.Unit)
		require.Equal(test, 2, state.IncidentVersion)
	}
	topup := walletRiskReading(35, 11, "USD")
	topup.Adjusted = true
	state, event = AdvanceWalletRisk(state, topup)
	require.Equal(test, &WalletRiskEvent{IncidentID: opened.IncidentID, IncidentVersion: 3, Kind: "resolved", Stage: "recovered", Cause: "amount"}, event)
	require.False(test, state.Fast())
	state, event = AdvanceWalletRisk(walletRiskRestart(test, state), walletRiskReading(40, 11, "USD"))
	require.Nil(test, event)
	state, event = AdvanceWalletRisk(state, walletRiskReading(45, 2, "USD"))
	require.NotNil(test, event)
	require.NotEqual(test, opened.IncidentID, event.IncidentID)
	require.Equal(test, 1, event.IncidentVersion)
	require.True(test, state.Fast())
}

func TestWalletMonitorRiskRequiresFreshEvidenceForEveryCause(test *testing.T) {
	state, first := AdvanceWalletRisk(WalletRiskState{}, walletRiskWithSpend(walletRiskReading(0, 12, "USD"), 1, time.Hour))
	require.NotNil(test, first)
	require.Equal(test, "time", first.Cause)
	state, event := AdvanceWalletRisk(state, walletRiskWithSpend(walletRiskReading(60, 10, "USD"), 2, time.Hour))
	require.Equal(test, &WalletRiskEvent{IncidentID: first.IncidentID, IncidentVersion: 2, Kind: "escalated", Stage: "urgent", Cause: "both"}, event)
	adjusted := walletRiskWithSpend(walletRiskReading(120, 60, "USD"), 1, time.Hour)
	adjusted.Adjusted = true
	for _, sample := range []WalletRiskSample{adjusted, walletRiskReading(180, 60, "USD"), walletRiskReading(240, 59, "USD")} {
		state, event = AdvanceWalletRisk(walletRiskRestart(test, state), sample)
		require.Nil(test, event)
		require.True(test, state.Fast())
		_, known := state.ForecastHours()
		require.False(test, known)
	}
	state, event = AdvanceWalletRisk(state, walletRiskWithSpend(walletRiskReading(300, 58, "USD"), 1, time.Hour))
	require.Equal(test, &WalletRiskEvent{IncidentID: first.IncidentID, IncidentVersion: 3, Kind: "resolved", Stage: "recovered", Cause: "both"}, event)
	hours, known := state.ForecastHours()
	require.True(test, known)
	require.Equal(test, 58.0, hours)
	require.Equal(test, "spend", state.ForecastSource)
	require.False(test, state.Fast())
}

func TestWalletMonitorRiskUnannouncedTimeCauseStillRequiresProof(test *testing.T) {
	state, event := AdvanceWalletRisk(WalletRiskState{}, walletRiskReading(0, 3, "USD"))
	require.NotNil(test, event)
	state, event = AdvanceWalletRisk(state, walletRiskWithSpend(walletRiskReading(60, 2, "USD"), 1, time.Hour))
	require.Nil(test, event)
	require.Equal(test, "both", state.Cause)
	state, event = AdvanceWalletRisk(state, walletRiskReading(120, 30, "USD"))
	require.Nil(test, event)
	require.True(test, state.Fast())
}

func TestWalletMonitorRiskStableDeltasOnly(test *testing.T) {
	start := walletRiskReading(0, 12.7, "credits")
	state, event := AdvanceWalletRisk(WalletRiskState{}, start)
	require.Nil(test, event)
	state, event = AdvanceWalletRisk(state, walletRiskReading(5, 12.6, "credits"))
	require.Nil(test, event)
	_, predicted := state.ForecastHours()
	require.False(test, predicted)
	duplicate, event := AdvanceWalletRisk(state, walletRiskReading(5, 12.5, "credits"))
	require.Nil(test, event)
	require.Equal(test, state, duplicate)
	latest := walletRiskReading(15, 12.4, "credits")
	state, event = AdvanceWalletRisk(walletRiskRestart(test, state), latest)
	require.NotNil(test, event)
	require.Equal(test, "time", event.Cause)
	require.Equal(test, "warning", event.Stage)
	require.Equal(test, "wallet_delta", state.ForecastSource)
	require.Equal(test, start.At, state.ForecastSince)
	require.Equal(test, latest.At, state.ForecastAt)
	require.Equal(test, 0.3, state.ForecastSpend)
	hours, predicted := walletRiskRestart(test, state).ForecastHours()
	require.True(test, predicted)
	require.InDelta(test, 12.4/1.2, hours, 1e-12)
	state, event = AdvanceWalletRisk(state, walletRiskReading(20, 9, "credits"))
	require.Nil(test, event)
	_, predicted = state.ForecastHours()
	require.False(test, predicted)
	require.True(test, state.Fast())
}

func TestWalletMonitorRiskUnreliablePeriod(test *testing.T) {
	first, _ := AdvanceWalletRisk(WalletRiskState{}, walletRiskReading(0, 15, "USD"))
	prior, _ := AdvanceWalletRisk(first, walletRiskReading(60, 14, "USD"))
	reading := walletRiskReading(120, 13, "USD")
	adjusted := reading
	adjusted.Adjusted = true
	for _, sample := range []WalletRiskSample{
		adjusted, walletRiskReading(120, 14, "USD"), walletRiskReading(120, 17, "USD"),
		walletRiskReading(120, 11, "USD"), walletRiskReading(120, 13, "CNY"),
		walletRiskWithSpend(reading, 1, 2*time.Hour), walletRiskWithSpend(reading, 1, 0),
		walletRiskWithSpend(reading, 0, time.Hour), walletRiskWithSpend(reading, -1, time.Hour),
		walletRiskWithSpend(reading, math.NaN(), time.Hour), walletRiskWithSpend(reading, math.Inf(1), time.Hour),
		walletRiskWithSpend(reading, 2, time.Hour),
	} {
		state, event := AdvanceWalletRisk(prior, sample)
		require.Nil(test, event)
		_, predicted := state.ForecastHours()
		require.False(test, predicted)
		walletRiskRestart(test, state)
	}
	missing := reading
	missing.Valid = false
	state, event := AdvanceWalletRisk(prior, missing)
	require.Nil(test, event)
	state, event = AdvanceWalletRisk(state, walletRiskReading(180, 12, "USD"))
	require.Nil(test, event)
	_, predicted := state.ForecastHours()
	require.False(test, predicted)
}

func TestWalletMonitorRiskMinuteCadenceUsesActualHorizon(test *testing.T) {
	for _, scenario := range []struct {
		name    string
		balance float64
		jitter  time.Duration
		stage   string
	}{
		{"exactly six hours", 24, 0, "urgent"},
		{"just above six hours", 24, time.Millisecond, "warning"},
		{"just below six hours", 24, -time.Millisecond, "urgent"},
		{"exactly one day", 96, 0, "warning"},
		{"just above one day", 96, time.Millisecond, ""},
		{"just below one day", 96, -time.Millisecond, "warning"},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			start := walletRiskReading(0, scenario.balance+2, "USD")
			start.At = start.At.Add(time.Minute - time.Millisecond)
			middle := walletRiskReading(15, scenario.balance+1, "USD")
			middle.At = start.At.Add(15 * time.Minute)
			end := walletRiskReading(30, scenario.balance, "USD")
			end.At = middle.At.Add(15*time.Minute + scenario.jitter)
			state, event := AdvanceWalletRisk(WalletRiskState{}, start)
			require.Nil(test, event)
			state, event = AdvanceWalletRisk(state, middle)
			require.Nil(test, event)
			state, event = AdvanceWalletRisk(walletRiskRestart(test, state), end)
			hours, known := state.ForecastHours()
			require.True(test, known)
			require.InDelta(test, scenario.balance*end.At.Sub(start.At).Hours()/2, hours, 1e-12)
			require.Equal(test, start.At, state.ForecastSince)
			require.Equal(test, end.At, state.ForecastAt)
			require.Equal(test, 2.0, state.ForecastSpend)
			if scenario.stage == "" {
				require.Nil(test, event)
				return
			}
			require.NotNil(test, event)
			require.Equal(test, scenario.stage, event.Stage)
			require.Equal(test, "time", event.Cause)
		})
	}
}

func TestWalletMonitorRiskMinuteCadenceRejectsDiscontinuities(test *testing.T) {
	state, _ := AdvanceWalletRisk(WalletRiskState{}, walletRiskReading(0, 54, "USD"))
	middle := walletRiskReading(15, 51, "USD")
	middle.At = middle.At.Add(2 * time.Millisecond)
	prior, _ := AdvanceWalletRisk(state, middle)
	end := walletRiskReading(20, 50, "USD")
	end.At = end.At.Add(3 * time.Millisecond)
	steady, event := AdvanceWalletRisk(prior, end)
	require.NotNil(test, event)
	hours, known := steady.ForecastHours()
	require.True(test, known)
	require.InDelta(test, 50*end.At.Sub(state.LastAt).Hours()/4, hours, 1e-12)
	adjusted := end
	adjusted.Adjusted = true
	for _, sample := range []WalletRiskSample{
		adjusted,
		{At: end.At, Unit: "USD", Valid: true, Amount: 55},
		{At: end.At, Unit: "USD", Valid: true, Amount: 51},
		{At: end.At, Unit: "USD", Valid: true, Amount: 48},
		{At: end.At.Add(time.Minute), Unit: "USD", Valid: true, Amount: 50},
		{At: middle.At.Add(time.Millisecond), Unit: "USD", Valid: true, Amount: 50},
	} {
		next, notification := AdvanceWalletRisk(prior, sample)
		require.Nil(test, notification)
		_, predicted := next.ForecastHours()
		require.False(test, predicted)
	}
}

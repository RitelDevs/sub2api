package service

import (
	"math"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

type WalletRiskSample struct {
	At         time.Time
	Amount     float64
	Unit       string
	Valid      bool
	Spend      *float64
	SpendSince time.Time
	Adjusted   bool
}

type WalletRiskEvent struct {
	IncidentID      string `json:"incident_id"`
	IncidentVersion int    `json:"incident_version"`
	Kind            string `json:"kind"`
	Stage           string `json:"stage"`
	Cause           string `json:"cause"`
}

type WalletRiskState struct {
	LastAt          time.Time `json:"last_at,omitzero"`
	Valid           bool      `json:"valid"`
	Unit            string    `json:"unit,omitempty"`
	Amount          float64   `json:"amount"`
	DeltaSince      time.Time `json:"delta_since,omitzero"`
	DeltaFrom       float64   `json:"delta_from,omitempty"`
	ForecastAt      time.Time `json:"forecast_at,omitzero"`
	ForecastSince   time.Time `json:"forecast_since,omitzero"`
	ForecastSpend   float64   `json:"forecast_spend,omitempty"`
	ForecastSource  string    `json:"forecast_source,omitempty"`
	IncidentID      string    `json:"incident_id,omitempty"`
	IncidentVersion int       `json:"incident_version,omitempty"`
	Stage           string    `json:"stage,omitempty"`
	Cause           string    `json:"cause,omitempty"`
	CurrentStage    string    `json:"current_stage,omitempty"`
	CurrentCause    string    `json:"current_cause,omitempty"`

	Recorded *WalletRiskEvent `json:"recorded,omitempty"`
}

func (state WalletRiskState) Fast() bool {
	return state.IncidentID != ""
}

func walletRiskFinite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

func walletRiskTime(stamp time.Time) bool {
	return !stamp.IsZero() && stamp.Year() > 0 && stamp.Year() <= 9999
}

func (state WalletRiskState) ForecastHours() (float64, bool) {
	if !state.Valid || state.ForecastSource == "" || !state.ForecastAt.Equal(state.LastAt) ||
		!walletRiskTime(state.ForecastSince) || !state.ForecastSince.Before(state.ForecastAt) ||
		!walletRiskFinite(state.Amount) || state.Amount <= 0 || !walletRiskFinite(state.ForecastSpend) || state.ForecastSpend <= 0 {
		return 0, false
	}
	window := state.ForecastAt.Sub(state.ForecastSince)
	if !state.ForecastSince.Add(window).Equal(state.ForecastAt) {
		return 0, false
	}
	remaining := decimal.NewFromFloat(state.Amount).Mul(decimal.NewFromInt(int64(window)))
	perHour := decimal.NewFromFloat(state.ForecastSpend).Mul(decimal.NewFromInt(int64(time.Hour)))
	hours, _ := remaining.Div(perHour).Float64()
	if !walletRiskFinite(hours) || hours <= 0 {
		return 0, false
	}
	return hours, true
}

func (state *WalletRiskState) forecast(prior WalletRiskState, sample WalletRiskSample) {
	if sample.Adjusted || state.Amount <= 0 || (prior.Valid && (!walletRiskFinite(prior.Amount) || state.Amount >= prior.Amount)) {
		return
	}
	if sample.Spend != nil {
		since := sample.SpendSince.UTC()
		if !walletRiskFinite(*sample.Spend) || *sample.Spend <= 0 || !walletRiskTime(since) || !since.Before(state.LastAt) ||
			(!prior.LastAt.IsZero() && !since.Equal(prior.LastAt)) {
			return
		}
		if prior.Valid && !decimal.NewFromFloat(prior.Amount).Sub(decimal.NewFromFloat(state.Amount)).Equal(decimal.NewFromFloat(*sample.Spend)) {
			return
		}
		state.ForecastSource, state.ForecastSince, state.ForecastSpend = "spend", since, *sample.Spend
	} else {
		if !prior.Valid || !sample.SpendSince.IsZero() {
			return
		}
		state.DeltaSince, state.DeltaFrom = prior.LastAt, prior.Amount
		if !walletRiskTime(prior.DeltaSince) || !prior.DeltaSince.Before(prior.LastAt) ||
			!walletRiskFinite(prior.DeltaFrom) || prior.DeltaFrom <= prior.Amount {
			return
		}
		first := decimal.NewFromFloat(prior.DeltaFrom).Sub(decimal.NewFromFloat(prior.Amount))
		second := decimal.NewFromFloat(prior.Amount).Sub(decimal.NewFromFloat(state.Amount))
		if !walletRiskSteadyDebits(prior.DeltaSince, prior.LastAt, state.LastAt, first, second) {
			return
		}
		state.ForecastSource, state.ForecastSince = "wallet_delta", prior.DeltaSince
		state.ForecastSpend, _ = first.Add(second).Float64()
	}
	state.ForecastAt = state.LastAt
}

func walletRiskSteadyDebits(start, middle, end time.Time, first, second decimal.Decimal) bool {
	firstWindow := middle.Sub(start)
	secondWindow := end.Sub(middle)
	firstTick := firstWindow.Round(time.Minute)
	lastTick := end.Sub(start).Round(time.Minute)
	if firstTick <= 0 || lastTick <= firstTick {
		return false
	}
	sameRate := func(earlier, later time.Duration) bool {
		return first.Mul(decimal.NewFromInt(int64(later))).Equal(second.Mul(decimal.NewFromInt(int64(earlier))))
	}
	return sameRate(firstWindow, secondWindow) || sameRate(firstTick, lastTick-firstTick)
}

func walletRiskTier(value, warning, urgent float64) int {
	switch {
	case value <= urgent:
		return 2
	case value <= warning:
		return 1
	default:
		return 0
	}
}

func walletRiskCause(amount, duration bool) string {
	if amount && duration {
		return "both"
	}
	if amount {
		return "amount"
	}
	return "time"
}

func AdvanceWalletRisk(prior WalletRiskState, sample WalletRiskSample) (WalletRiskState, *WalletRiskEvent) {
	stamp := sample.At.UTC()
	if !walletRiskTime(stamp) || !stamp.After(prior.LastAt) {
		return prior, nil
	}
	state := WalletRiskState{LastAt: stamp, Unit: prior.Unit, IncidentID: prior.IncidentID,
		IncidentVersion: prior.IncidentVersion, Stage: prior.Stage, Cause: prior.Cause, Recorded: prior.Recorded}
	unit := strings.TrimSpace(sample.Unit)
	if !sample.Valid || !walletRiskFinite(sample.Amount) || unit == "" || len(unit) > 32 || !utf8.ValidString(unit) ||
		strings.ContainsFunc(unit, func(char rune) bool { return unicode.IsControl(char) || unicode.Is(unicode.Cf, char) }) ||
		(prior.Unit != "" && prior.Unit != unit) {
		return state, nil
	}
	state.Valid, state.Unit, state.Amount = true, unit, sample.Amount
	state.forecast(prior, sample)
	amountTier, timeTier := 0, 0
	if unit == "USD" {
		amountTier = walletRiskTier(state.Amount, 10, 3)
	}
	hours, predicted := state.ForecastHours()
	if predicted {
		timeTier = walletRiskTier(hours, 24, 6)
	}
	level := max(amountTier, timeTier)
	if level == 0 {
		if !prior.Fast() || (prior.Cause != "amount" && !predicted) {
			return state, nil
		}
		event := &WalletRiskEvent{IncidentID: prior.IncidentID, IncidentVersion: prior.IncidentVersion + 1,
			Kind: "resolved", Stage: "recovered", Cause: prior.Cause}
		state.IncidentID, state.IncidentVersion, state.Stage, state.Cause = "", 0, "", ""
		return state, event
	}
	cause := walletRiskCause(amountTier > 0, timeTier > 0)
	state.CurrentCause, state.CurrentStage = cause, "warning"
	if level == 2 {
		state.CurrentStage = "urgent"
	}
	state.Cause = cause
	if prior.Fast() && prior.Cause != cause {
		state.Cause = "both"
	}
	kind := "firing"
	if prior.Fast() {
		if level != 2 || prior.Stage == "urgent" {
			return state, nil
		}
		kind = "escalated"
	} else {
		state.IncidentID = uuid.NewString()
	}
	state.Stage = state.CurrentStage
	state.IncidentVersion++
	return state, &WalletRiskEvent{IncidentID: state.IncidentID, IncidentVersion: state.IncidentVersion,
		Kind: kind, Stage: state.Stage, Cause: cause}
}

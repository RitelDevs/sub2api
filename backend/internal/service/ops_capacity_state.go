package service

import (
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"time"
)

type OpsCapacitySample struct {
	Platform    string                  `json:"platform"`
	Model       string                  `json:"model"`
	Cause       string                  `json:"cause"`
	GroupID     int64                   `json:"group_id"`
	Value       int                     `json:"value"`
	Unknown     int                     `json:"unknown"`
	Unavailable int                     `json:"unavailable"`
	Impact      *OpsServiceImpactSample `json:"-"`
}

type OpsCapacityState struct {
	RuleID int64                          `json:"rule_id"`
	Metric string                         `json:"metric"`
	At     time.Time                      `json:"at"`
	Models map[string]opsCapacityIncident `json:"models,omitempty"`
}

type opsCapacityIncident struct {
	Streaks     map[int64]int `json:"streaks,omitempty"`
	Affected    []int64       `json:"affected,omitempty"`
	PeakGroups  int           `json:"peak_groups,omitempty"`
	Worst       int           `json:"worst,omitempty"`
	LastAlertAt time.Time     `json:"last_alert_at"`
}

type OpsCapacityTransition struct {
	ID          string  `json:"id"`
	Kind        string  `json:"kind"`
	RuleID      int64   `json:"rule_id"`
	Metric      string  `json:"metric"`
	Platform    string  `json:"platform"`
	Model       string  `json:"model"`
	Cause       string  `json:"cause"`
	GroupIDs    []int64 `json:"group_ids"`
	Value       int     `json:"value"`
	Unknown     int     `json:"unknown"`
	Unavailable int     `json:"unavailable"`
	Threshold   float64 `json:"threshold"`
	Operator    string  `json:"operator"`
}

func (event OpsCapacityTransition) Summary() string {
	label := map[string]string{"firing": "触发", "escalated": "升级", "resolved": "恢复"}[event.Kind]
	metric := map[string]string{
		"oauth_available_accounts":       "OAuth 可用",
		"apikey_available_accounts":      "同模型 API 可用",
		"apikey_balance_exhausted_count": "API 余额耗尽",
	}[event.Metric]
	return fmt.Sprintf("%s｜%s %s｜业务组 %v｜最不利单组：%s %d，未知 %d｜告警条件 %s %g",
		label, event.Platform, event.Model, event.GroupIDs, metric, event.Value, event.Unknown, event.Operator, event.Threshold)
}

var opsCapacityModel = regexp.MustCompile(`^((gpt|chatgpt|dall-e|text-embedding|whisper|tts|sora)-[A-Za-z0-9]+|o[0-9]+)([.-][A-Za-z0-9]+)*$`)

func opsCapacityCause(metric string) string {
	switch metric {
	case "oauth_available_accounts", "apikey_available_accounts":
		return "capacity"
	case "apikey_balance_exhausted_count":
		return "balance"
	}
	return ""
}

func opsCapacityModelAllowed(model, cause string) bool {
	if cause == "balance" {
		return model == "wallet"
	}
	return len(model) <= 96 && opsCapacityModel.MatchString(model)
}

type opsCapacityReading struct {
	OpsCapacitySample
	breached bool
	unknown  bool
	severity int
}

func readOpsCapacity(rule *OpsAlertRule, sample OpsCapacitySample) opsCapacityReading {
	minimum, maximum := float64(sample.Value), float64(sample.Value)+float64(sample.Unknown)
	breach := compareMetric(minimum, rule.Operator, rule.Threshold)
	uncertain := breach != compareMetric(maximum, rule.Operator, rule.Threshold)
	if rule.Operator == "==" || rule.Operator == "!=" {
		uncertain = sample.Unknown > 0 && rule.Threshold >= minimum && rule.Threshold <= maximum && math.Trunc(rule.Threshold) == rule.Threshold
	}
	severity := sample.Value
	if sample.Cause == "capacity" {
		severity = -sample.Value - sample.Unknown
	}
	return opsCapacityReading{sample, breach && !uncertain, uncertain, severity}
}

func (reading opsCapacityReading) worseThan(other opsCapacityReading) bool {
	switch {
	case other.GroupID == 0:
		return true
	case reading.breached != other.breached:
		return reading.breached
	case reading.unknown != other.unknown:
		return reading.unknown
	case reading.severity != other.severity:
		return reading.severity > other.severity
	case reading.Unknown != other.Unknown:
		return reading.Unknown > other.Unknown
	default:
		return reading.Unavailable > other.Unavailable
	}
}

func AdvanceOpsCapacity(rule *OpsAlertRule, previous OpsCapacityState, samples []OpsCapacitySample, now time.Time, interval time.Duration) (OpsCapacityState, []OpsCapacityTransition) {
	if rule == nil || !rule.Enabled || rule.ID <= 0 || now.IsZero() || math.IsNaN(rule.Threshold) || math.IsInf(rule.Threshold, 0) {
		return previous, nil
	}
	cause := opsCapacityCause(rule.MetricType)
	if cause == "" || !slices.Contains([]string{"<", "<=", ">", ">=", "==", "!="}, rule.Operator) {
		return previous, nil
	}
	if previous.RuleID != rule.ID || previous.Metric != rule.MetricType {
		previous = OpsCapacityState{}
	}
	if !now.After(previous.At) {
		return previous, nil
	}
	platform, groupID, _ := parseOpsAlertRuleScope(rule.Filters)
	byModel := make(map[string]map[int64]opsCapacityReading)
	for model := range previous.Models {
		if opsCapacityModelAllowed(model, cause) {
			byModel[model] = nil
		}
	}
	for _, sample := range samples {
		if sample.Platform != PlatformOpenAI || (platform != "" && sample.Platform != platform) ||
			sample.GroupID <= 0 || (groupID != nil && *groupID != sample.GroupID) ||
			sample.Value < 0 || sample.Unavailable < 0 || sample.Unknown < 0 || sample.Unknown > math.MaxInt-sample.Value ||
			(sample.Cause != "" && sample.Cause != cause) || !opsCapacityModelAllowed(sample.Model, cause) {
			continue
		}
		sample.Cause = cause
		groups := byModel[sample.Model]
		if groups == nil {
			groups = make(map[int64]opsCapacityReading)
			byModel[sample.Model] = groups
		}
		if reading := readOpsCapacity(rule, sample); reading.worseThan(groups[sample.GroupID]) {
			groups[sample.GroupID] = reading
		}
	}
	next := OpsCapacityState{RuleID: rule.ID, Metric: rule.MetricType, At: now.UTC(), Models: make(map[string]opsCapacityIncident)}
	required := requiredSustainedBreaches(rule.SustainedMinutes, interval)
	var changes []OpsCapacityTransition
	for _, model := range slices.Sorted(maps.Keys(byModel)) {
		incident := previous.Models[model]
		if interval > 0 && now.Sub(previous.At) > 2*interval {
			incident.Streaks = nil
		}
		kind, groups, reading := incident.advance(byModel[model], required, now.UTC(), time.Duration(rule.CooldownMinutes)*time.Minute)
		if len(incident.Streaks) > 0 || len(incident.Affected) > 0 || !incident.LastAlertAt.IsZero() {
			next.Models[model] = incident
		}
		if kind != "" {
			changes = append(changes, OpsCapacityTransition{
				ID:   fmt.Sprintf("%d:%s:%s:%s:%s:%d:%s", rule.ID, rule.MetricType, PlatformOpenAI, model, cause, now.UnixNano(), kind),
				Kind: kind, RuleID: rule.ID, Metric: rule.MetricType, Platform: PlatformOpenAI, Model: model,
				Cause: cause, GroupIDs: groups, Value: reading.Value, Unknown: reading.Unknown,
				Unavailable: reading.Unavailable, Threshold: rule.Threshold, Operator: rule.Operator,
			})
		}
	}
	return next, changes
}

func (incident *opsCapacityIncident) advance(groups map[int64]opsCapacityReading, required int, now time.Time, cooldown time.Duration) (string, []int64, opsCapacityReading) {
	active := len(incident.Affected) > 0
	cooling := !incident.LastAlertAt.IsZero() && now.Sub(incident.LastAlertAt) < cooldown
	if !cooling {
		incident.LastAlertAt = time.Time{}
	}
	streaks := make(map[int64]int)
	var affected []int64
	var worst opsCapacityReading
	for id, reading := range groups {
		if !reading.breached {
			continue
		}
		streaks[id] = min(incident.Streaks[id]+1, required)
		if streaks[id] >= required {
			affected = append(affected, id)
			if reading.worseThan(worst) {
				worst = reading
			}
		}
	}
	incident.Streaks = streaks
	if len(affected) == 0 {
		if active && len(streaks) == 0 {
			for _, id := range incident.Affected {
				reading, exists := groups[id]
				if !exists || reading.unknown {
					return "", nil, opsCapacityReading{}
				}
				if reading.worseThan(worst) {
					worst = reading
				}
			}
			resolved := incident.Affected
			*incident = opsCapacityIncident{LastAlertAt: incident.LastAlertAt}
			return OpsAlertStatusResolved, resolved, worst
		}
		return "", nil, opsCapacityReading{}
	}
	if !active && cooling {
		return "", nil, opsCapacityReading{}
	}
	slices.Sort(affected)
	all := append(slices.Clone(incident.Affected), affected...)
	slices.Sort(all)
	incident.Affected = slices.Compact(all)
	kind := OpsAlertStatusFiring
	if active {
		if worst.severity <= incident.Worst && len(affected) <= incident.PeakGroups {
			return "", nil, opsCapacityReading{}
		}
		kind = "escalated"
	}
	incident.PeakGroups = max(incident.PeakGroups, len(affected))
	if !active || worst.severity > incident.Worst {
		incident.Worst = worst.severity
	}
	incident.LastAlertAt = now
	return kind, affected, worst
}

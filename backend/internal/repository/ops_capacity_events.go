package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

const opsCapacitySource = "ops_capacity_v1"

type storedOpsCapacity struct {
	RuleUpdatedAt time.Time                `json:"rule_updated_at"`
	State         service.OpsCapacityState `json:"state"`
}

func opsCapacityStateKey(ruleID int64) string {
	return fmt.Sprintf("ops_capacity_state_v1:%d", ruleID)
}

func (r *opsRepository) AdvanceOpsCapacityEvents(ctx context.Context, rule *service.OpsAlertRule, samples []service.OpsCapacitySample, now time.Time, interval time.Duration) ([]*service.OpsAlertEvent, error) {
	if r == nil || r.db == nil || rule == nil || rule.ID <= 0 || interval <= 0 || now.IsZero() {
		return nil, errors.New("invalid capacity evaluation")
	}
	if !rule.Enabled || rule.UpdatedAt.IsZero() {
		return nil, nil
	}
	switch rule.MetricType {
	case "oauth_available_accounts", "apikey_available_accounts", "apikey_balance_exhausted_count":
	default:
		return nil, errors.New("unsupported capacity metric")
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	current := service.OpsAlertRule{ID: rule.ID, Enabled: true}
	var filters []byte
	err = tx.QueryRowContext(ctx, `
		SELECT updated_at, severity, metric_type, operator, threshold, sustained_minutes, cooldown_minutes, filters
		FROM ops_alert_rules WHERE id=$1 AND enabled AND updated_at=$2 AND metric_type=$3 FOR UPDATE`,
		rule.ID, rule.UpdatedAt, rule.MetricType).Scan(&current.UpdatedAt, &current.Severity, &current.MetricType,
		&current.Operator, &current.Threshold, &current.SustainedMinutes, &current.CooldownMinutes, &filters)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if len(filters) > 0 && json.Unmarshal(filters, &current.Filters) != nil {
		return nil, errors.New("invalid capacity rule scope")
	}
	bucket := now.UTC().Truncate(interval)
	key := opsCapacityStateKey(current.ID)
	previous, err := loadOpsCapacity(ctx, tx, key, current.ID)
	if err != nil {
		return nil, err
	}
	if !previous.RuleUpdatedAt.IsZero() && !current.UpdatedAt.Equal(previous.RuleUpdatedAt) {
		_, err = tx.ExecContext(ctx, `UPDATE ops_alert_events SET status='resolved', resolved_at=$3,
			dimensions=dimensions || jsonb_build_object('superseded_by_rule_version', $4::text)
			WHERE rule_id=$1 AND status='firing' AND dimensions->>'source'=$2`,
			current.ID, opsCapacitySource, now.UTC(), current.UpdatedAt.UTC().Format(time.RFC3339Nano))
		if err != nil {
			return nil, err
		}
		previous = storedOpsCapacity{}
	}
	if !bucket.After(previous.State.At) {
		return nil, nil
	}
	state, changes := service.AdvanceOpsCapacity(&current, previous.State, samples, bucket, interval)
	if !state.At.Equal(bucket) {
		return nil, errors.New("invalid capacity rule state")
	}
	var events []*service.OpsAlertEvent
	for _, change := range changes {
		event, err := recordOpsCapacityChange(ctx, tx, &current, change, now.UTC())
		if err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	payload, err := json.Marshal(storedOpsCapacity{RuleUpdatedAt: current.UpdatedAt.UTC(), State: state})
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`, key, string(payload))
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return events, nil
}

func loadOpsCapacity(ctx context.Context, tx *sql.Tx, key string, ruleID int64) (storedOpsCapacity, error) {
	var previous storedOpsCapacity
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=$1 FOR UPDATE`, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		var orphaned bool
		err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT FROM ops_alert_events
			WHERE rule_id=$1 AND status='firing' AND dimensions->>'source'=$2)`, ruleID, opsCapacitySource).Scan(&orphaned)
		if err != nil {
			return previous, err
		}
		if orphaned {
			return previous, errors.New("missing state for active capacity alert")
		}
		return previous, nil
	}
	if err != nil {
		return previous, err
	}
	if json.Unmarshal(raw, &previous) != nil || previous.RuleUpdatedAt.IsZero() || previous.State.RuleID != ruleID ||
		previous.State.Metric == "" || previous.State.At.IsZero() {
		return previous, errors.New("invalid persisted capacity state")
	}
	return previous, nil
}

func recordOpsCapacityChange(ctx context.Context, tx *sql.Tx, rule *service.OpsAlertRule, change service.OpsCapacityTransition, now time.Time) (*service.OpsAlertEvent, error) {
	transitionID := fmt.Sprintf("%s:%d", change.ID, rule.UpdatedAt.UnixMicro())
	_, err := tx.ExecContext(ctx, `UPDATE ops_alert_events SET status='resolved', resolved_at=$6,
		dimensions=dimensions || jsonb_build_object('superseded_by_transition', $7::text)
		WHERE rule_id=$1 AND status='firing' AND dimensions->>'source'=$2 AND dimensions->>'platform'=$3
		AND dimensions->>'model'=$4 AND dimensions->>'cause'=$5`,
		rule.ID, opsCapacitySource, change.Platform, change.Model, change.Cause, now, transitionID)
	if err != nil {
		return nil, err
	}
	status := service.OpsAlertStatusFiring
	var resolvedAt *time.Time
	if change.Kind == service.OpsAlertStatusResolved {
		status = service.OpsAlertStatusResolved
		resolvedAt = &now
	}
	dimensions := map[string]any{
		"source": opsCapacitySource, "schema_version": 1, "transition_id": transitionID, "kind": change.Kind,
		"platform": change.Platform, "model": change.Model, "cause": change.Cause,
		"group_ids": change.GroupIDs, "metric": change.Metric, "unknown": change.Unknown,
		"unavailable": change.Unavailable, "operator": change.Operator,
		"value": change.Value, "threshold": change.Threshold,
	}
	lower := float64(change.Value)
	upper := lower + float64(change.Unknown)
	switch change.Operator {
	case "<":
		dimensions["confirmed_gap"] = max(0, math.Ceil(change.Threshold)-upper)
	case "<=":
		dimensions["confirmed_gap"] = max(0, math.Floor(change.Threshold)+1-upper)
	case ">=":
		dimensions["confirmed_gap"] = max(0, lower-math.Ceil(change.Threshold)+1)
	case ">":
		dimensions["confirmed_gap"] = max(0, lower-math.Floor(change.Threshold))
	}
	if len(change.GroupIDs) == 1 {
		dimensions["group_id"] = change.GroupIDs[0]
	}
	dimensionsJSON, err := opsNullJSONMap(dimensions)
	if err != nil {
		return nil, err
	}
	title := map[string]string{"firing": "服务能力告警", "escalated": "服务能力告警升级", "resolved": "服务能力恢复"}[change.Kind]
	return scanOpsAlertEvent(tx.QueryRowContext(ctx, `INSERT INTO ops_alert_events
		(rule_id, severity, status, title, description, metric_value, threshold_value, dimensions, fired_at, resolved_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
		RETURNING id, rule_id, severity, status, title, description, metric_value, threshold_value,
		          dimensions, fired_at, resolved_at, email_sent, created_at`,
		rule.ID, rule.Severity, status, title, change.Summary(), change.Value, change.Threshold, dimensionsJSON, now, resolvedAt))
}

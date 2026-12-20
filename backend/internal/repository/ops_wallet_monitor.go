package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
)

const opsWalletMonitorSource = "ops_wallet_monitor_v1"

func walletMonitorEventTitle(event *service.WalletRiskEvent) string {
	if event == nil || (event.Cause != "amount" && event.Cause != "time" && event.Cause != "both") {
		return ""
	}
	incident, err := uuid.Parse(event.IncidentID)
	if err != nil || incident == uuid.Nil || incident.String() != event.IncidentID {
		return ""
	}
	switch {
	case event.Kind == "firing" && event.IncidentVersion == 1 && event.Stage == "warning":
		return "API 钱包风险预警"
	case event.Kind == "firing" && event.IncidentVersion == 1 && event.Stage == "urgent",
		event.Kind == "escalated" && event.IncidentVersion == 2 && event.Stage == "urgent":
		return "API 钱包紧急提醒"
	case event.Kind == "resolved" && (event.IncidentVersion == 2 || event.IncidentVersion == 3) && event.Stage == "recovered":
		return "API 钱包风险已解除"
	}
	return ""
}

func insertWalletMonitorEvent(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) error {
	event := change.Event
	title := walletMonitorEventTitle(event)
	if title == "" || change.State.ObservedAt.IsZero() {
		return nil
	}
	var ruleID int64
	var severity string
	err := tx.QueryRowContext(ctx, `WITH eligible AS MATERIALIZED (
		SELECT id, severity FROM ops_alert_rules WHERE enabled AND metric_type='apikey_balance_exhausted_count'
		AND COALESCE(filters,'{}'::jsonb) IN ('{}'::jsonb,'{"platform":""}'::jsonb,'{"platform":"openai"}'::jsonb)
		ORDER BY id LIMIT 2 FOR UPDATE
	) SELECT id, severity FROM eligible WHERE (SELECT count(*) FROM eligible)=1`).Scan(&ruleID, &severity)
	if errors.Is(err, sql.ErrNoRows) {
		slog.Warn("ops.wallet_monitor.unrecorded", "reason", "no_unique_authorized_rule")
		return nil
	}
	if err != nil {
		return err
	}
	if change.Balance != nil && change.Balance.FreshUntil != nil && !change.Balance.FreshUntil.After(time.Now()) {
		return nil
	}
	observed := change.State.ObservedAt.UTC()
	transitionID := fmt.Sprintf("%s:%s:%d", opsWalletMonitorSource, event.IncidentID, event.IncidentVersion)
	previousID, previousVersion := event.IncidentID, event.IncidentVersion-1
	if event.Kind == "firing" {
		var exists bool
		err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT FROM ops_alert_events
			WHERE rule_id=$1 AND dimensions->>'source'=$2 AND dimensions->>'incident_id'=$3)`,
			ruleID, opsWalletMonitorSource, event.IncidentID).Scan(&exists)
		if err != nil || exists {
			return err
		}
		if prior := change.State.Risk.Recorded; prior != nil && prior.IncidentID != event.IncidentID {
			previousID, previousVersion = prior.IncidentID, prior.IncidentVersion
		}
	}
	if previousVersion > 0 {
		result, err := tx.ExecContext(ctx, `UPDATE ops_alert_events SET status='resolved',resolved_at=$4,
			dimensions=dimensions || jsonb_build_object('superseded_by_transition',$5::text)
			WHERE rule_id=$1 AND status='firing' AND dimensions->>'source'=$2 AND dimensions->>'incident_id'=$3
			AND dimensions->>'metric'='wallet_risk' AND dimensions->'schema_version'='1'::jsonb AND fired_at <= $4
			AND dimensions->'incident_version'=to_jsonb($6::int)
			AND (($6=1 AND dimensions->>'kind'='firing' AND dimensions->>'stage' IN ('warning','urgent'))
				OR ($6=2 AND dimensions->>'kind'='escalated' AND dimensions->>'stage'='urgent'))
			AND ($7::text<>'escalated' OR dimensions->>'stage'='warning')`,
			ruleID, opsWalletMonitorSource, previousID, observed, transitionID, previousVersion, event.Kind)
		if err != nil {
			return err
		}
		affected, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if affected == 0 && event.Kind == "resolved" {
			return storeWalletMonitorRecord(ctx, tx, change)
		}
		if affected == 0 && event.Kind != "firing" {
			return nil
		}
		if affected > 1 {
			return errors.New("ambiguous wallet monitor predecessor")
		}
	}
	dimensions, err := opsNullJSONMap(map[string]any{
		"source": opsWalletMonitorSource, "schema_version": 1, "metric": "wallet_risk",
		"incident_id": event.IncidentID, "incident_version": event.IncidentVersion, "transition_id": transitionID,
		"kind": event.Kind, "stage": event.Stage, "cause": event.Cause,
	})
	if err != nil {
		return err
	}
	status := service.OpsAlertStatusFiring
	var resolvedAt *time.Time
	if event.Kind == "resolved" {
		status, resolvedAt = service.OpsAlertStatusResolved, &observed
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO ops_alert_events
		(rule_id,severity,status,title,dimensions,fired_at,resolved_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		ruleID, severity, status, title+" · 事故 "+event.IncidentID[:8], dimensions, observed, resolvedAt)
	if err != nil {
		return err
	}
	return storeWalletMonitorRecord(ctx, tx, change)
}

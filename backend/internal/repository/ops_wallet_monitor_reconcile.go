package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

func reconcileWalletMonitorEvent(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) error {
	risk, observed, balance := change.State.Risk, change.State.ObservedAt, change.Balance
	now := time.Now()
	if !risk.Valid || !risk.LastAt.Equal(observed) || observed.IsZero() || observed.After(now) || balance == nil ||
		balance.Status != service.UpstreamBillingProbeStatusOK || balance.HTTPStatus != 200 || balance.LastError != "" ||
		!balance.LastAttemptAt.Equal(observed) || balance.ReceivedAt == nil || !balance.ReceivedAt.Equal(observed) ||
		balance.FreshUntil == nil || !balance.FreshUntil.After(now) {
		return nil
	}
	prior := risk.Recorded
	if prior != nil && (walletMonitorEventTitle(prior) == "" || prior.Kind == "resolved") {
		return nil
	}
	switch {
	case !risk.Fast():
		if prior == nil {
			return nil
		}
		cause := prior.Cause
		if change.Event != nil && change.Event.Kind == "resolved" && change.Event.IncidentID == prior.IncidentID {
			cause = change.Event.Cause
		}
		if _, predicted := risk.ForecastHours(); !predicted && (cause != "amount" || prior.Cause != "amount") {
			return nil
		}
		change.Event = &service.WalletRiskEvent{IncidentID: prior.IncidentID, IncidentVersion: prior.IncidentVersion + 1,
			Kind: "resolved", Stage: "recovered", Cause: cause}
	case risk.CurrentStage == "":
		return nil
	case prior == nil || prior.IncidentID != risk.IncidentID:
		change.Event = &service.WalletRiskEvent{IncidentID: risk.IncidentID, IncidentVersion: 1,
			Kind: "firing", Stage: risk.CurrentStage, Cause: risk.CurrentCause}
	case prior.Stage == "warning" && risk.CurrentStage == "urgent":
		change.Event = &service.WalletRiskEvent{IncidentID: prior.IncidentID, IncidentVersion: prior.IncidentVersion + 1,
			Kind: "escalated", Stage: "urgent", Cause: risk.CurrentCause}
	default:
		return nil
	}
	return insertWalletMonitorEvent(ctx, tx, change)
}

func storeWalletMonitorRecord(ctx context.Context, tx *sql.Tx, change service.WalletMonitorChange) error {
	if change.State.Version == 0 {
		return nil
	}
	recorded := change.Event
	if recorded.Kind == "resolved" {
		recorded = nil
	}
	data, err := json.Marshal(recorded)
	if err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `UPDATE settings SET value=jsonb_set(value::jsonb,'{risk,recorded}',$2::jsonb)::text
		WHERE key=$1 AND (value::jsonb->>'version')::bigint=$3`, walletMonitorStatePrefix+change.Scope, string(data), change.State.Version)
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err == nil && count != 1 {
		return sql.ErrNoRows
	}
	return err
}

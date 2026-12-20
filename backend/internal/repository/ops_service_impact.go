package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
)

const opsImpactSource = "ops_service_impact_v2"

var opsImpactScope = regexp.MustCompile(`^[0-9a-f]{32}$`)

type opsImpactIncident struct {
	ID         string    `json:"incident_id"`
	Version    int       `json:"incident_version"`
	EventID    int64     `json:"event_id"`
	GroupID    int64     `json:"group_id"`
	Model      string    `json:"model"`
	Confirmed  bool      `json:"confirmed"`
	Suppressed bool      `json:"suppressed,omitempty"`
	ChangedAt  time.Time `json:"changed_at"`
}

type opsImpactState struct {
	PrimaryVersion time.Time                    `json:"primary_version"`
	BackupVersion  time.Time                    `json:"backup_version"`
	ObservedAt     time.Time                    `json:"observed_at"`
	ValidUntil     time.Time                    `json:"valid_until"`
	Incidents      map[string]opsImpactIncident `json:"incidents"`
}

func opsImpactStateKey(primaryID, backupID int64) string {
	return fmt.Sprintf("%s:%d:%d", opsImpactSource, primaryID, backupID)
}

func (repo *opsRepository) PendingOpsServiceImpact(ctx context.Context, scope string, failedAt time.Time) (bool, error) {
	if repo == nil || repo.db == nil {
		return false, errors.New("nil ops repository")
	}
	if !opsImpactScope.MatchString(scope) || failedAt.IsZero() {
		return false, nil
	}
	var pending bool
	err := repo.db.QueryRowContext(ctx, `WITH snapshots AS MATERIALIZED (
		SELECT oauth.id AS rule_id, oauth.updated_at AS primary_version, api.updated_at AS backup_version,
			CASE WHEN strpos(state.value,$2::text)>0 THEN state.value::jsonb END AS data
		FROM ops_alert_rules oauth
		JOIN ops_alert_rules api ON api.enabled AND api.metric_type='apikey_available_accounts'
		JOIN settings state ON state.key=$1::text || ':' || oauth.id::text || ':' || api.id::text
		WHERE oauth.enabled AND oauth.metric_type='oauth_available_accounts'
	), candidates AS (
		SELECT rule_id, data->'incidents'->($2::text) AS incident FROM snapshots
		WHERE primary_version=(data->>'primary_version')::timestamptz AND backup_version=(data->>'backup_version')::timestamptz
		AND (data->>'observed_at')::timestamptz <= $3::timestamptz AND $3::timestamptz <= statement_timestamp()
		AND statement_timestamp() < (data->>'valid_until')::timestamptz
	)
	SELECT EXISTS (SELECT FROM candidates candidate JOIN ops_alert_events event
		ON event.id=(candidate.incident->>'event_id')::bigint AND event.rule_id=candidate.rule_id
		WHERE candidate.incident @> '{"confirmed":true,"incident_version":1}'::jsonb
		AND COALESCE(candidate.incident->'suppressed','false'::jsonb)='false'::jsonb
		AND event.status='firing' AND event.dimensions->>'source'=$1
		AND event.dimensions->>'incident_id'=candidate.incident->>'incident_id')`, opsImpactSource, scope, failedAt).Scan(&pending)
	return pending, err
}

func (repo *opsRepository) RetireInactiveOpsImpact(ctx context.Context) error {
	if repo == nil || repo.db == nil {
		return errors.New("nil ops repository")
	}
	rows, err := repo.db.QueryContext(ctx, `SELECT split_part(state.key,':',2), split_part(state.key,':',3)
		FROM settings state
		LEFT JOIN ops_alert_rules oauth ON oauth.id::text=split_part(state.key,':',2)
		LEFT JOIN ops_alert_rules api ON api.id::text=split_part(state.key,':',3)
		WHERE state.key ~ $1 AND (oauth.id IS NULL OR NOT oauth.enabled OR oauth.metric_type<>'oauth_available_accounts'
			OR api.id IS NULL OR NOT api.enabled OR api.metric_type<>'apikey_available_accounts')`,
		"^"+opsImpactSource+":[1-9][0-9]*:[1-9][0-9]*$")
	if err != nil {
		return err
	}
	defer rows.Close()
	type rulePair struct{ primary, backup int64 }
	var pairs []rulePair
	for rows.Next() {
		var pair rulePair
		if err := rows.Scan(&pair.primary, &pair.backup); err != nil {
			return err
		}
		if pair.primary != pair.backup {
			pairs = append(pairs, pair)
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, pair := range pairs {
		if err := repo.retireOpsImpactPair(ctx, pair.primary, pair.backup); err != nil {
			return err
		}
	}
	return nil
}

func (repo *opsRepository) retireOpsImpactPair(ctx context.Context, primaryID, backupID int64) error {
	tx, err := repo.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	key := opsImpactStateKey(primaryID, backupID)
	var raw []byte
	var now time.Time
	err = tx.QueryRowContext(ctx, `WITH locked AS MATERIALIZED (
		SELECT id, enabled, metric_type FROM ops_alert_rules WHERE id IN ($1,$2) ORDER BY id=$1 DESC FOR UPDATE
	)
	SELECT value, clock_timestamp() FROM settings WHERE key=$3 AND NOT EXISTS (
		SELECT FROM locked oauth JOIN locked api ON api.id=$2 AND api.enabled AND api.metric_type='apikey_available_accounts'
		WHERE oauth.id=$1 AND oauth.enabled AND oauth.metric_type='oauth_available_accounts'
	) FOR UPDATE`, primaryID, backupID, key).Scan(&raw, &now)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var snapshot opsImpactState
	if json.Unmarshal(raw, &snapshot) != nil || !snapshot.valid() {
		return errors.New("invalid stored service impact state")
	}
	changed := false
	for scope, incident := range snapshot.Incidents {
		if incident.Suppressed {
			continue
		}
		if err := incident.retire(ctx, tx, primaryID, now.UTC(), "superseded_by_rule_version", now.UTC().Format(time.RFC3339Nano)); err != nil {
			return err
		}
		if incident.Suppressed {
			snapshot.Incidents[scope] = incident
		} else {
			delete(snapshot.Incidents, scope)
		}
		changed = true
	}
	if !changed {
		return nil
	}
	if err := snapshot.save(ctx, tx, key); err != nil {
		return err
	}
	return tx.Commit()
}

func (repo *opsRepository) AdvanceOpsServiceImpact(ctx context.Context, primary, backup *service.OpsAlertRule, samples []service.OpsServiceImpactSample, observedAt time.Time, validUntil time.Time, failedScope string, failedAt time.Time) ([]*service.OpsAlertEvent, error) {
	if repo == nil || repo.db == nil || primary == nil || backup == nil || primary.ID <= 0 || backup.ID <= 0 || primary.ID == backup.ID {
		return nil, errors.New("invalid service impact evaluation")
	}
	if !primary.Enabled || !backup.Enabled || primary.UpdatedAt.IsZero() || backup.UpdatedAt.IsZero() ||
		primary.MetricType != "oauth_available_accounts" || backup.MetricType != "apikey_available_accounts" {
		return nil, nil
	}
	realtime := failedScope != ""
	if realtime {
		if !opsImpactScope.MatchString(failedScope) || failedAt.IsZero() || !observedAt.IsZero() || !validUntil.IsZero() || len(samples) != 0 {
			return nil, nil
		}
	} else if !failedAt.IsZero() || observedAt.IsZero() || !validUntil.After(observedAt) {
		return nil, nil
	}
	tx, err := repo.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var snapshot opsImpactState
	key := opsImpactStateKey(primary.ID, backup.ID)
	var severity string
	var groupID int64
	for _, rule := range []*service.OpsAlertRule{primary, backup} {
		var group, level string
		err := tx.QueryRowContext(ctx, `SELECT severity, COALESCE(filters->>'group_id','') FROM ops_alert_rules
			WHERE id=$1 AND updated_at=$2 AND enabled AND metric_type=$3
			AND COALESCE(filters->>'platform','') IN ('','openai') FOR UPDATE`,
			rule.ID, rule.UpdatedAt, rule.MetricType).Scan(&level, &group)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if rule.ID == primary.ID {
			severity = level
		}
		if group != "" {
			id, err := strconv.ParseInt(group, 10, 64)
			if err != nil || id <= 0 || (groupID > 0 && groupID != id) {
				return nil, nil
			}
			groupID = id
		}
	}
	var raw []byte
	err = tx.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=$1 FOR UPDATE`, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		if realtime {
			return nil, nil
		}
	} else if err != nil {
		return nil, err
	} else if json.Unmarshal(raw, &snapshot) != nil || !snapshot.valid() {
		return nil, errors.New("invalid stored service impact state")
	}
	var now time.Time
	if err := tx.QueryRowContext(ctx, `SELECT clock_timestamp()`).Scan(&now); err != nil {
		return nil, err
	}
	versionMatch := snapshot.PrimaryVersion.Equal(primary.UpdatedAt) && snapshot.BackupVersion.Equal(backup.UpdatedAt)
	version := max(primary.UpdatedAt.UnixMicro(), backup.UpdatedAt.UnixMicro())
	var events []*service.OpsAlertEvent
	if realtime {
		incident, found := snapshot.Incidents[failedScope]
		if !versionMatch || !found || !incident.Confirmed || incident.Version != 1 || (groupID > 0 && incident.GroupID != groupID) ||
			failedAt.Before(snapshot.ObservedAt) || failedAt.After(now) || !now.Before(snapshot.ValidUntil) {
			return nil, nil
		}
		updated, err := incident.record(ctx, tx, primary.ID, version, severity, "escalated", failedAt.UTC())
		if err != nil {
			return nil, err
		}
		snapshot.Incidents[failedScope] = incident
		if updated != nil {
			events = append(events, updated)
		}
	} else {
		if observedAt.After(now) || !observedAt.After(snapshot.ObservedAt) {
			return nil, nil
		}
		if !versionMatch {
			retained := make(map[string]opsImpactIncident)
			for scope, incident := range snapshot.Incidents {
				if err := incident.retire(ctx, tx, primary.ID, now.UTC(), "superseded_by_rule_version", strconv.FormatInt(version, 10)); err != nil {
					return nil, err
				}
				if incident.Suppressed {
					retained[scope] = incident
				}
			}
			snapshot = opsImpactState{PrimaryVersion: primary.UpdatedAt.UTC(), BackupVersion: backup.UpdatedAt.UTC(), Incidents: retained}
		}
		snapshot.ObservedAt, snapshot.ValidUntil = observedAt.UTC(), validUntil.UTC()
		for scope, incident := range snapshot.Incidents {
			incident.Confirmed = false
			snapshot.Incidents[scope] = incident
		}
		if now.Before(validUntil) {
			events, err = snapshot.observe(ctx, tx, primary.ID, version, severity, groupID, samples)
			if err != nil {
				return nil, err
			}
		}
	}
	if err := snapshot.save(ctx, tx, key); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return events, nil
}

func (snapshot opsImpactState) save(ctx context.Context, tx *sql.Tx, key string) error {
	payload, err := json.Marshal(snapshot)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO settings (key,value) VALUES ($1,$2)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`, key, string(payload))
	return err
}

func (snapshot opsImpactState) valid() bool {
	if snapshot.PrimaryVersion.IsZero() || snapshot.BackupVersion.IsZero() || snapshot.ObservedAt.IsZero() ||
		!snapshot.ValidUntil.After(snapshot.ObservedAt) || snapshot.Incidents == nil {
		return false
	}
	for scope, incident := range snapshot.Incidents {
		if !opsImpactScope.MatchString(scope) || incident.GroupID <= 0 || !service.OpsCapacityCatalogModel(incident.Model) || (incident.Suppressed && incident.Confirmed) ||
			incident.EventID <= 0 || incident.ChangedAt.IsZero() || (incident.Version != 1 && incident.Version != 2) || uuid.Validate(incident.ID) != nil {
			return false
		}
	}
	return true
}

func (snapshot opsImpactState) observe(ctx context.Context, tx *sql.Tx, ruleID, version int64, severity string, groupID int64, samples []service.OpsServiceImpactSample) ([]*service.OpsAlertEvent, error) {
	observations := make(map[string]service.OpsServiceImpactSample)
	for _, sample := range samples {
		if !opsImpactScope.MatchString(sample.Scope) {
			continue
		}
		if existing, seen := observations[sample.Scope]; seen && existing != sample {
			sample.State = "unknown"
		}
		observations[sample.Scope] = sample
	}
	var events []*service.OpsAlertEvent
	for _, scope := range slices.Sorted(maps.Keys(observations)) {
		sample := observations[scope]
		if sample.GroupID <= 0 || (groupID > 0 && groupID != sample.GroupID) || !service.OpsCapacityCatalogModel(sample.Model) {
			continue
		}
		incident, active := snapshot.Incidents[scope]
		if active && (incident.Model != sample.Model || incident.GroupID != sample.GroupID || !snapshot.ObservedAt.After(incident.ChangedAt)) {
			continue
		}
		var kind string
		switch sample.State {
		case "exhausted":
			if active {
				incident.Confirmed = !incident.Suppressed
				snapshot.Incidents[scope] = incident
				continue
			}
			incident = opsImpactIncident{ID: uuid.NewString(), GroupID: sample.GroupID, Model: sample.Model, Confirmed: true}
			kind = "firing"
		case "available":
			if !active {
				continue
			}
			kind = "resolved"
		default:
			continue
		}
		event, err := incident.record(ctx, tx, ruleID, version, severity, kind, snapshot.ObservedAt)
		if err != nil {
			return nil, err
		}
		if event != nil {
			events = append(events, event)
		}
		if kind == "resolved" {
			delete(snapshot.Incidents, scope)
		} else {
			snapshot.Incidents[scope] = incident
		}
	}
	return events, nil
}

func (incident *opsImpactIncident) retire(ctx context.Context, tx *sql.Tx, ruleID int64, at time.Time, marker, reason string) error {
	if incident.Suppressed {
		return nil
	}
	result, err := tx.ExecContext(ctx, `UPDATE ops_alert_events SET status='resolved',resolved_at=$4,
		dimensions=dimensions || jsonb_build_object($7::text,$5::text)
		WHERE id=$1 AND rule_id=$2 AND dimensions->>'source'=$3 AND status='firing' AND dimensions->>'incident_id'=$6`,
		incident.EventID, ruleID, opsImpactSource, at, reason, incident.ID, marker)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		incident.Suppressed = true
		incident.Confirmed = false
	}
	return nil
}

func (incident *opsImpactIncident) record(ctx context.Context, tx *sql.Tx, ruleID, version int64, severity, kind string, at time.Time) (*service.OpsAlertEvent, error) {
	if incident.Suppressed {
		return nil, nil
	}
	var eventID int64
	if err := tx.QueryRowContext(ctx, `SELECT nextval(pg_get_serial_sequence('ops_alert_events','id'))`).Scan(&eventID); err != nil {
		return nil, err
	}
	transitionID := fmt.Sprintf("%d:service_unavailable:openai:%s:joint_capacity:%d:%s:%d", ruleID, incident.Model, eventID, kind, version)
	if incident.EventID > 0 {
		if err := incident.retire(ctx, tx, ruleID, at, "superseded_by_transition", transitionID); err != nil || incident.Suppressed {
			return nil, err
		}
	}
	status, stage, title := service.OpsAlertStatusFiring, "capacity_exhausted", "该请求范围的 OAuth 及 API 备用容量均已耗尽"
	var resolvedAt *time.Time
	switch kind {
	case "escalated":
		stage, title = "user_affected", "该请求范围的容量耗尽已影响实际请求"
	case "resolved":
		status, stage, title, resolvedAt = service.OpsAlertStatusResolved, "recovered", "该请求范围的服务已恢复", &at
	}
	title += " · 事故 " + incident.ID[:8]
	incident.Version++
	incident.EventID, incident.ChangedAt = eventID, at
	dimensions, err := opsNullJSONMap(map[string]any{
		"source": opsImpactSource, "schema_version": 2, "metric": "service_unavailable", "cause": "joint_capacity", "confirmed": true,
		"platform": service.PlatformOpenAI, "model": incident.Model, "group_ids": []int64{incident.GroupID}, "group_id": incident.GroupID,
		"kind": kind, "stage": stage, "incident_id": incident.ID, "incident_version": incident.Version, "transition_id": transitionID,
	})
	if err != nil {
		return nil, err
	}
	return scanOpsAlertEvent(tx.QueryRowContext(ctx, `INSERT INTO ops_alert_events
		(id,rule_id,severity,status,title,description,dimensions,fired_at,resolved_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		RETURNING id,rule_id,severity,status,title,description,metric_value,threshold_value,dimensions,fired_at,resolved_at,email_sent,created_at`,
		eventID, ruleID, severity, status, title, fmt.Sprintf("业务组 %d · %s · %s", incident.GroupID, incident.Model, title), dimensions, at, resolvedAt))
}

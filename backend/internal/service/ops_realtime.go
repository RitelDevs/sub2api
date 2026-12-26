package service

import (
	"context"
	"errors"
)

// IsRealtimeMonitoringEnabled returns true when realtime ops features are enabled.
//
// This is a soft switch controlled by the DB setting `ops_realtime_monitoring_enabled`,
// and it is also gated by the hard switch/soft switch of overall ops monitoring.
func (s *OpsService) IsRealtimeMonitoringEnabled(ctx context.Context) bool {
	enabled, err := s.readRealtimeMonitoringEnabled(ctx)
	// Existing Ops endpoints stay enabled on transient settings errors.
	return enabled || err != nil
}

func (s *OpsService) readRealtimeMonitoringEnabled(ctx context.Context) (bool, error) {
	if !s.IsMonitoringEnabled(ctx) {
		return false, nil
	}
	if s.settingRepo == nil {
		return true, nil
	}

	value, err := s.settingRepo.GetValue(ctx, SettingKeyOpsRealtimeMonitoringEnabled)
	if errors.Is(err, ErrSettingNotFound) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	return parseOpsMonitoringEnabled(value), nil
}

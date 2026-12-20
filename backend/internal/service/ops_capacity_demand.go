package service

import (
	"context"
	"time"
)

type OpsCapacityDemand struct {
	GroupID           int64
	RequestedModel    string
	MappedModel       string
	AllowedAccountIDs []int64
	RequireOAuthOnly  bool
	RequirePrivacySet bool
	DownstreamRate    *float64
}

type opsCapacityDemandReader interface {
	ListOpsCapacityDemand(context.Context, time.Time, time.Time) ([]OpsCapacityDemand, error)
}

type opsCapacityEventWriter interface {
	AdvanceOpsCapacityEvents(context.Context, *OpsAlertRule, []OpsCapacitySample, time.Time, time.Duration) ([]*OpsAlertEvent, error)
}

package service

import (
	"context"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var ErrGroupStatsUnavailable = infraerrors.ServiceUnavailable("GROUP_STATS_UNAVAILABLE", "Group statistics unavailable")

// GroupStats counts current API key bindings and retained usage attributed to the group.
type GroupStats struct {
	TotalAPIKeys  int64   `json:"total_api_keys"`
	ActiveAPIKeys int64   `json:"active_api_keys"`
	TotalRequests int64   `json:"total_requests"`
	TotalCost     float64 `json:"total_cost"` // Actual cost, matching /groups/usage-summary.
}

type GroupStatsReader interface {
	GetGroupStats(ctx context.Context, groupID int64) (GroupStats, error)
}

func (s *adminServiceImpl) GetGroupStats(ctx context.Context, groupID int64) (GroupStats, error) {
	if err := s.ValidateSimpleModeGroupOperation("stats"); err != nil {
		return GroupStats{}, err
	}
	reader, ok := s.groupRepo.(GroupStatsReader)
	if !ok {
		return GroupStats{}, ErrGroupStatsUnavailable
	}
	return reader.GetGroupStats(ctx, groupID)
}

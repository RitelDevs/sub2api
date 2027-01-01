package service

import (
	"context"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
)

type userAnnualWrappedReader interface {
	GetUserAnnualWrapped(ctx context.Context, userID int64, year int, startTime, endTime time.Time, tz string) (*usagestats.UserAnnualWrapped, error)
}

// GetUserAnnualWrapped returns a single authenticated user's site-only annual summary.
func (s *UsageService) GetUserAnnualWrapped(
	ctx context.Context,
	userID int64,
	year int,
	startTime, endTime time.Time,
	tz string,
) (*usagestats.UserAnnualWrapped, error) {
	reader, ok := s.usageRepo.(userAnnualWrappedReader)
	if !ok {
		return nil, infraerrors.ServiceUnavailable("WRAPPED_UNAVAILABLE", "annual wrapped summary is not available")
	}
	return reader.GetUserAnnualWrapped(ctx, userID, year, startTime, endTime, tz)
}

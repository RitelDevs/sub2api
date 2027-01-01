package service

import (
	"context"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
)

// Bound concurrent annual scans per service, including explicit refreshes.
// The deadline includes waiting for a slot and a database connection.
const (
	maxWrappedQueries   = 4
	wrappedQueryTimeout = 8 * time.Second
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
	ctx, cancel := context.WithTimeout(ctx, wrappedQueryTimeout)
	defer cancel()
	select {
	case s.wrappedSlots <- struct{}{}:
		defer func() { <-s.wrappedSlots }()
	case <-ctx.Done():
		return nil, wrappedContextError(ctx)
	}
	if ctx.Err() != nil {
		return nil, wrappedContextError(ctx)
	}
	result, err := reader.GetUserAnnualWrapped(ctx, userID, year, startTime, endTime, tz)
	if ctx.Err() != nil {
		return nil, wrappedContextError(ctx)
	}
	return result, err
}

func wrappedContextError(ctx context.Context) error {
	if ctx.Err() == context.DeadlineExceeded {
		return infraerrors.ServiceUnavailable("WRAPPED_TIMEOUT", "Annual usage query timed out, please retry").WithCause(ctx.Err())
	}
	return ctx.Err()
}

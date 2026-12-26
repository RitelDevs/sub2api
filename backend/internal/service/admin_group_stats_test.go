//go:build unit

package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

func TestAdminGroupStatsRequiresSupportedModeAndReader(t *testing.T) {
	svc := &adminServiceImpl{cfg: &config.Config{RunMode: config.RunModeSimple}}
	_, err := svc.GetGroupStats(t.Context(), 1)
	require.True(t, infraerrors.IsForbidden(err))
	svc.cfg = nil
	_, err = svc.GetGroupStats(t.Context(), 1)
	require.ErrorIs(t, err, ErrGroupStatsUnavailable)
}

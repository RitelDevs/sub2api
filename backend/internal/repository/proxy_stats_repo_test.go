package repository

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/stretchr/testify/require"
)

// Build the same logical retry and nested transport used by the JSONB test.
// No request leaves the process.
func proxyStatsHTTPTrace(t *testing.T, account, firstProxy, lastProxy int64) requesttiming.Snapshot {
	t.Helper()
	collector := requesttiming.New(time.Now(), 0)
	ctx := requesttiming.With(t.Context(), collector)
	requesttiming.BeginOperation(ctx, "responses", "http", "application_request")
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/responses", nil)
	_, orphan := requesttiming.StartTransport(req)
	require.Nil(t, orphan)
	_, first := requesttiming.StartAttempt(req, account, firstProxy)
	first.Response(nil, context.DeadlineExceeded)
	req, root := requesttiming.StartAttempt(req, account, lastProxy)
	req, child := requesttiming.StartTransport(req)
	child.Response(&http.Response{StatusCode: http.StatusOK}, nil)
	root.Response(&http.Response{StatusCode: http.StatusOK}, nil)
	requesttiming.ObserveOperationSource(req.Context(), requesttiming.OperationEvidence{Answer: true, Complete: true, Terminal: "completed"})
	requesttiming.OperationDelivery(req.Context(), "text", true, nil)
	var snapshot requesttiming.Snapshot
	collector.WhenFinished(func(v requesttiming.Snapshot) { snapshot = v })
	collector.Finish(http.StatusOK, false)
	return snapshot
}

func TestProxyStatsTraceOwnership(t *testing.T) {
	s := proxyStatsHTTPTrace(t, 7, 11, 12)
	require.Len(t, s.Attempts, 3)
	require.Equal(t, 2, s.FinalResponseAttempt)
	owner := s.Attempts[s.FinalResponseAttempt-1]
	require.Equal(t, "egress", owner.Kind)
	require.Zero(t, owner.Parent)
	require.EqualValues(t, 12, owner.ProxyID)
	require.Equal(t, "http", s.Attempts[2].Kind)
	require.Equal(t, owner.Number, s.Attempts[2].Parent)
	require.Equal(t, owner.ProxyID, s.Attempts[2].ProxyID)
	require.Equal(t, "completed", s.Operation.FinalOutcome)
	require.True(t, s.Operation.Recovered)
}

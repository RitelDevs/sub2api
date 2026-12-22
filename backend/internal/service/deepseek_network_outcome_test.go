//go:build unit

package service

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

func TestDeepseekNetworkOutcomeUnknown(test *testing.T) {
	for _, sample := range []struct {
		name, operation string
		enabled         bool
		status          int
		wantRetry       bool
	}{
		{"search_lost_reply", "search", true, 0, false},
		{"fetch_lost_reply", "fetch", true, 0, false},
		{"search_500", "search", true, 500, false},
		{"fetch_503", "fetch", true, 503, false},
		{"search_529", "search", true, 529, false},
		{"fetch_timeout", "fetch", true, 408, false},
		{"legacy_transport", "search", false, 0, true},
		{"legacy_503", "fetch", false, 503, true},
		{"non_network_tool", "tts", true, 0, true},
		{"explicit_rejection", "search", true, 429, true},
	} {
		test.Run(sample.name, func(test *testing.T) {
			upstream := &httpUpstreamRecorder{err: io.ErrUnexpectedEOF}
			if sample.status != 0 {
				upstream = &httpUpstreamRecorder{resp: &http.Response{StatusCode: sample.status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"error":{"message":"private detail"}}`))}}
			}
			cfg := &config.Config{}
			cfg.Gateway.NetworkTools.Enabled = sample.enabled
			cfg.Gateway.NetworkTools.APIKeyIDs = "11"
			gateway := &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream, rateLimitService: NewRateLimitService(&compatStreamSideEffectsRepo{}, nil, cfg, nil, nil)}
			body := []byte(`{"query":"docs","url":"https://example.test","text":"hello"}`)
			request, _ := newDeepseekToolsTestContext(http.MethodPost, "/v1/tools/"+sample.operation, body)
			request.Set("api_key", &APIKey{ID: 11})
			result, err := forwardDeepseekToolsTest(gateway, request, newDeepseekToolsTestAccount("https://relay.test"), 0, sample.operation, body, "application/json")
			require.Nil(test, result)
			require.Error(test, err)
			require.Len(test, upstream.requests, 1)
			require.Equal(test, body, upstream.lastBody)
			var retry *UpstreamFailoverError
			require.Equal(test, sample.wantRetry, errors.As(err, &retry))
			if !sample.wantRetry {
				require.Equal(test, http.StatusBadGateway, infraerrors.Code(err))
				require.Equal(test, "network_tool_outcome_unknown", infraerrors.Reason(err))
				require.NotContains(test, err.Error(), "private detail")
			}
		})
	}
}

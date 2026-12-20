//go:build unit

package handler

import (
	"context"
	"fmt"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func ritelSessionHandoffTurn() ritelSessionHTTPTurn {
	return ritelSessionHTTPTurn{
		keyID:     94401,
		sessionID: "01933aaf-63f8-7000-8000-000000004401",
		threadID:  "01933aaf-63f8-7000-8000-000000004402",
	}
}

func TestOpenAIRitelSessionHandoffHTTP(test *testing.T) {
	gin.SetMode(gin.TestMode)
	service.EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(test)
	for _, scenario := range []string{"same_branch", "route_429", "key_restricted", "api_paused", "other_key", "other_session", "other_thread"} {
		test.Run(scenario, func(test *testing.T) {
			initial := ritelSessionHandoffTurn()
			source := newRitelSessionHTTPFixture(test)
			if scenario == "route_429" {
				source.setRPM(120)
				source.send(test, initial, "route_429", ritelSessionOAuthID, ritelSessionAPIID)
			} else {
				source.setRPM(155)
				source.send(test, initial, "completed", ritelSessionAPIID)
			}
			sourceCalls := source.upstream.calls()
			responseID := fmt.Sprintf("resp_26c_%d", len(sourceCalls))
			owned, err := source.handler.gatewayService.ValidateOpenAIHTTPResponseOwner(context.Background(), ritelSessionGroupID, responseID, 100, initial.keyID)
			require.NoError(test, err)
			require.True(test, owned)
			data, err := source.handler.gatewayService.ExportRitelSessionHandoff()
			require.NoError(test, err)
			require.NotEmpty(test, data)
			cold := newRitelSessionHTTPFixture(test)
			imported, err := cold.handler.gatewayService.ImportRitelSessionHandoff(data)
			require.NoError(test, err)
			require.Equal(test, 1, imported)
			owned, err = cold.handler.gatewayService.ValidateOpenAIHTTPResponseOwner(context.Background(), ritelSessionGroupID, responseID, 100, initial.keyID)
			require.ErrorIs(test, err, service.ErrStickySessionNotFound)
			require.False(test, owned)
			require.Empty(test, cold.upstream.calls())
			require.Empty(test, cold.usage.snapshot())
			next := initial
			expected := ritelSessionOAuthID
			switch scenario {
			case "same_branch", "route_429":
				expected = ritelSessionAPIID
			case "key_restricted":
				next.allowed = []int64{ritelSessionOAuthID}
			case "api_paused":
				cold.accounts[1].Schedulable = false
			case "other_key":
				next.keyID++
			case "other_session":
				next.sessionID = "01933aaf-63f8-7000-8000-000000004403"
			case "other_thread":
				next.threadID = "01933aaf-63f8-7000-8000-000000004404"
			}
			cold.send(test, next, "completed", expected)
			require.Equal(test, sourceCalls, source.upstream.calls())
			require.Len(test, source.usage.snapshot(), 1)
			require.Len(test, cold.usage.snapshot(), 1)
		})
	}
}

func TestOpenAIRitelSessionHandoffHTTPFailedTakeover(test *testing.T) {
	gin.SetMode(gin.TestMode)
	service.EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(test)
	for _, outcome := range []string{"incomplete", "no_status", "bad_request"} {
		test.Run(outcome, func(test *testing.T) {
			initial := ritelSessionHandoffTurn()
			source := newRitelSessionHTTPFixture(test)
			source.setRPM(155)
			source.send(test, initial, outcome, ritelSessionAPIID)
			stickyKey := "openai:" + service.DeriveSessionHashFromSeed(initial.sessionID)
			require.Equal(test, ritelSessionAPIID, source.bindings.owners[stickyKey])
			priorRows := len(source.usage.snapshot())
			data, err := source.handler.gatewayService.ExportRitelSessionHandoff()
			require.NoError(test, err)
			cold := newRitelSessionHTTPFixture(test)
			if len(data) > 0 {
				imported, err := cold.handler.gatewayService.ImportRitelSessionHandoff(data)
				require.NoError(test, err)
				require.Zero(test, imported)
			}
			cold.bindings.owners[stickyKey] = source.bindings.owners[stickyKey]
			cold.send(test, initial, "completed", ritelSessionOAuthID)
			require.Equal(test, []int64{ritelSessionAPIID}, source.upstream.calls())
			require.Len(test, source.usage.snapshot(), priorRows)
			require.Len(test, cold.usage.snapshot(), 1)
		})
	}
}

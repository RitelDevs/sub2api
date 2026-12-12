package handler

import (
	"context"
	"net/http"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type lateSlotCache struct {
	helperConcurrencyCacheStub
	busyFirst bool
	reply     func(context.Context) (bool, error)
	granted   string
	released  []string
}

func (cache *lateSlotCache) acquire(ctx context.Context, requestID string) (bool, error) {
	if cache.busyFirst {
		cache.busyFirst = false
		return false, nil
	}
	acquired, err := cache.reply(ctx)
	if acquired {
		cache.granted = requestID
	}
	return acquired, err
}

func (cache *lateSlotCache) AcquireAccountSlot(ctx context.Context, _ int64, _ int, requestID string) (bool, error) {
	return cache.acquire(ctx, requestID)
}

func (cache *lateSlotCache) AcquireUserSlot(ctx context.Context, _ int64, _ int, requestID string) (bool, error) {
	return cache.acquire(ctx, requestID)
}

func (cache *lateSlotCache) ReleaseAccountSlot(_ context.Context, _ int64, requestID string) error {
	cache.released = append(cache.released, requestID)
	return nil
}

func (cache *lateSlotCache) ReleaseUserSlot(_ context.Context, _ int64, requestID string) error {
	cache.released = append(cache.released, requestID)
	return nil
}

func TestImmediateSlotCancellation(t *testing.T) {
	for _, slotType := range []string{"account", "user"} {
		t.Run(slotType, func(t *testing.T) {
			request, cancel := context.WithCancel(context.Background())
			defer cancel()
			calls := 0
			cache := &lateSlotCache{reply: func(context.Context) (bool, error) {
				calls++
				cancel()
				return true, nil
			}}
			helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, 0)
			acquire := helper.TryAcquireAccountSlot
			if slotType == "user" {
				acquire = helper.TryAcquireUserSlot
			}
			for range 2 {
				release, acquired, err := acquire(request, 101, 1)
				require.ErrorIs(t, err, context.Canceled)
				require.False(t, acquired)
				require.Nil(t, release)
			}
			require.Equal(t, 1, calls)
			require.NotEmpty(t, cache.granted)
			require.Equal(t, []string{cache.granted}, cache.released)
		})
	}
}

func TestAccountSlotWaitInFlightResult(t *testing.T) {
	for _, scenario := range []struct {
		name          string
		busyFirst     bool
		parentExpires bool
		grant         bool
	}{
		{name: "first attempt times out in cache"},
		{name: "retry times out in cache", busyFirst: true},
		{name: "grant after wait timeout", busyFirst: true, grant: true},
		{name: "grant after request deadline", parentExpires: true, grant: true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				client, _ := newHelperTestContext(http.MethodPost, "/v1/messages")
				if scenario.parentExpires {
					request, cancel := context.WithTimeout(client.Request.Context(), time.Second)
					defer cancel()
					client.Request = client.Request.WithContext(request)
				}
				cache := &lateSlotCache{busyFirst: scenario.busyFirst, reply: func(ctx context.Context) (bool, error) {
					<-ctx.Done()
					if scenario.grant {
						return true, nil
					}
					return false, ctx.Err()
				}}
				helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, 0)
				release, err := helper.AcquireAccountSlotWithWaitTimeout(client, 301, 1, 2*time.Second, false, nil)
				require.Nil(t, release)
				status, _, _, _ := concurrencyErrorResponse(err, "account")
				if scenario.parentExpires {
					require.ErrorIs(t, err, context.DeadlineExceeded)
					require.Equal(t, http.StatusServiceUnavailable, status)
				} else {
					require.Equal(t, &ConcurrencyError{SlotType: "account", IsTimeout: true}, err)
					require.Equal(t, http.StatusTooManyRequests, status)
				}
				if scenario.grant {
					require.NotEmpty(t, cache.granted)
					require.Equal(t, []string{cache.granted}, cache.released)
				} else {
					require.Empty(t, cache.released)
				}
			})
		})
	}
}

func TestUserSlotWaitInFlightGrant(t *testing.T) {
	for _, scenario := range []struct {
		name      string
		webSocket bool
		cancel    bool
	}{
		{name: "http grant after cancellation", cancel: true},
		{name: "websocket grant after cancellation", webSocket: true, cancel: true},
		{name: "http live request"},
		{name: "websocket live request", webSocket: true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				request, cancel := context.WithCancel(context.Background())
				defer cancel()
				cache := &lateSlotCache{busyFirst: true, reply: func(context.Context) (bool, error) {
					if scenario.cancel {
						cancel()
					}
					return true, nil
				}}
				cache.waitAllowed = true
				helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatNone, 0)
				var release func()
				var err error
				if scenario.webSocket {
					release, err = helper.AcquireUserSlotForAPIKeyWithWait(request, 202, 1, 77, time.Second)
				} else {
					client, _ := newHelperTestContext(http.MethodPost, "/v1/messages")
					client.Request = client.Request.WithContext(request)
					release, err = helper.acquireUserSlotWithWaitTimeout(client, 202, 1, 77, 0, time.Second, false, nil)
				}
				if scenario.cancel {
					require.ErrorIs(t, err, context.Canceled)
					require.Nil(t, release)
				} else {
					require.NoError(t, err)
					require.Empty(t, cache.released)
					require.NotNil(t, release)
					release()
				}
				require.NotEmpty(t, cache.granted)
				require.Equal(t, []string{cache.granted}, cache.released)
				require.Equal(t, 1, cache.waitIncrementCalls)
				require.Equal(t, 1, cache.waitDecrementCalls)
				require.Equal(t, cache.apiKeyTrackCalls, cache.apiKeyReleaseCalls)
			})
		})
	}
}

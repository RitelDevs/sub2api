package handler

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
)

func TestImageConcurrencyLimiter_CanceledAfterWakeDoesNotTakeSlot(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		limiter := &imageConcurrencyLimiter{active: 1}
		queue := func(request context.Context) <-chan func() {
			result := make(chan func(), 1)
			go func() {
				release, acquired := limiter.Acquire(request, true, 1, true, time.Second, 1)
				if acquired != (release != nil) {
					t.Errorf("inconsistent image admission: acquired=%t, release=%t", acquired, release != nil)
				}
				result <- release
			}()
			synctest.Wait()
			require.Equal(t, 1, limiter.waiting)
			return result
		}
		request, cancel := context.WithCancel(context.Background())
		defer cancel()
		canceled := queue(request)

		// Wake the waiter first, then cancel before it can reacquire the mutex.
		limiter.mu.Lock()
		limiter.active--
		close(limiter.notify)
		limiter.notify = make(chan struct{})
		cancel()
		limiter.mu.Unlock()

		require.Nil(t, <-canceled)
		require.Zero(t, limiter.waiting)
		require.Zero(t, limiter.active)
		release, acquired := limiter.TryAcquire(true, 1)
		require.True(t, acquired)
		next := queue(context.Background())
		release()
		nextRelease := <-next
		require.NotNil(t, nextRelease)
		require.Zero(t, limiter.waiting)
		require.Equal(t, 1, limiter.active)
		nextRelease()
		require.Zero(t, limiter.active)
	})
}

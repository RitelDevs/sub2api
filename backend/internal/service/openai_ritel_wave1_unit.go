//go:build unit

package service

import (
	"math"
	"testing"
)

// EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest gives a serial test
// the advanced scheduler with subscription priority enabled, restoring the
// exact prior package cache entry on cleanup.
func EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(t testing.TB) {
	t.Helper()
	previous, _ := openAIAdvancedSchedulerSettingCache.Load().(*cachedOpenAIAdvancedSchedulerSetting)
	t.Cleanup(func() { openAIAdvancedSchedulerSettingCache.Store(previous) })
	openAIAdvancedSchedulerSettingCache.Store(&cachedOpenAIAdvancedSchedulerSetting{
		enabled:                     true,
		stickyWeightedEnabled:       true,
		subscriptionPriorityEnabled: true,
		expiresAt:                   math.MaxInt64,
	})
}

//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyAuthCacheV40CannotMaskRevocationInL1(t *testing.T) {
	reads := 0
	repo := &authRepoStub{getByKeyForAuth: func(context.Context, string) (*APIKey, error) {
		reads++
		return nil, ErrAPIKeyNotFound
	}}
	cache := &authCacheStub{getAuthCache: func(context.Context, string) (*APIKeyAuthCacheEntry, error) {
		return &APIKeyAuthCacheEntry{Snapshot: &APIKeyAuthSnapshot{Version: 40, APIKeyID: 7, Status: StatusActive}}, nil
	}}
	cfg := &config.Config{APIKeyAuth: config.APIKeyAuthCacheConfig{
		L1Size: 128, L1TTLSeconds: 60, L2TTLSeconds: 60, NegativeTTLSeconds: 60,
	}}
	svc := NewAPIKeyService(repo, nil, nil, nil, nil, cache, cfg)
	t.Cleanup(svc.authCacheL1.Close)
	t.Cleanup(svc.authNegativeCacheL1.Close)

	const key = "sk-revoked-v40-fixture"
	_, err := svc.GetByKey(t.Context(), key)
	require.ErrorIs(t, err, ErrAPIKeyNotFound)
	svc.authCacheL1.Wait()
	svc.authNegativeCacheL1.Wait()
	_, cached := svc.authCacheL1.Get(svc.authCacheKey(key))
	require.False(t, cached, "incompatible L2 entries must not shadow the negative L1 cache")

	_, err = svc.GetByKey(t.Context(), key)
	require.ErrorIs(t, err, ErrAPIKeyNotFound)
	require.Equal(t, 1, reads)
	require.Empty(t, cache.setAuthKeys, "negative entries stay local")
}

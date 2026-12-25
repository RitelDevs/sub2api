package repository

import (
	"crypto/sha256"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyRepositoryAuthCacheReloadsBothV40Layouts(t *testing.T) {
	ctx := t.Context()
	repo, client := newAPIKeyRepoSQLite(t)
	user := mustCreateAPIKeyRepoUser(t, ctx, client, "auth-cache-version@test.local")
	target, err := client.Group.Create().SetName("wallet").SetPlatform(service.PlatformOpenAI).Save(ctx)
	require.NoError(t, err)
	price := 0.3402
	group, err := client.Group.Create().
		SetName("subscription").SetPlatform(service.PlatformOpenAI).
		SetSubscriptionType(service.SubscriptionTypeSubscription).
		SetSubscriptionFallbackGroupID(target.ID).SetImagePrice8k(price).Save(ctx)
	require.NoError(t, err)
	key := &service.APIKey{
		Key: "sk-auth-cache-version-fixture", Name: "mixed versions", Status: service.StatusActive,
		UserID: user.ID, GroupID: &group.ID, ForceOpenAIFast: true,
	}
	require.NoError(t, repo.Create(ctx, key))

	server := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })
	cache := NewAPIKeyCache(rdb)
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(key.Key)))
	cfg := &config.Config{APIKeyAuth: config.APIKeyAuthCacheConfig{L2TTLSeconds: 60}}
	svc := service.NewAPIKeyService(repo, nil, nil, nil, nil, cache, cfg)
	cacheOnly := service.NewAPIKeyService(nil, nil, nil, nil, nil, cache, cfg)

	for _, tc := range []struct {
		name     string
		fast     bool
		fallback *int64
		price8K  *float64
	}{
		{name: "Ritel", fast: true, fallback: &target.ID},
		{name: "upstream", price8K: &price},
	} {
		t.Run(tc.name, func(t *testing.T) {
			legacy := &service.APIKeyAuthSnapshot{
				Version: 40, APIKeyID: key.ID, UserID: user.ID, Status: service.StatusActive,
				GroupID: &group.ID, ForceOpenAIFast: tc.fast,
				User: service.APIKeyAuthUserSnapshot{ID: user.ID, Status: service.StatusActive},
				Group: &service.APIKeyAuthGroupSnapshot{
					ID: group.ID, Platform: service.PlatformOpenAI, Status: service.StatusActive,
					SubscriptionFallbackGroupID: tc.fallback, ImagePrice8K: tc.price8K,
				},
			}
			require.NoError(t, cache.SetAuthCache(ctx, digest, &service.APIKeyAuthCacheEntry{Snapshot: legacy}, time.Minute))

			// The first lookup reloads the restricted SQL projection. The next
			// reader can only use the replacement written to the shared key.
			for _, reader := range []*service.APIKeyService{svc, cacheOnly} {
				got, err := reader.GetByKey(ctx, key.Key)
				require.NoError(t, err)
				require.NotNil(t, got.Group)
				require.True(t, got.ForceOpenAIFast)
				require.False(t, got.Group.ForceOpenAIFast)
				require.Equal(t, &target.ID, got.Group.SubscriptionFallbackGroupID)
				require.Equal(t, &price, got.Group.GetImagePrice("8K"))
			}
			entry, err := cache.GetAuthCache(ctx, digest)
			require.NoError(t, err)
			require.NotNil(t, entry.Snapshot)
			require.Greater(t, entry.Snapshot.Version, 40)
			svc.InvalidateAuthCacheByKey(ctx, key.Key)
			_, err = cache.GetAuthCache(ctx, digest)
			require.ErrorIs(t, err, redis.Nil)
		})
	}
}

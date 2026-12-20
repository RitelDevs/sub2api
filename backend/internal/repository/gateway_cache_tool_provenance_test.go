package repository

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestOpenAIToolProvenanceBatch(t *testing.T) {
	cache, server := newHTTPResponseOwnerTestCache(t)
	ctx := t.Context()
	principal := strings.Repeat("a", 64) + ":"
	missing := principal + strings.Repeat("0", 64)
	valid := principal + strings.Repeat("1", 64)
	failed := principal + strings.Repeat("2", 64)
	invalid := principal + strings.Repeat("3", 64)
	const record = `{"version":1,"call":"fixture"}`
	require.NoError(t, cache.ReserveOpenAIToolProvenance(ctx, valid, "pending:valid", time.Minute))
	require.NoError(t, cache.FinishOpenAIToolProvenance(ctx, valid, "pending:valid", record, true, time.Minute))
	require.NoError(t, cache.ReserveOpenAIToolProvenance(ctx, failed, "pending:failed", time.Minute))
	require.NoError(t, cache.FinishOpenAIToolProvenance(ctx, failed, "pending:failed", record, false, time.Minute))
	values, err := cache.GetOpenAIToolProvenanceBatch(ctx, []string{missing, valid, failed, valid})
	require.NoError(t, err)
	require.Equal(t, []string{"", record, "failed", record}, values)

	key, _, err := openAIToolProvenanceKeys(invalid)
	require.NoError(t, err)
	require.NoError(t, cache.rdb.SAdd(ctx, key, "wrongtype").Err())
	values, err = cache.GetOpenAIToolProvenanceBatch(ctx, []string{missing, valid, invalid})
	require.ErrorContains(t, err, "WRONGTYPE")
	require.Nil(t, values)
	server.Del(key)
	for _, value := range []string{"", strings.Repeat("x", service.OpenAIToolProvenanceMaxBytes+1)} {
		require.NoError(t, server.Set(key, value))
		values, err = cache.GetOpenAIToolProvenanceBatch(ctx, []string{missing, invalid})
		require.Error(t, err)
		require.Nil(t, values)
	}
	require.NoError(t, cache.rdb.Close())
	values, err = cache.GetOpenAIToolProvenanceBatch(ctx, []string{missing})
	require.Error(t, err)
	require.Nil(t, values)
}

func TestOpenAIToolProvenanceBatchScopeAndSize(t *testing.T) {
	cache, server := newHTTPResponseOwnerTestCache(t)
	ctx := t.Context()
	values, err := cache.GetOpenAIToolProvenanceBatch(ctx, nil)
	require.NoError(t, err)
	require.Empty(t, values)
	scopes := make([]string, 65)
	for index := range scopes {
		scopes[index] = fmt.Sprintf("%064x:%064x", 1, index)
	}
	key, _, err := openAIToolProvenanceKeys(scopes[63])
	require.NoError(t, err)
	limit := strings.Repeat("x", service.OpenAIToolProvenanceMaxBytes)
	require.NoError(t, server.Set(key, limit))
	values, err = cache.GetOpenAIToolProvenanceBatch(ctx, scopes[:64])
	require.NoError(t, err)
	require.Len(t, values, 64)
	require.Equal(t, limit, values[63])
	for _, rejected := range [][]string{scopes, {scopes[0], "invalid"}, {scopes[0], fmt.Sprintf("%064x:%064x", 2, 0)}} {
		values, err = cache.GetOpenAIToolProvenanceBatch(ctx, rejected)
		require.Error(t, err)
		require.Nil(t, values)
	}
}

func TestOpenAIToolProvenanceRedisRetention(t *testing.T) {
	cache, server := newHTTPResponseOwnerTestCache(t)
	ctx := t.Context()
	const requestedTTL = 7 * 24 * time.Hour
	scopes := make([]string, 129)
	for index := range scopes {
		server.SetTime(time.Unix(1_800_000_000+int64(index), 0))
		scope := fmt.Sprintf("%064x:%064x", 1, index)
		scopes[index] = scope
		require.NoError(t, cache.ReserveOpenAIToolProvenance(ctx, scope, "pending:fixture", requestedTTL))
		require.NoError(t, cache.FinishOpenAIToolProvenance(ctx, scope, "pending:fixture", "delivered", true, requestedTTL))
	}
	key, indexKey, err := openAIToolProvenanceKeys(scopes[128])
	require.NoError(t, err)
	count, err := cache.rdb.ZCard(ctx, indexKey).Result()
	require.NoError(t, err)
	require.EqualValues(t, 128, count)
	require.Equal(t, 30*time.Minute, server.TTL(key))
	values, err := cache.GetOpenAIToolProvenanceBatch(ctx, []string{scopes[0], scopes[1], scopes[128]})
	require.NoError(t, err)
	require.Equal(t, []string{"", "delivered", "delivered"}, values)
	server.FastForward(30 * time.Minute)
	values, err = cache.GetOpenAIToolProvenanceBatch(ctx, scopes[128:])
	require.NoError(t, err)
	require.Equal(t, []string{""}, values)
	require.False(t, server.Exists(indexKey))
}

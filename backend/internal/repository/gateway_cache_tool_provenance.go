package repository

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
	"github.com/tidwall/gjson"
)

func openAIToolProvenanceKeys(scope string) (string, string, error) {
	key, index, err := openAIAgentShadowEpochKeys(scope)
	return strings.Replace(key, "openai_agent_shadow_epoch:", "openai_tool_provenance:", 1), strings.Replace(index, "openai_agent_shadow_index:", "openai_tool_provenance_index:", 1), err
}

// A call ID cannot be reissued by another delivery and inherit its old grant.
// Budget/TTL eviction loses recoverability, never creates proof.
// Keep one key per call and one 128-entry budget. Order verified discovery
// records after ordinary tools in the same sorted set. The upper band still
// uses exact millisecond scores and never extends the actual proof TTL.
const toolProvenanceScoreBands = `local discovery = 1e13
`

var reserveOpenAIToolProvenance = redis.NewScript(toolProvenanceScoreBands + `
local now = redis.call('TIME')
local millis = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local expired = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', millis)
for _, key in ipairs(expired) do redis.call('DEL', key); redis.call('ZREM', KEYS[2], key) end
redis.call('ZREMRANGEBYSCORE', KEYS[2], discovery, discovery + millis)
local old = redis.call('GET', KEYS[1])
local ttl = math.max(tonumber(ARGV[2]), redis.call('PTTL', KEYS[1]))
if old == ARGV[1] then return 1 end
if not old then
 while redis.call('ZCARD', KEYS[2]) >= 128 do
  local oldest = redis.call('ZRANGE', KEYS[2], 0, 0)
  redis.call('DEL', oldest[1]); redis.call('ZREM', KEYS[2], oldest[1])
 end
end
local value = ARGV[1]
if old then value = 'conflict' end
redis.call('SET', KEYS[1], value, 'PX', ttl)
redis.call('ZADD', KEYS[2], millis + ttl, KEYS[1])
redis.call('PEXPIRE', KEYS[2], math.max(ttl, redis.call('PTTL', KEYS[2])))
return 1
`)

var finishOpenAIToolProvenance = redis.NewScript(toolProvenanceScoreBands + `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
local value = 'failed'
if ARGV[3] == '1' then value = ARGV[2] end
local ttl = math.max(tonumber(ARGV[4]), redis.call('PTTL', KEYS[1]))
redis.call('SET', KEYS[1], value, 'PX', ttl)
local now = redis.call('TIME')
local millis = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local score = millis + ttl
if ARGV[5] == '1' then score = score + discovery end
redis.call('ZADD', KEYS[2], score, KEYS[1])
-- Reserve at most a quarter of the budget for priority. Demotion restores
-- the original expiry score; it does not change the proof or its TTL.
if ARGV[5] == '1' and redis.call('ZCOUNT', KEYS[2], discovery, '+inf') > 32 then
  local oldest = redis.call('ZRANGEBYSCORE', KEYS[2], discovery, '+inf', 'LIMIT', 0, 1)
  redis.call('ZINCRBY', KEYS[2], -discovery, oldest[1])
end
redis.call('PEXPIRE', KEYS[2], math.max(ttl, redis.call('PTTL', KEYS[2])))
return 1
`)

func (c *gatewayCache) GetOpenAIToolProvenance(ctx context.Context, scope string) (string, error) {
	key, _, err := openAIToolProvenanceKeys(scope)
	if err != nil {
		return "", err
	}
	value, err := c.rdb.Get(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return "", nil
	}
	return value, err
}

func (c *gatewayCache) GetOpenAIToolProvenanceBatch(ctx context.Context, scopes []string) ([]string, error) {
	if len(scopes) == 0 {
		return []string{}, nil
	}
	if len(scopes) > 64 {
		return nil, errors.New("tool provenance batch exceeds limit")
	}
	pipe := c.rdb.Pipeline()
	commands := make([]*redis.StringCmd, len(scopes))
	var principalIndex string
	for index, scope := range scopes {
		key, indexKey, err := openAIToolProvenanceKeys(scope)
		if err != nil {
			return nil, err
		}
		if index > 0 && indexKey != principalIndex {
			return nil, errors.New("mixed tool provenance principals")
		}
		principalIndex = indexKey
		commands[index] = pipe.Get(ctx, key)
	}
	if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
		return nil, err
	}
	values := make([]string, len(commands))
	for index, command := range commands {
		value, err := command.Result()
		if errors.Is(err, redis.Nil) {
			continue
		}
		if err != nil {
			return nil, err
		}
		if value == "" || len(value) > service.OpenAIToolProvenanceMaxBytes {
			return nil, errors.New("invalid tool provenance record size")
		}
		values[index] = value
	}
	return values, nil
}

func (c *gatewayCache) ReserveOpenAIToolProvenance(ctx context.Context, scope, token string, ttl time.Duration) error {
	key, index, err := openAIToolProvenanceKeys(scope)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(token, "pending:") || len(token) > 1024 || ttl <= 0 {
		return errors.New("invalid tool provenance reservation")
	}
	return reserveOpenAIToolProvenance.Run(ctx, c.rdb, []string{key, index}, token, min(ttl, service.OpenAIReadableShadowTTL).Milliseconds()).Err()
}
func (c *gatewayCache) FinishOpenAIToolProvenance(ctx context.Context, scope, token, record string, completed bool, ttl time.Duration) error {
	key, index, err := openAIToolProvenanceKeys(scope)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(token, "pending:") || len(token) > 1024 || len(record) > service.OpenAIToolProvenanceMaxBytes || ttl <= 0 {
		return errors.New("invalid tool provenance completion")
	}
	flag := 0
	if completed {
		flag = 1
	}
	priority := completed && gjson.Get(record, "search").Bool()
	return finishOpenAIToolProvenance.Run(ctx, c.rdb, []string{key, index}, token, record, flag, min(ttl, service.OpenAIReadableShadowTTL).Milliseconds(), priority).Err()
}

var _ service.OpenAIToolProvenanceCache = (*gatewayCache)(nil)

// Bind a discovery receipt to an existing delivered-call record atomically.
// Missing/expired/changed records never create a fresh catalog grant.
var compareAndSwapOpenAIToolProvenance = redis.NewScript(`
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
local ttl = redis.call('PTTL', KEYS[1])
if ttl <= 0 then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl)
return 1
`)

func (c *gatewayCache) CompareAndSwapOpenAIToolProvenance(ctx context.Context, scope, old, next string, ttl time.Duration) (bool, error) {
	key, _, err := openAIToolProvenanceKeys(scope)
	if err != nil {
		return false, err
	}
	if old == "" || next == "" || len(next) > service.OpenAIToolProvenanceMaxBytes || ttl <= 0 {
		return false, errors.New("invalid discovery provenance update")
	}
	updated, err := compareAndSwapOpenAIToolProvenance.Run(ctx, c.rdb, []string{key}, old, next).Int()
	return updated == 1, err
}

var _ service.OpenAIDiscoveryProvenanceCache = (*gatewayCache)(nil)

// All comparisons precede all writes. Preserve the delivery deadline on
// every preflight, including an idempotent second check on another node.
var bindOpenAIHandoffs = redis.NewScript(`
for i = 1, #KEYS, 2 do
  local offset = ((i - 1) / 2) * 3
  local value = redis.call('GET', KEYS[i])
  if (value ~= ARGV[offset+1] and value ~= ARGV[offset+2])
    or redis.call('GET', KEYS[i+1]) ~= ARGV[offset+3]
    or redis.call('PTTL', KEYS[i]) <= 0
    or redis.call('PTTL', KEYS[i+1]) <= 0 then return 0 end
end
for i = 1, #KEYS, 2 do
  redis.call('SET', KEYS[i], ARGV[((i-1)/2)*3+2], 'KEEPTTL')
end
return 1
`)

func (c *gatewayCache) BindOpenAIHandoffs(ctx context.Context, claims []service.OpenAIHandoffClaim) (bool, error) {
	if len(claims) == 0 || len(claims) > 64 {
		return false, errors.New("invalid handoff count")
	}
	var principal string
	var keys []string
	var args []any
	seen := make(map[string]bool)
	for _, claim := range claims {
		if claim.Before == "" || claim.After == "" || claim.Delivery == "" || len(claim.After) > service.OpenAIToolProvenanceMaxBytes {
			return false, errors.New("invalid handoff claim")
		}
		for _, scope := range []string{claim.Key, claim.CallKey} {
			key, index, err := openAIToolProvenanceKeys(scope)
			if err != nil || (principal != "" && index != principal) || seen[key] {
				return false, errors.New("invalid handoff scope")
			}
			principal = index
			seen[key] = true
			keys = append(keys, key)
		}
		args = append(args, claim.Before, claim.After, claim.Delivery)
	}
	result, err := bindOpenAIHandoffs.Run(ctx, c.rdb, keys, args...).Int()
	return result == 1, err
}

//go:build unit

package handler

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type image26AccountRepo struct {
	networkToolAccountRepo
	reads  int
	revoke bool
}

func (repo *image26AccountRepo) OpenAIRefreshAccountDefaults(context.Context) (*service.OpenAIAccountDefaultsConfig, string, error) {
	return &service.OpenAIAccountDefaultsConfig{Enabled: true}, "fixture", nil
}

func (repo *image26AccountRepo) ListModelAvailabilityCandidates(ctx context.Context, groupID *int64, platforms []string, includeGrouped bool) ([]service.Account, error) {
	return (openAIImagesFailoverAccountRepo{accounts: repo.accounts}).ListModelAvailabilityCandidates(ctx, groupID, platforms, includeGrouped)
}

func (repo *image26AccountRepo) GetOpenAITurnAdmission(ctx context.Context, id int64) (*service.Account, *service.Account, error) {
	account, err := repo.GetByID(ctx, id)
	repo.reads++
	if repo.revoke && repo.reads >= 2 && account != nil {
		account.GroupIDs = []int64{25, 12}
	}
	return account, nil, err
}

func TestImage26IsolationDispatch(t *testing.T) {
	const bare, flare, sunburst = "gpt-image-2.6", "gpt-image-2.6-flare", "gpt-image-2.6-sunburst"
	for _, test := range []struct {
		name, model   string
		pool, account int64
		status        int
	}{
		{"original_mapping", bare, 25, 251, 200},
		{"original_legacy_mapping", flare, 25, 251, 200},
		{"generation", bare, 25, 251, 200},
		{"edit", flare, 25, 251, 200},
		{"legacy", flare, 25, 251, 200},
		{"async_edit", bare, 25, 251, 200},
		{"async_generation", flare, 25, 251, 200},
		{"pool_off", bare, 0, 0, 503},
		{"caller_off", flare, 0, 0, 403},
		{"not_allowed", bare, 25, 0, 503},
		{"direct_key", bare, 0, 0, 503},
		{"no_original_grant", flare, 0, 0, 503},
		{"no_grant_bare", bare, 0, 0, 503},
		{"deny_flare", bare, 0, 0, 503},
		{"deny_bare", bare, 0, 0, 503},
		{"independent_bare", bare, 25, 251, 200},
		{"allowlist_bare_only", bare, 0, 0, 503},
		{"allowlist_flare_only", bare, 0, 0, 503},
		{"temporarily_busy", bare, 25, 251, 200},
		{"missing_marker", flare, 25, 0, 503},
		{"swapped", bare, 25, 0, 503},
		{"changed_before_send", flare, 25, 0, 503},
		{"composite_owner", flare, 25, 251, 200},
		{"source_privacy", flare, 0, 0, 503},
		{"empty_source", bare, 0, 0, 503},
		{"source_channel", bare, 0, 0, 503},
		{"pool_channel", flare, 0, 0, 503},
		{"stream", bare, 25, 251, 200},
		{"unknown", bare, 25, 251, 502},
		{"server_error", flare, 25, 251, 502},
		{"missing_output", bare, 25, 251, 502},
		{"ambiguous400", bare, 25, 251, 502},
		{"safety400", bare, 25, 251, 400},
		{"async_safety400_edit", flare, 25, 251, 400},
		{"ambiguous408", flare, 25, 251, 502},
		{"ambiguous404_edit", bare, 25, 251, 502},
		{"ambiguous405_edit", flare, 25, 251, 502},
		{"async_ambiguous400", flare, 25, 251, 502},
		{"async_ambiguous408", bare, 25, 251, 502},
		{"async_ambiguous404_edit", flare, 25, 251, 502},
		{"async_ambiguous405_edit", bare, 25, 251, 502},
		{"ambiguous200", bare, 25, 251, 502},
		{"mixed404_edit", flare, 25, 251, 502},
		{"confirmed404_edit", bare, 25, 251, 200},
		{"confirmed405_edit", flare, 25, 251, 200},
		{"sunburst_edit", sunburst, 163, 11, 200},
		{"disabled", flare, 163, 11, 200},
		{"sunburst", sunburst, 163, 11, 200},
		{"other", "gpt-image-1.5", 163, 11, 200},
		{"sunburst25", "gpt-image-2.5-sunburst", 163, 11, 200},
		{"alias", flare, 163, 11, 200},
		{"mapped_away", sunburst, 0, 0, 503},
		{"spaces", " gpt-image-2.6 ", 163, 11, 200},
	} {
		t.Run(test.name, func(t *testing.T) {
			cfg := &config.Config{RunMode: config.RunModeStandard}
			cfg.Gateway.Image26IsolationEnabled = test.name != "disabled"
			groups := &groupMapRepo{groups: map[int64]*service.Group{
				25: {ID: 25, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.05, AllowImageGeneration: test.name != "pool_off"},
			}}
			channelRepo := &openAIWSUsageHandlerChannelRepoStub{}
			if test.name == "source_channel" || test.name == "pool_channel" {
				group := int64(163)
				if test.name == "pool_channel" {
					group = 25
				}
				channelRepo.channels = []service.Channel{{ID: 3, Status: service.StatusActive, GroupIDs: []int64{group}, ModelMapping: map[string]map[string]string{service.PlatformOpenAI: {flare: sunburst}}}}
				channelRepo.groupPlatforms = map[int64]string{group: service.PlatformOpenAI}
			}
			channels := service.NewChannelService(channelRepo, groups, nil, nil, nil)
			repo := &image26AccountRepo{revoke: test.name == "changed_before_send"}
			for _, id := range []int64{11, 12, 251} {
				account := newPinnedCodexAccount(id, service.StatusActive, true, false)
				account.GroupIDs = []int64{25}
				if id == 11 {
					account.GroupIDs = []int64{163}
				}
				if id != 12 {
					account.Type = service.AccountTypeOAuth
					account.Credentials = map[string]any{"access_token": "fixture", "chatgpt_account_id": "fixture"}
				}
				if id == 251 {
					multiplier := 2.0
					account.GroupRateMultiplier = &multiplier
					mapping := map[string]any{"gpt-image-2.5": "gpt-image-2.5"}
					account.Credentials["model_mapping"] = mapping
					if !strings.Contains(test.name, "legacy") {
						account.Credentials["model_mapping_mode"] = "whitelist"
					}
					if test.name == "legacy" {
						mapping[bare], mapping[flare] = bare, flare
					}
					if test.name == "swapped" {
						mapping[bare] = flare
					}
					if test.name != "missing_marker" {
						account.Extra = map[string]any{service.QualityGroupIsolationKey: map[string]any{"version": 1, "isolation_group_id": 25}, service.GatewayBorrowModelsKey: []string{"gpt-6-astra"}}
					}
				}
				if id == 11 && test.pool != 163 {
					account = newPinnedCodexAccount(id, service.StatusActive, true, test.name == "temporarily_busy")
					account.GroupIDs = []int64{163}
					mapping := map[string]any{flare: flare, sunburst: sunburst}
					if test.name == "no_original_grant" || test.name == "no_grant_bare" {
						delete(mapping, flare)
					}
					if test.name == "independent_bare" {
						mapping[bare] = bare
					}
					if test.name == "empty_source" {
						mapping = nil
					}
					account.Credentials["model_mapping"] = mapping
				}
				repo.accounts = append(repo.accounts, account)
			}
			safety := strings.Contains(test.name, "safety400")
			if safety || strings.Contains(test.name, "ambiguous") || test.name == "mixed404_edit" {
				backup := repo.accounts[2]
				backup.ID, backup.Priority = 252, 252
				repo.accounts = append(repo.accounts, backup)
			}
			path := "/v1/images/generations"
			body := fmt.Sprintf(`{"model":%q,"prompt":"synthetic","quality":"high","size":"1024x1024"}`, test.model)
			contentType := "application/json"
			if test.name == "stream" {
				body = strings.TrimSuffix(body, "}") + `,"stream":true}`
			}
			if strings.HasSuffix(test.name, "edit") {
				path = "/images/edits"
				var data bytes.Buffer
				writer := multipart.NewWriter(&data)
				for field, value := range map[string]string{"model": test.model, "prompt": "synthetic", "quality": "high", "size": "1024x1024"} {
					require.NoError(t, writer.WriteField(field, value))
				}
				part, err := writer.CreateFormFile("image", "edit.png")
				require.NoError(t, err)
				_, err = part.Write([]byte("\x89PNG\r\n\x1a\nfixture"))
				require.NoError(t, err)
				require.NoError(t, writer.Close())
				body, contentType = data.String(), writer.FormDataContentType()
			}
			unifiedEdit := strings.HasPrefix(test.name, "confirmed") || test.name == "sunburst_edit"
			upstream := &deepseekTestTransport{}
			upstream.respond = func(request *http.Request, accountID int64) (*http.Response, error) {
				require.Equal(t, test.account, accountID)
				if unifiedEdit && len(upstream.accounts) == 2 {
					require.Equal(t, "/backend-api/codex/images/generations", request.URL.Path)
				} else {
					require.Equal(t, "/backend-api/codex"+strings.TrimPrefix(path, "/v1"), request.URL.Path)
				}
				payload, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				require.Equal(t, strings.TrimSpace(test.model), gjson.GetBytes(payload, "model").String())
				require.Equal(t, "high", gjson.GetBytes(payload, "quality").String())
				require.Equal(t, "1024x1024", gjson.GetBytes(payload, "size").String())
				if strings.HasSuffix(test.name, "edit") {
					require.NotEmpty(t, gjson.GetBytes(payload, "images.0.image_url").String())
				}
				if len(upstream.accounts) == 1 && unifiedEdit {
					switch test.name {
					case "confirmed404_edit":
						return deepseekTestReply(404, strings.NewReader(`{"detail":"Not Found"}`)), nil
					case "confirmed405_edit":
						return deepseekTestReply(405, strings.NewReader(`{"detail":"Method Not Allowed"}`)), nil
					case "sunburst_edit":
						return deepseekTestReply(404, strings.NewReader(`{"error":{"message":"ambiguous"}}`)), nil
					}
				}
				switch strings.TrimPrefix(test.name, "async_") {
				case "safety400":
					return deepseekTestReply(400, strings.NewReader(`{"error":{"code":"response_incomplete","message":"An error occurred while processing your request"}}`)), nil
				case "safety400_edit":
					return deepseekTestReply(400, strings.NewReader(`{"error":{"type":"invalid_request_error","code":"moderation_blocked","message":"The request could not be processed"},"detail":"Not Found"}`)), nil
				case "ambiguous400", "ambiguous408", "ambiguous404_edit", "ambiguous405_edit":
					status := map[string]int{"ambiguous400": 400, "ambiguous408": 408, "ambiguous404_edit": 404, "ambiguous405_edit": 405}[strings.TrimPrefix(test.name, "async_")]
					return deepseekTestReply(status, strings.NewReader(`{"error":{"message":"An error occurred while processing your request"}}`)), nil
				case "mixed404_edit":
					return deepseekTestReply(404, strings.NewReader(`{"detail":"Not Found","usage":{"output_tokens":23}}`)), nil
				case "ambiguous200":
					return deepseekTestReply(200, strings.NewReader(`{"error":{"type":"invalid_request_error","code":"image_generation_unavailable"}}`)), nil
				case "stream":
					reply := deepseekTestReply(200, strings.NewReader("data: "+`{"type":"image_generation.completed","model":"gpt-image-2-codex","size":"1024x1024","b64_json":"aGVsbG8=","usage":{"input_tokens":10,"output_tokens":20}}`+"\n\n"))
					reply.Header.Set("Content-Type", "text/event-stream")
					return reply, nil
				case "unknown":
					return nil, errors.New("unknown after send")
				case "server_error":
					return deepseekTestReply(500, strings.NewReader(`{"error":{"message":"unknown"}}`)), nil
				case "missing_output":
					return deepseekTestReply(200, strings.NewReader(`{"data":[]}`)), nil
				}
				return deepseekTestReply(200, strings.NewReader(`{"model":"gpt-image-2-codex","data":[{"b64_json":"aGVsbG8=","model":"gpt-image-2-codex","size":"1024x1024"}],"usage":{"input_tokens":10,"output_tokens":5}}`)), nil
			}
			billing := service.NewBillingCacheService(nil, &cachedBillingUserRepo{balance: 5}, nil, nil, nil, nil, cfg, nil)
			t.Cleanup(billing.Stop)
			logs, charges := &cachedBillingUsageRepo{}, &compatStreamUsageBillingRepo{}
			gateway := service.NewOpenAIGatewayService(repo, nil, logs, charges, nil, nil, nil, &deepseekProxyFileCache{}, cfg, nil, nil, service.NewBillingService(cfg, nil), service.NewRateLimitService(repo, nil, cfg, nil, nil), billing, upstream, &service.DeferredService{}, nil, nil, nil, channels, nil, nil, nil)
			handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
			handler.maxAccountSwitches = 3
			audit := &contentModerationHandlerTestRepo{}
			if safety {
				handler.contentModerationService = service.NewContentModerationService(&contentModerationHandlerSettingRepo{values: map[string]string{
					service.SettingKeyRiskControlEnabled:      "true",
					service.SettingKeyContentModerationConfig: `{"enabled":false,"mode":"off","all_groups":true}`,
				}}, audit, nil, nil, nil, nil, nil, nil)
			}
			request, recorder := fileOwnerTestContext(http.MethodPost, path, body, service.PlatformOpenAI, "", 7)
			request.Request.Header.Set("Content-Type", contentType)
			key, ok := middleware.GetAPIKeyFromContext(request)
			require.True(t, ok)
			key.Group.Status, key.Group.AllowImageGeneration = service.StatusActive, test.name != "caller_off"
			groups.groups[163] = key.Group
			if test.name == "source_privacy" {
				fresh := *key.Group
				fresh.RequirePrivacySet = true
				groups.groups[163] = &fresh
			}
			if test.name == "composite_owner" {
				key.Group.Platform = service.PlatformComposite
				request.Request = request.Request.WithContext(service.WithCompositeRouteDecision(request.Request.Context(), service.CompositeRouteDecision{Matched: true, PublicModel: flare, TargetPlatform: service.PlatformOpenAI, UpstreamModel: flare, Source: service.CompositeRouteSourceAccount, RequiredClaimStrength: service.CompositeClaimExplicit}))
			}
			price := 0.4
			key.Quota, key.Group.ImageCountBilling, key.Group.ImagePrice1K, key.Group.RateMultiplier = 3, true, &price, 0.75
			if test.name == "not_allowed" {
				key.AllowedAccountIDs = []int64{11}
			}
			switch test.name {
			case "deny_flare", "independent_bare":
				key.User.UserGroupDeniedModels = []string{flare}
			case "deny_bare":
				key.User.UserGroupDeniedModels = []string{bare}
			case "allowlist_bare_only":
				key.Group.ModelAllowlist = service.GroupModelAllowlist{Enabled: true, Models: []string{bare}}
			case "allowlist_flare_only":
				key.Group.ModelAllowlist = service.GroupModelAllowlist{Enabled: true, Models: []string{flare}}
			}
			if test.name == "direct_key" {
				key.Group = groups.groups[25]
				key.GroupID = &key.Group.ID
			}
			if test.name == "alias" || test.name == "mapped_away" {
				public := "public-image-alias"
				if test.name == "mapped_away" {
					public = bare
				}
				key.Group.Platform = service.PlatformComposite
				request.Request = request.Request.WithContext(service.WithCompositeRouteDecision(request.Request.Context(), service.CompositeRouteDecision{Matched: true, PublicModel: public, TargetPlatform: service.PlatformOpenAI, UpstreamModel: test.model}))
			}
			if strings.HasPrefix(test.name, "async_") {
				request.Request.URL.Path += "/async"
				async := &AsyncImageHandler{openAI: handler}
				require.NoError(t, async.validateRequest(request, service.PlatformOpenAI, []byte(body)))
				task, response, cancel, err := newAsyncImageContext(request, []byte(body), time.Minute)
				require.NoError(t, err)
				defer cancel()
				async.executeWithGateway(service.PlatformOpenAI, task)
				recorder = response
			} else {
				handler.Images(request)
			}
			require.Equal(t, test.status, recorder.Code, "%s; pools=%v, calls=%v", recorder.Body.String(), repo.pools, upstream.accounts)
			if test.pool == 0 {
				require.Empty(t, repo.pools)
			} else {
				require.NotEmpty(t, repo.pools)
			}
			for _, pool := range repo.pools {
				require.Equal(t, test.pool, pool)
			}
			if test.account == 0 {
				require.Empty(t, upstream.accounts)
			} else if unifiedEdit {
				require.Equal(t, []int64{test.account, test.account}, upstream.accounts)
			} else {
				require.Equal(t, []int64{test.account}, upstream.accounts)
			}
			if test.status != 200 {
				require.Empty(t, charges.commands)
				require.Empty(t, logs.totals())
				if test.account != 0 {
					require.Equal(t, "false", recorder.Header().Get("x-should-retry"))
					if safety {
						code := "response_incomplete"
						if test.name == "async_safety400_edit" {
							code = "moderation_blocked"
						}
						require.Equal(t, code, gjson.Get(recorder.Body.String(), "error.code").String())
						require.Eventually(t, func() bool { return len(audit.logSnapshot()) == 1 }, 2*time.Second, 10*time.Millisecond)
						record := audit.logSnapshot()[0]
						require.Equal(t, service.ContentModerationActionImageSafety, record.Action)
						require.Equal(t, test.model, record.Model)
						require.Contains(t, record.Error, code)
						return
					}
					require.Equal(t, "image_result_unknown", gjson.Get(recorder.Body.String(), "error.code").String())
				}
				return
			}
			require.Len(t, charges.commands, 1)
			require.Len(t, logs.totals(), 1)
			charge, usage := charges.commands[0], logs.first()
			require.Equal(t, int64(101), charge.APIKeyID)
			require.Equal(t, int64(7), charge.UserID)
			require.Equal(t, test.account, charge.AccountID)
			require.Equal(t, int64(163), *usage.GroupID)
			require.Equal(t, charge.RequestID, usage.RequestID)
			if test.pool == 25 {
				require.GreaterOrEqual(t, repo.reads, 2)
				if test.name != "legacy" {
					require.NotContains(t, repo.accounts[2].Credentials["model_mapping"], test.model)
				}
				require.Equal(t, test.model, usage.Model)
				if test.name == "stream" {
					require.Contains(t, recorder.Body.String(), `"model":"gpt-image-2-codex"`)
				} else {
					require.Equal(t, "gpt-image-2-codex", gjson.Get(recorder.Body.String(), "data.0.model").String())
				}
				require.NotNil(t, usage.UpstreamResponseModel)
				require.Equal(t, "gpt-image-2-codex", *usage.UpstreamResponseModel)
				require.Equal(t, 0.75, usage.RateMultiplier)
				require.InDelta(t, 0.30, charge.BalanceCost, 1e-9)
				require.InDelta(t, 0.30, charge.APIKeyQuotaCost, 1e-9)
				require.InDelta(t, 0.30, charge.PlatformQuotaCost, 1e-9)
			}
		})
	}
}

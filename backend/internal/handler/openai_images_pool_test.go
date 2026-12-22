//go:build unit

package handler

import (
	"bytes"
	"context"
	"encoding/json"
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

func (repo *image26AccountRepo) ListByGroup(ctx context.Context, groupID int64) ([]service.Account, error) {
	return repo.ListModelAvailabilityCandidates(ctx, &groupID, []string{service.PlatformOpenAI}, false)
}

func TestImagesPoolDispatch(t *testing.T) {
	const base, native, flare25 = "gpt-image-2", "gpt-image-2.5", "gpt-image-2.5-flare"
	const bare26, flare26 = "gpt-image-2.6", "gpt-image-2.6-flare"
	const sun25, sun26 = "gpt-image-2.5-sunburst", "gpt-image-2.6-sunburst"
	for _, test := range []struct {
		name, model, path string
		status            int
	}{
		{"default", "", "/images/generations", 200},
		{"default_edit", "", "/v1/images/edits/async", 200},
		{"base", base, "/v1/images/generations", 200},
		{"base_edit", base, "/images/edits/async", 200},
		{"native", native, "/images/generations/async", 200},
		{"native_edit", native, "/v1/images/edits", 200},
		{"flare25", flare25, "/v1/images/generations/async", 200},
		{"flare25_edit", flare25, "/images/edits", 200},
		{"paused_grant_bare", bare26, "/v1/images/generations", 200},
		{"paused_grant_flare", flare26, "/images/edits", 200},
		{"removed_grant", bare26, "/images/generations", 503},
		{"disabled_grant", flare26, "/images/generations", 503},
		{"wrong_grant", flare26, "/images/generations", 503},
		{"deny_native", base, "/images/generations", 503},
		{"deny_native", flare25, "/v1/images/edits/async", 503},
		{"deny_target", "", "/v1/images/generations", 503},
		{"deny_target", native, "/v1/images/generations", 503},
		{"deny_target", flare25, "/v1/images/edits", 503},
		{"no_grant", base, "/images/generations", 503},
		{"no_grant", native, "/images/generations", 503},
		{"no_grant", flare25, "/images/generations", 503},
		{"independent", base, "/images/generations", 200},
		{"independent", flare25, "/images/generations", 200},
		{"direct", base, "/images/generations", 503},
		{"direct", flare25, "/images/generations", 503},
		{"direct", native, "/images/generations", 200},
		{"direct", flare26, "/images/generations", 503},
		{"direct", bare26, "/images/generations", 503},
		{"empty", base, "/images/generations", 503},
		{"empty", native, "/images/generations", 503},
		{"empty", flare25, "/images/generations", 503},
		{"bps", base, "/images/generations", 503},
		{"quality", native, "/images/generations", 400},
		{"size", native, "/images/edits", 400},
		{"timeout", flare25, "/images/edits/async", 502},
		{"timeout", base, "/v1/images/generations", 502},
		{"timeout", native, "/v1/images/generations", 502},
		{"safety", base, "/v1/images/generations", 400},
		{"safety_wrapped", base, "/v1/images/generations", 403},
		{"model_rejected", flare25, "/v1/images/edits", 404},
		{"model_rejected", native, "/v1/images/generations", 404},
		{"safety", flare25, "/v1/images/edits/async", 400},
		{"endpoint", native, "/v1/images/generations", 404},
		{"endpoint", base, "/v1/images/generations", 404},
		{"endpoint", flare25, "/v1/images/generations", 404},
		{"sunburst", sun25, "/v1/images/generations", 200},
		{"sunburst", sun26, "/images/edits", 200},
		{"paused_sunburst", sun25, "/images/generations", 503},
		{"paused_sunburst", sun26, "/images/generations", 503},
	} {
		t.Run(test.name+"/"+test.model, func(t *testing.T) {
			cfg := &config.Config{RunMode: config.RunModeStandard}
			cfg.Gateway.Image26IsolationEnabled = true
			price := 0.4
			groups := &groupMapRepo{groups: map[int64]*service.Group{
				12: {ID: 12, Status: service.StatusActive, Platform: service.PlatformOpenAI, AllowImageGeneration: true, ImageCountBilling: true, ImagePrice1K: &price, RateMultiplier: 0.6},
				25: {ID: 25, Status: service.StatusActive, Platform: service.PlatformOpenAI, AllowImageGeneration: true, ImageCountBilling: true, ImagePrice1K: &price, RateMultiplier: 0.05},
			}}
			model := test.model
			if model == "" {
				model = base
			}
			legacy := newPinnedCodexAccount(11, service.StatusActive, test.name == "sunburst", false)
			legacy.GroupIDs = []int64{12}
			legacy.Credentials["model_mapping"] = map[string]any{flare25: flare25, flare26: flare26, sun25: sun25, sun26: sun26}
			if test.name == "removed_grant" {
				legacy.GroupIDs = []int64{14}
			}
			if test.name == "disabled_grant" {
				legacy.Status = service.StatusDisabled
			}
			if test.name == "wrong_grant" {
				legacy.Credentials["model_mapping"] = map[string]any{flare26: sun26}
			}
			newOAuth := func(id, group int64) service.Account {
				account := newPinnedCodexAccount(id, service.StatusActive, true, false)
				account.Type, account.GroupIDs = service.AccountTypeOAuth, []int64{group}
				account.Credentials = map[string]any{"access_token": "fixture", "chatgpt_account_id": "fixture", "model_mapping_mode": "whitelist", "model_mapping": map[string]any{native: native}}
				if group == 25 {
					account.Extra = map[string]any{service.QualityGroupIsolationKey: map[string]any{"version": 1, "isolation_group_id": 25}}
					account.Schedulable = test.name != "empty"
					if test.name == "bps" {
						account.Extra["openai_excel_bps"] = true
						account.Extra["openai_excel_bps_models"] = []string{base}
					}
				}
				return account
			}
			source := newOAuth(120, 12)
			if test.name == "no_grant" {
				source.Credentials["model_mapping"] = map[string]any{sun25: sun25}
			}
			if test.name == "independent" {
				source.Credentials["model_mapping"] = map[string]any{model: model}
			}
			repo := &image26AccountRepo{}
			repo.accounts = []service.Account{legacy, source, newOAuth(251, 25), newOAuth(252, 25)}
			policyGroup := groups.groups[12]
			if test.name == "direct" {
				policyGroup = groups.groups[25]
			}
			quality, size := "high", "1024x1024"
			if model == native {
				if test.name != "quality" {
					quality = "low"
				}
				if test.name != "size" {
					size = "auto"
				}
			}
			fields := map[string]string{"prompt": "fixture", "quality": quality, "size": size}
			if test.model != "" {
				fields["model"] = model
			}
			contentType := "application/json"
			body, err := json.Marshal(fields)
			require.NoError(t, err)
			edit := strings.Contains(test.path, "/edits")
			if edit {
				var buffer bytes.Buffer
				writer := multipart.NewWriter(&buffer)
				for name, value := range fields {
					require.NoError(t, writer.WriteField(name, value))
				}
				part, err := writer.CreateFormFile("image", "fixture.png")
				require.NoError(t, err)
				_, err = part.Write([]byte("\x89PNG\r\n\x1a\nfixture"))
				require.NoError(t, err)
				require.NoError(t, writer.Close())
				contentType, body = writer.FormDataContentType(), buffer.Bytes()
			}
			upstream := &deepseekTestTransport{respond: func(req *http.Request, id int64) (*http.Response, error) {
				path := strings.TrimSuffix(strings.TrimPrefix(test.path, "/v1"), "/async")
				if test.name == "sunburst" {
					require.Equal(t, int64(11), id)
					require.Equal(t, "/v1"+path, req.URL.Path)
				} else {
					require.Contains(t, []int64{251, 252}, id)
					require.Equal(t, "/backend-api/codex"+path, req.URL.Path)
					payload, err := io.ReadAll(req.Body)
					require.NoError(t, err)
					require.Equal(t, model, gjson.GetBytes(payload, "model").String())
					require.Equal(t, quality, gjson.GetBytes(payload, "quality").String())
					require.Equal(t, size, gjson.GetBytes(payload, "size").String())
					if edit {
						require.NotEmpty(t, gjson.GetBytes(payload, "images.0.image_url").String())
					}
				}
				switch test.name {
				case "timeout":
					return deepseekTestReply(408, strings.NewReader(`{"error":{"message":"unknown"}}`)), nil
				case "safety":
					return deepseekTestReply(400, strings.NewReader(`{"error":{"code":"response_incomplete","message":"An error occurred while processing your request"}}`)), nil
				case "safety_wrapped":
					return deepseekTestReply(403, strings.NewReader(`{"error":{"code":"moderation_blocked","message":"rejected"}}`)), nil
				case "model_rejected":
					return deepseekTestReply(404, strings.NewReader(`{"error":{"code":"model_not_found","message":"unsupported model"}}`)), nil
				case "endpoint":
					return deepseekTestReply(404, strings.NewReader(`{"detail":"Not Found"}`)), nil
				}
				reply := deepseekTestReply(200, strings.NewReader(`{"model":"gpt-image-2-codex","data":[{"b64_json":"aGVsbG8=","model":"gpt-image-2-codex","size":"1024x1024"}],"usage":{"input_tokens":10,"output_tokens":5}}`))
				reply.Header.Set("Content-Type", "application/json")
				return reply, nil
			}}
			billing := service.NewBillingCacheService(nil, &cachedBillingUserRepo{balance: 5}, nil, nil, nil, nil, cfg, nil)
			t.Cleanup(billing.Stop)
			logs, charges := &cachedBillingUsageRepo{}, &compatStreamUsageBillingRepo{}
			channels := service.NewChannelService(&openAIWSUsageHandlerChannelRepoStub{}, groups, nil, nil, nil)
			gateway := service.NewOpenAIGatewayService(repo, nil, logs, charges, nil, nil, nil, &deepseekProxyFileCache{}, cfg, nil, nil, service.NewBillingService(cfg, nil), service.NewRateLimitService(repo, nil, cfg, nil, nil), billing, upstream, &service.DeferredService{}, nil, nil, nil, channels, nil, nil, nil)
			handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
			handler.maxAccountSwitches = 3
			request, recorder := fileOwnerTestContext(http.MethodPost, test.path, string(body), service.PlatformOpenAI, "", 7)
			request.Request.Header.Set("Content-Type", contentType)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group, key.GroupID, key.Quota = policyGroup, &policyGroup.ID, 3
			if test.name == "deny_target" {
				key.User.UserGroupDeniedModels = []string{model}
			}
			if test.name == "deny_native" || test.name == "independent" {
				key.User.UserGroupDeniedModels = []string{native}
			}
			if strings.HasSuffix(test.path, "/async") {
				async := &AsyncImageHandler{openAI: handler}
				require.NoError(t, async.validateRequest(request, service.PlatformOpenAI, body))
				task, response, cancel, err := newAsyncImageContext(request, body, time.Minute)
				require.NoError(t, err)
				defer cancel()
				async.executeWithGateway(service.PlatformOpenAI, task)
				recorder = response
			} else {
				handler.Images(request)
			}
			require.Equal(t, test.status, recorder.Code, recorder.Body.String())
			for _, groupID := range repo.pools {
				if strings.Contains(test.name, "sunburst") {
					require.Equal(t, int64(12), groupID)
				} else {
					require.Equal(t, int64(25), groupID)
				}
			}
			if test.status != 200 {
				if strings.HasPrefix(test.name, "safety") || test.name == "model_rejected" || test.name == "timeout" || test.name == "endpoint" {
					require.Len(t, upstream.accounts, 1)
				} else {
					require.Empty(t, upstream.accounts)
				}
				require.Empty(t, charges.commands)
				require.Empty(t, logs.totals())
				return
			}
			require.Len(t, upstream.accounts, 1)
			require.Len(t, charges.commands, 1)
			require.Len(t, logs.totals(), 1)
			charge, usage := charges.commands[0], logs.first()
			require.Equal(t, model, usage.Model)
			require.Equal(t, policyGroup.ID, *usage.GroupID)
			require.Equal(t, upstream.accounts[0], charge.AccountID)
			require.Equal(t, key.ID, charge.APIKeyID)
			require.InDelta(t, price*policyGroup.RateMultiplier, charge.BalanceCost, 1e-9)
			require.InDelta(t, charge.BalanceCost, charge.APIKeyQuotaCost, 1e-9)
			if test.name != "sunburst" {
				require.Equal(t, "gpt-image-2-codex", gjson.Get(recorder.Body.String(), "data.0.model").String())
				require.NotNil(t, usage.UpstreamResponseModel)
				require.Equal(t, "gpt-image-2-codex", *usage.UpstreamResponseModel)
			}
		})
	}
}

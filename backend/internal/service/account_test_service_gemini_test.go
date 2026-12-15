//go:build unit

package service

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/geminicli"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestGeminiUpstreamAdminChatTest(t *testing.T) {
	for _, protocol := range []string{APIProtocolChatCompletions, APIProtocolAdaptive} {
		t.Run(protocol, func(t *testing.T) {
			account := geminiBridgeAccount(protocol)
			account.Credentials["api_base_urls"] = map[string]any{APIProtocolChatCompletions: "https://chat.example/v1", APIProtocolResponses: "https://responses.example"}
			wantBase := "https://supplier.example/tenant"
			if protocol == APIProtocolAdaptive {
				wantBase = "https://chat.example/v1"
			}
			service, upstream := adaptiveCNAccountTestService(account, adaptiveCNChatTestResponse())
			ctx, recorder := newTestContext()
			err := service.TestAccountConnection(ctx, account.ID, "gemini-public", "answer briefly", AccountTestModeDefault)
			require.NoError(t, err)
			require.Len(t, upstream.requests, 1)
			require.Equal(t, buildOpenAIChatCompletionsURL(wantBase), upstream.lastReq.URL.String())
			require.Equal(t, "Bearer fixture-key", upstream.lastReq.Header.Get("Authorization"))
			require.Empty(t, upstream.lastReq.Header.Get("x-goog-api-key"))
			require.Equal(t, "gemini-upstream", gjson.GetBytes(upstream.lastBody, "model").String())
			require.Equal(t, "answer briefly", gjson.GetBytes(upstream.lastBody, "messages.0.content").String())
			require.True(t, gjson.GetBytes(upstream.lastBody, "stream").Bool())
			require.Contains(t, recorder.Body.String(), "chat ok")
			require.Equal(t, 1, strings.Count(recorder.Body.String(), `"type":"test_complete"`))
			require.Equal(t, protocol, account.GetAPIProtocol())
			require.Equal(t, "https://supplier.example/tenant", account.GetCredential("base_url"))
		})
	}
}

func TestGeminiUpstreamAdminRegistryMatchesDiscovery(t *testing.T) {
	account := geminiBridgeAccount(APIProtocolAdaptive)
	account.Credentials["api_base_urls"] = map[string]any{
		APIProtocolGemini:          "https://native.example",
		APIProtocolChatCompletions: "https://chat.example/v1",
	}
	require.Equal(t, "https://native.example", upstreamModelRegistryBaseURL(account))
	account.Credentials["api_base_urls"] = map[string]any{APIProtocolResponses: "https://responses.example"}
	require.Equal(t, "https://responses.example", upstreamModelRegistryBaseURL(account))
}

func TestGeminiUpstreamAdminChatDefaultModelAndError(t *testing.T) {
	account := geminiBridgeAccount(APIProtocolChatCompletions)
	account.Credentials["model_mapping"] = map[string]any{geminicli.DefaultTestModel: "supplier-default"}
	service, upstream := adaptiveCNAccountTestService(account, &http.Response{StatusCode: http.StatusBadRequest, Body: io.NopCloser(strings.NewReader(`{"error":{"message":"unsupported request"}}`))})
	ctx, recorder := newTestContext()
	err := service.TestAccountConnection(ctx, account.ID, "", "", AccountTestModeDefault)
	require.Error(t, err)
	require.Len(t, upstream.requests, 1)
	require.Equal(t, "supplier-default", gjson.GetBytes(upstream.lastBody, "model").String())
	require.Contains(t, recorder.Body.String(), "unsupported request")
	require.NotContains(t, recorder.Body.String(), `"type":"test_complete"`)
}

func TestGeminiUpstreamAdminCreateEdit(t *testing.T) {
	input := &CreateAccountInput{Platform: PlatformGemini, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_key": "fixture-key"}}
	account, err := buildAccountForCreate(input, nil)
	require.NoError(t, err)
	require.False(t, account.UsesGeminiUpstreamBridge())
	account.ID = 417
	repo := &accountRepoStubForBulkUpdate{getByIDAccounts: map[int64]*Account{account.ID: account}}
	admin := &adminServiceImpl{accountRepo: repo}
	updated, err := admin.UpdateAccount(context.Background(), account.ID, &UpdateAccountInput{
		Credentials: map[string]any{"api_protocol": APIProtocolChatCompletions, "base_url": "https://supplier.example"},
	})
	require.NoError(t, err)
	require.True(t, updated.UsesGeminiUpstreamBridge())
	require.Equal(t, "fixture-key", updated.GetCredential("api_key"))
	require.Equal(t, PlatformGemini, updated.Platform)
	require.Equal(t, AccountTypeAPIKey, updated.Type)
	require.Len(t, repo.updatedAccounts, 1)
	_, err = admin.UpdateAccount(context.Background(), account.ID, &UpdateAccountInput{Credentials: map[string]any{"api_protocol": APIProtocolChatCompletions}})
	requireApplicationErrorReason(t, err, "INVALID_GEMINI_UPSTREAM_BASE_URL")
	require.Len(t, repo.updatedAccounts, 1)
	input.Type = AccountTypeOAuth
	input.Credentials["api_protocol"] = APIProtocolChatCompletions
	_, err = buildAccountForCreate(input, nil)
	requireApplicationErrorReason(t, err, "INVALID_GEMINI_UPSTREAM_PROTOCOL")
}

func TestCreateGeminiTestPayload_ImageModel(t *testing.T) {
	t.Parallel()

	payload := createGeminiTestPayload("gemini-2.5-flash-image", "draw a tiny robot")

	var parsed struct {
		Contents []struct {
			Parts []struct {
				Text string `json:"text"`
			} `json:"parts"`
		} `json:"contents"`
		GenerationConfig struct {
			ResponseModalities []string `json:"responseModalities"`
			ImageConfig        struct {
				AspectRatio string `json:"aspectRatio"`
			} `json:"imageConfig"`
		} `json:"generationConfig"`
	}

	require.NoError(t, json.Unmarshal(payload, &parsed))
	require.Len(t, parsed.Contents, 1)
	require.Len(t, parsed.Contents[0].Parts, 1)
	require.Equal(t, "draw a tiny robot", parsed.Contents[0].Parts[0].Text)
	require.Equal(t, []string{"TEXT", "IMAGE"}, parsed.GenerationConfig.ResponseModalities)
	require.Equal(t, "1:1", parsed.GenerationConfig.ImageConfig.AspectRatio)
}

func TestProcessGeminiStream_EmitsImageEvent(t *testing.T) {
	t.Parallel()
	gin.SetMode(gin.TestMode)

	ctx, recorder := newTestContext()
	svc := &AccountTestService{}

	stream := strings.NewReader("data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"},{\"inlineData\":{\"mimeType\":\"image/png\",\"data\":\"QUJD\"}}]}}]}\n\ndata: [DONE]\n\n")

	err := svc.processGeminiStream(ctx, stream)
	require.NoError(t, err)

	body := recorder.Body.String()
	require.Contains(t, body, "\"type\":\"content\"")
	require.Contains(t, body, "\"text\":\"ok\"")
	require.Contains(t, body, "\"type\":\"image\"")
	require.Contains(t, body, "\"image_url\":\"data:image/png;base64,QUJD\"")
	require.Contains(t, body, "\"mime_type\":\"image/png\"")
}

func TestGeminiDefaultTestModel(t *testing.T) {
	t.Parallel()

	googleOne := &Account{Platform: PlatformGemini, Type: AccountTypeOAuth, Credentials: map[string]any{"oauth_type": "google_one"}}
	require.Equal(t, geminicli.GoogleOneModels[0].ID, geminiDefaultTestModel(googleOne))
	require.Contains(t, googleOne.GetModelMapping(), geminiDefaultTestModel(googleOne))

	apiKey := &Account{Platform: PlatformGemini, Type: AccountTypeAPIKey}
	require.Equal(t, geminicli.DefaultTestModel, geminiDefaultTestModel(apiKey))
}

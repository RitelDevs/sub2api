package service

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestNativeImagesDeliveryCount(t *testing.T) {
	const model = "gpt-image-2.6-sunburst"
	const single = `{"model":"gpt-image-2.6-sunburst","prompt":"draw","n":1,"size":"1536x1024","quality":"medium"}`
	const extra = `{"created":144,"data":[{"note":"metadata"},{"b64_json":"AA==","size":"1536x1024","encrypted_edit_state":"keep"},{"b64_json":"AQ==","size":"3840x2160"}],"usage":{"input_tokens":321,"output_tokens":3168,"output_tokens_details":{"image_tokens":3168}}}`
	for _, auth := range []string{"apikey", "oauth"} {
		for _, endpoint := range []string{openAIImagesGenerationsEndpoint, openAIImagesEditsEndpoint} {
			t.Run(auth+endpoint, func(t *testing.T) {
				request := single
				if endpoint == openAIImagesEditsEndpoint {
					request = strings.TrimSuffix(request, "}") + `,"images":[{"image_url":"data:image/png;base64,AA=="}]}`
				}
				account := newOpenAIImagesAPIKeyAccount()
				if auth == "oauth" {
					account = directImagesTestAccount()
				}
				wire, result := forwardNativeCountFixture(t, account, endpoint, request, extra)
				require.Equal(t, 1, result.ImageCount)
				require.Equal(t, []string{"1536x1024"}, result.ImageOutputSizes)
				require.Equal(t, 3168, result.Usage.ImageOutputTokens)
				require.Equal(t, int64(3168), gjson.Get(wire, "usage.output_tokens").Int())
				require.Equal(t, int64(144), gjson.Get(wire, "created").Int())
				require.Len(t, gjson.Get(wire, "data").Array(), 1)
				require.Equal(t, "AA==", gjson.Get(wire, "data.0.b64_json").String())
				require.Equal(t, "keep", gjson.Get(wire, "data.0.encrypted_edit_state").String())
				groupID := int64(990)
				resolver := newOpenAITokenImageChannelPricingResolverForTest(t, groupID, model)
				group := &Group{ID: groupID, Platform: PlatformOpenAI, ModelPricing: []ChannelModelPricing{{Models: []string{model}, Platform: PlatformOpenAI, BillingMode: BillingModeImage, PerRequestPrice: f64p(.201)}}}
				svc := &OpenAIGatewayService{billingService: resolver.billingService, resolver: resolver}
				cost, err := svc.calculateOpenAIRecordUsageCost(context.Background(), result, &APIKey{GroupID: &groupID, Group: group}, []string{model}, .5, .5, 1, 1, UsageTokens{InputTokens: 321, OutputTokens: 3168}, "", nil, false, time.Time{})
				require.NoError(t, err)
				require.InDelta(t, .1005, cost.ActualCost, 1e-9)
			})
		}
	}
}

func forwardNativeCountFixture(t *testing.T, account *Account, endpoint, request, reply string) (string, *OpenAIForwardResult) {
	t.Helper()
	body := []byte(request)
	c, rec := newOpenAIImagesTestContext(t, body)
	c.Request.URL.Path = endpoint
	resp := openAIImagesJSONResponse()
	resp.Body = io.NopCloser(strings.NewReader(reply))
	up := &httpUpstreamRecorder{resp: resp}
	svc := newOpenAIImagesTestService(up)
	parsed, err := svc.ParseOpenAIImagesRequest(c, body)
	require.NoError(t, err)
	result, err := svc.ForwardImages(context.Background(), c, account, body, parsed, "")
	require.NoError(t, err)
	require.NotNil(t, result)
	require.Len(t, up.requests, 1)
	require.Equal(t, http.StatusOK, rec.Code)
	if account.Type == AccountTypeAPIKey {
		require.Equal(t, gjson.Get(request, "n").Raw, gjson.GetBytes(up.lastBody, "n").Raw)
	}
	return rec.Body.String(), result
}

func TestNativeImagesAPIKeyCompatibility(t *testing.T) {
	const base = `{"model":"gpt-image-2.6-sunburst","prompt":"draw"`
	const one = `{"data":[{"b64_json":"AA==","id":"x"}]}`
	const two = `{"data":[{"b64_json":"AA=="},{"b64_json":"AQ=="}]}`
	const both = `{"data":[{"b64_json":"AA==","url":"https://example.invalid/a","id":"x"}]}`
	const url = `{"data":[{"url":"https://example.invalid/a","id":"x"}]}`
	for _, tc := range []struct {
		name, options, reply, want string
		count                      int
	}{
		{"default_n", "", two, `{"data":[{"b64_json":"AA=="}]}`, 1},
		{"preserve_batch", `,"n":2`, two, two, 2},
		{"short_batch", `,"n":2`, one, one, 1},
		{"batch_order", `,"n":2`, `{"data":[{}, {"b64_json":"AA=="},{"b64_json":"AQ=="},{"b64_json":"Ag=="}]}`, two, 2},
		{"both_default", "", both, one, 1},
		{"both_base64", `,"response_format":"b64_json"`, both, one, 1},
		{"both_url", `,"response_format":"url"`, both, url, 1},
		{"empty_base64", "", `{"data":[{"b64_json":"","url":"https://example.invalid/a","id":"x"}]}`, url, 1},
		{"url_only", "", url, url, 1},
		{"duplicates", "", `{"data":[{"url":"https://example.invalid/a","id":"x"},{"url":"https://example.invalid/a"}]}`, url, 1},
		{"ignore_alternate_count", `,"n":2`, `{"data":[{"b64_json":"AA==","id":"x"}],"output":[{"result":"a","size":"3840x2160"},{"result":"b"}]}`, `{"data":[{"b64_json":"AA==","id":"x"}],"output":[{"result":"a","size":"3840x2160"},{"result":"b"}]}`, 1},
		{"empty", "", `{"data":[]}`, `{"data":[]}`, 0},
		{"empty_with_metadata", "", `{"data":[{"note":"diagnostic"}]}`, `{"data":[{"note":"diagnostic"}]}`, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			wire, result := forwardNativeCountFixture(t, newOpenAIImagesAPIKeyAccount(), openAIImagesGenerationsEndpoint, base+tc.options+"}", tc.reply)
			require.JSONEq(t, tc.want, wire)
			require.Equal(t, tc.count, result.ImageCount)
			require.Empty(t, result.ImageOutputSizes)
			if tc.reply == tc.want {
				require.Equal(t, tc.reply, wire)
			}
		})
	}
}

func TestNativeImagesBoundaryPreservation(t *testing.T) {
	const input = `{"model":"gpt-image-2.6-sunburst","prompt":"draw","n":1}`
	const mixed = `{"data":[{"b64_json":"AA=="},{"url":"https://example.invalid/surplus"}]}`
	t.Run("discard_before_optional_download", func(t *testing.T) {
		wire, result := forwardNativeCountFixture(t, b64BackfillAccount(true), openAIImagesGenerationsEndpoint, input, mixed)
		require.JSONEq(t, `{"data":[{"b64_json":"AA=="}]}`, wire)
		require.Equal(t, 1, result.ImageCount)
	})
	t.Run("avoid_erasing_top_level_failure", func(t *testing.T) {
		const reply = `{"error":{"code":"provider_error"},"data":[{"note":"diagnostic"},{"b64_json":"AA=="}]}`
		wire, _ := forwardNativeCountFixture(t, newOpenAIImagesAPIKeyAccount(), openAIImagesGenerationsEndpoint, input, reply)
		require.Equal(t, reply, wire)
	})
	t.Run("non_gpt_unchanged", func(t *testing.T) {
		wire, result := forwardNativeCountFixture(t, newOpenAIImagesAPIKeyAccount(), openAIImagesGenerationsEndpoint, `{"model":"grok-imagine","prompt":"draw","n":1}`, mixed)
		require.Equal(t, mixed, wire)
		require.Equal(t, 2, result.ImageCount)
	})
	t.Run("stream_json_fallback_unchanged", func(t *testing.T) {
		wire, result := forwardNativeCountFixture(t, newOpenAIImagesAPIKeyAccount(), openAIImagesGenerationsEndpoint, `{"model":"gpt-image-2","prompt":"draw","stream":true,"n":1}`, mixed)
		require.Equal(t, mixed, wire)
		require.Equal(t, 2, result.ImageCount)
	})
	t.Run("discard_invalid_rows_before_counting", func(t *testing.T) {
		const reply = `{"data":[null,{"b64_json":"  "},{"url":4},{"is_image_safe":false,"url":"https://example.invalid/unsafe"},{"error":{"code":"failed"},"b64_json":"Ag=="},{"b64_json":"AQ=="}]}`
		wire, result := forwardNativeCountFixture(t, newOpenAIImagesAPIKeyAccount(), openAIImagesGenerationsEndpoint, input, reply)
		require.JSONEq(t, `{"data":[{"b64_json":"AQ=="}]}`, wire)
		require.Equal(t, 1, result.ImageCount)
	})
}

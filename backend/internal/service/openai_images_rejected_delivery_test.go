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

func TestNativeImagesRejectedDelivery(t *testing.T) {
	const model = "gpt-image-2.6-sunburst"
	const good = `{"b64_json":"AQ==","size":"1536x1024"}`
	const bad = `{"error":{"code":"failed"},"b64_json":"AA==","size":"3840x2160"}`
	const rejected = `{"is_image_safe":false,"b64_json":"Ag=="}`
	for _, tc := range []struct {
		name, rows string
		count      int
	}{
		{"all_errors", bad + "," + bad, 0},
		{"unsafe", rejected, 0},
		{"mixed", bad + "," + good, 1},
		{"surplus", good + `,{"b64_json":"Aw=="}`, 1},
	} {
		for _, auth := range []string{"apikey", "oauth"} {
			for _, endpoint := range []string{openAIImagesGenerationsEndpoint, openAIImagesEditsEndpoint} {
				t.Run(tc.name+"/"+auth+endpoint, func(t *testing.T) {
					request := `{"model":"` + model + `","prompt":"draw","n":1}`
					if endpoint == openAIImagesEditsEndpoint {
						request = strings.TrimSuffix(request, "}") + `,"images":[{"image_url":"data:image/png;base64,AA=="}]}`
					}
					account := newOpenAIImagesAPIKeyAccount()
					if auth == "oauth" {
						account = directImagesTestAccount()
					}
					c, rec := newOpenAIImagesTestContext(t, []byte(request))
					c.Request.URL.Path = endpoint
					resp := openAIImagesJSONResponse()
					resp.Body = io.NopCloser(strings.NewReader(`{"data":[` + tc.rows + `],"usage":{"output_tokens":3168,"output_tokens_details":{"image_tokens":3168}}}`))
					up := &httpUpstreamRecorder{resp: resp}
					svc := newOpenAIImagesTestService(up)
					parsed, err := svc.ParseOpenAIImagesRequest(c, []byte(request))
					require.NoError(t, err)
					result, err := svc.ForwardImages(context.Background(), c, account, []byte(request), parsed, "")
					require.Len(t, up.requests, 1)
					wire := rec.Body.String()
					count := 0
					if result != nil {
						count = result.ImageCount
					}
					t.Logf("status=%d delivered=%d counted=%d err=%v", rec.Code, len(gjson.Get(wire, "data").Array()), count, err)
					require.Equal(t, tc.count, count)
					require.Len(t, gjson.Get(wire, "data").Array(), tc.count)
					if tc.count == 0 && auth == "oauth" {
						var terminal *OpenAIImagesUpstreamError
						require.ErrorAs(t, err, &terminal)
						require.False(t, IsOpenAIImagesRetryableUpstreamError(terminal))
						require.Equal(t, "false", rec.Header().Get("x-should-retry"))
						return
					}
					require.NoError(t, err)
					require.Equal(t, http.StatusOK, rec.Code)
					if tc.count > 0 {
						require.Equal(t, "AQ==", gjson.Get(wire, "data.0.b64_json").String())
						require.Equal(t, []string{"1536x1024"}, result.ImageOutputSizes)
					} else {
						require.Empty(t, result.ImageOutputSizes)
					}
					require.Equal(t, 3168, result.Usage.ImageOutputTokens)
					groupID := int64(990)
					resolver := newOpenAITokenImageChannelPricingResolverForTest(t, groupID, model)
					group := &Group{ID: groupID, Platform: PlatformOpenAI, ModelPricing: []ChannelModelPricing{{Models: []string{model}, Platform: PlatformOpenAI, BillingMode: BillingModeImage, PerRequestPrice: f64p(.201)}}}
					pricing := &OpenAIGatewayService{billingService: resolver.billingService, resolver: resolver}
					cost, err := pricing.calculateOpenAIRecordUsageCost(context.Background(), result, &APIKey{GroupID: &groupID, Group: group}, []string{model}, .5, .5, 1, 1, UsageTokens{OutputTokens: 3168}, "", nil, false, time.Time{})
					require.NoError(t, err)
					require.InDelta(t, .1005*float64(tc.count), cost.ActualCost, 1e-9)
				})
			}
		}
	}
}

func TestSelectNativeImageDataSkipsStreamingFallback(t *testing.T) {
	_, ok := selectNativeImageData(
		context.Background(),
		[]byte("{\"data\":[{\"b64_json\":\"AQ==\"},{\"b64_json\":\"Aw==\"}]}"),
		&OpenAIImagesRequest{Model: "gpt-image-2.6-sunburst", N: 1, Stream: true},
		false,
	)
	require.False(t, ok)
}

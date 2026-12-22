//go:build unit

package middleware

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestImagesPoolDefaultProbe(t *testing.T) {
	const model = "gpt-image-2"
	for _, test := range []struct {
		name, path, payload, expected string
	}{
		{"default", "/v1/images/generations", `{"prompt":"test"}`, model},
		{"edit", "/images/edits/async", "", model},
		{"empty_edit", "/v1/images/edits", "", ""},
		{"empty", "/images/generations", `{"model":""}`, ""},
		{"null", "/images/generations", `{"model":null}`, ""},
		{"disabled", "/images/generations", `{"prompt":"test"}`, ""},
		{"batch", "/v1/images/batches", `{"prompt":"test"}`, ""},
		{"chat", "/v1/responses", `{"tools":[{"type":"image_generation"}]}`, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			cfg := &config.Config{RunMode: config.RunModeStandard}
			cfg.Gateway.Image26IsolationEnabled = test.name != "disabled"
			primary := &service.Group{ID: 12, Platform: service.PlatformOpenAI, Status: service.StatusActive, AllowImageGeneration: true, RateMultiplier: 0.6}
			other := &service.Group{ID: 14, Platform: service.PlatformOpenAI, Status: service.StatusActive, AllowImageGeneration: true, RateMultiplier: 0.2, ModelAllowlist: service.GroupModelAllowlist{Enabled: true, Models: []string{"gpt-image-2.5"}}}
			groups := &overflowMultiAuthGroupRepo{groups: map[int64]*service.Group{12: primary, 14: other}}
			user := &service.User{ID: 1, Status: service.StatusActive, Balance: 10}
			key := &service.APIKey{ID: 2, UserID: 1, User: user, Group: primary, GroupID: &primary.ID, GroupIDs: []int64{12, 14}}
			keys := service.NewAPIKeyService(nil, &overflowAuthUserRepo{user: user}, groups, nil, &overflowAuthRateRepo{}, nil, cfg)
			router := &deepSeekToolsGroupRouterStub{available: map[int64]bool{12: true}, models: map[int64]string{12: test.expected}}
			keys.SetGroupRouter(router)
			contentType, payload := "application/json", []byte(test.payload)
			if test.payload == "" {
				var buffer bytes.Buffer
				writer := multipart.NewWriter(&buffer)
				require.NoError(t, writer.WriteField("prompt", "test"))
				if test.name == "empty_edit" {
					require.NoError(t, writer.WriteField("model", ""))
				}
				require.NoError(t, writer.Close())
				contentType, payload = writer.FormDataContentType(), buffer.Bytes()
			}
			request, _ := gin.CreateTestContext(httptest.NewRecorder())
			request.Request = httptest.NewRequest(http.MethodPost, test.path, bytes.NewReader(payload))
			request.Request.Header.Set("Content-Type", contentType)
			selected, err := selectAPIKeyRequestGroup(request, keys, nil, cfg, key, false)
			require.NoError(t, err)
			require.Equal(t, primary.ID, *selected.GroupID)
			if test.expected == model {
				require.Equal(t, []int64{12}, router.probed)
			}
			remaining, err := io.ReadAll(request.Request.Body)
			require.NoError(t, err)
			require.Equal(t, payload, remaining)
		})
	}
}

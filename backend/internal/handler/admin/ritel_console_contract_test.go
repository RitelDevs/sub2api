//go:build unit

package admin

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/require"
)

// Compile the operation's actual media schema, keeping component references local.
func consoleSchemas(t *testing.T, path string) func(string) *jsonschema.Schema {
	t.Helper()
	raw, err := os.ReadFile("../../../../contracts/console.openapi.json")
	require.NoError(t, err)
	var doc map[string]any
	require.NoError(t, json.Unmarshal(raw, &doc))
	const resource = "https://ritel.invalid/console.openapi.json"
	compiler := jsonschema.NewCompiler()
	compiler.DefaultDraft(jsonschema.Draft2020)
	compiler.AssertFormat()
	compiler.UseLoader(jsonschema.SchemeURLLoader{})
	require.NoError(t, compiler.AddResource(resource, doc))
	prefix := resource + "#/paths/" + strings.ReplaceAll(path, "/", "~1") + "/"
	return func(operation string) *jsonschema.Schema {
		t.Helper()
		schema, err := compiler.Compile(prefix + operation + "/content/application~1json/schema")
		require.NoError(t, err)
		return schema
	}
}

func consoleResponse(t *testing.T, rec *httptest.ResponseRecorder, status int, schema *jsonschema.Schema) map[string]any {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	require.Contains(t, rec.Header().Get("Content-Type"), "application/json")
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.NoError(t, schema.Validate(body))
	if status != http.StatusOK {
		require.Equal(t, float64(status), body["code"])
	}
	return body
}

func consoleRetailFields(body map[string]any) map[string]any {
	fields := make(map[string]any)
	for key, value := range body["data"].(map[string]any) {
		if strings.HasPrefix(key, "balance_retail_") {
			fields[key] = value
		}
	}
	return fields
}

func TestRitelConsoleContractSettings(t *testing.T) {
	schema := consoleSchemas(t, "/api/v1/admin/settings")
	request := schema("put/requestBody")
	get, put := schema("get/responses/200"), schema("put/responses/200")
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{})
	h.paymentConfigService = service.NewPaymentConfigService(nil, repo, nil)

	// A permissive settings object alone cannot catch a missing or renamed optional field.
	require.NotEmpty(t, request.Examples)
	full, ok := request.Examples[0].(map[string]any)
	require.True(t, ok, "the first PUT example must contain all retail fields")
	require.NotNil(t, request.Ref)
	require.Len(t, request.Ref.Properties, len(full))
	for key := range full {
		require.Contains(t, request.Ref.Properties, key)
	}
	check := func(patch, want map[string]any) {
		t.Helper()
		require.NoError(t, request.Validate(patch))
		updated := consoleResponse(t, doUpdateSettings(t, h, patch, nil), http.StatusOK, put)
		require.Equal(t, want, consoleRetailFields(updated))
		stored := consoleResponse(t, doGetSettings(h), http.StatusOK, get)
		require.Equal(t, want, consoleRetailFields(stored))
	}
	check(full, full)

	patch := map[string]any{"balance_retail_pricing_enabled": false, "balance_retail_fixed_cost_gbp": 0.0}
	want := maps.Clone(full)
	maps.Copy(want, patch)
	check(patch, want)
}

func TestRitelConsoleContractSettingsOmitted(t *testing.T) {
	schema := consoleSchemas(t, "/api/v1/admin/settings")
	h, _ := newStepUpSwitchTestHandler(t, map[string]string{})
	other := map[string]any{"site_name": "Example"}
	require.NoError(t, schema("put/requestBody").Validate(other))
	read := consoleResponse(t, doGetSettings(h), http.StatusOK, schema("get/responses/200"))
	require.Empty(t, consoleRetailFields(read))
	updated := consoleResponse(t, doUpdateSettings(t, h, other, nil), http.StatusOK, schema("put/responses/200"))
	require.Empty(t, consoleRetailFields(updated))
	rec := doUpdateSettings(t, h, map[string]any{"balance_retail_pricing_enabled": false}, nil)
	body := consoleResponse(t, rec, http.StatusServiceUnavailable, schema("put/responses/503"))
	require.Equal(t, "SERVICE_UNAVAILABLE", body["reason"])
}

func TestRitelConsoleContractSettingsUnsetRate(t *testing.T) {
	schema := consoleSchemas(t, "/api/v1/admin/settings")
	h, repo := newStepUpSwitchTestHandler(t, map[string]string{})
	h.paymentConfigService = service.NewPaymentConfigService(nil, repo, nil)
	body := consoleResponse(t, doGetSettings(h), http.StatusOK, schema("get/responses/200"))
	const rate = "balance_retail_fx_usd_per_gbp"
	value := body["data"].(map[string]any)[rate]
	require.Equal(t, 0.0, value)
	patch := map[string]any{rate: value}
	require.Error(t, schema("put/requestBody").Validate(patch))
	rec := doUpdateSettings(t, h, patch, nil)
	failure := consoleResponse(t, rec, http.StatusBadRequest, schema("put/responses/400"))
	require.Equal(t, "INVALID_RETAIL_PRICING_CONFIG", failure["reason"])
}

func TestRitelConsoleContractRealtime(t *testing.T) {
	const path = "/api/v1/admin/dashboard/realtime"
	schema := consoleSchemas(t, path)("get/responses/200")
	read := func(ops *service.OpsService) map[string]any {
		t.Helper()
		dashboard := service.ProvideDashboardService(nil, nil, nil, nil, ops)
		router := gin.New()
		router.GET(path, NewDashboardHandler(dashboard, nil).GetRealtimeMetrics)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return consoleResponse(t, rec, http.StatusOK, schema)["data"].(map[string]any)
	}
	unknown := read(nil)
	require.NotContains(t, unknown, "enabled")
	require.Equal(t, false, unknown["available"])

	settings := &settingHandlerRepoStub{values: map[string]string{service.SettingKeyOpsRealtimeMonitoringEnabled: "false"}}
	ops := service.NewOpsService(&realtimeWindowRepo{}, settings, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	require.Equal(t, false, read(ops)["enabled"])
	settings.values[service.SettingKeyOpsRealtimeMonitoringEnabled] = "true"
	partial := read(ops)
	require.Equal(t, true, partial["enabled"])
	require.Equal(t, true, partial["partial"])
	require.Equal(t, "available", partial["availability"].(map[string]any)["requests_per_minute"])
}

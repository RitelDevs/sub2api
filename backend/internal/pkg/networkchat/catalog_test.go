package networkchat

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/tidwall/gjson"
)

func TestCatalogBridgeGeminiTools(t *testing.T) {
	original := []byte(`{"tools":[{"functionDeclarations":[{"name":"local"}]},{"googleSearch":{}},{"urlContext":{"max_uses":2}},{"networkWeather":{}},{"networkFinance":{}},{"networkImageSearch":{}},{"networkFindInPage":{}}],"toolConfig":{"functionCallingConfig":{"mode":"ANY"}}}`)
	chat := []byte(`{"model":"keep","messages":[{"role":"user","content":"keep"}],"stream":true,"tools":[{"type":"function","function":{"name":"local","description":"existing","parameters":{"type":"object"}}}],"tool_choice":"required"}`)
	bridged, err := BridgeGeminiTools(original, chat)
	if err != nil {
		t.Fatal(err)
	}
	expected := []string{"function", "web_search", "web_fetch", "network_weather", "network_finance", "network_image_search", "network_find_in_page"}
	if len(gjson.GetBytes(bridged, "tools").Array()) != len(expected) {
		t.Fatalf("bad tools: %s", bridged)
	}
	for index, tool := range gjson.GetBytes(bridged, "tools").Array() {
		if tool.Get("type").Str != expected[index] {
			t.Fatalf("unexpected projected type %s", tool.Raw)
		}
	}
	for _, field := range []string{"messages", "model", "stream", "tools.0", "tool_choice"} {
		if gjson.GetBytes(chat, field).Raw != gjson.GetBytes(bridged, field).Raw {
			t.Fatalf("changed %s: %s", field, bridged)
		}
	}
	var declarations []string
	plan, err := Prepare(Chat, bridged, func(operation, decl string) bool {
		declarations = append(declarations, decl)
		return operation == "search"
	})
	if err != nil || plan == nil || len(plan.Names) != 5 || plan.Names["sub2api_net_fetch"] != "fetch" || plan.Limit != 2 || strings.Join(declarations, ",") != "web_search,web_fetch" {
		t.Fatalf("capability decision changed: %+v %v %v", plan, err, declarations)
	}
	if gjson.GetBytes(plan.Final, "tools.1.type").Str != "web_search" || gjson.GetBytes(plan.Final, "tools.0.function.name").Str != "local" || gjson.GetBytes(plan.Final, "tool_choice").Str != "auto" {
		t.Fatalf("invalid final tools: %s", plan.Final)
	}
}

func TestCatalogBridgeGeminiExplicitAndNative(t *testing.T) {
	for _, test := range []struct{ key, kind string }{
		{"google_search", "web_search"}, {"url_context", "web_fetch"}, {"networkSearch", "network_search"}, {"networkFetch", "network_fetch"},
	} {
		original := []byte(`{"tools":[{"` + test.key + `":{}}],"tool_config":{"function_calling_config":{"mode":"ANY"}}}`)
		bridged, err := BridgeGeminiTools(original, []byte(`{"messages":[]}`))
		if err != nil || gjson.GetBytes(bridged, "tools.0.type").Str != test.kind || gjson.GetBytes(bridged, "tool_choice").Str != "required" {
			t.Fatalf("invalid bridge: %s %v", bridged, err)
		}
		plan, err := Prepare(Chat, bridged, func(string, string) bool { return true })
		if err != nil || (plan != nil) != strings.HasPrefix(test.kind, "network_") {
			t.Fatalf("bad native precedence %s: %v", test.key, err)
		}
	}
}

func TestCatalogBridgeGeminiNoNetwork(t *testing.T) {
	chat := []byte(`{ "messages" : [] }`)
	for _, raw := range []string{
		`{}`, `{"tools":[]}`, `{"tools":[{"functionDeclarations":[{"name":"web_search"}]}]}`,
		`{"tools":[{"googleSearch":{}}],"toolConfig":{"functionCallingConfig":{"mode":"NONE"}}}`,
		`{"tools":[{"networkSearch":{}}],"tool_config":{"function_calling_config":{"mode":"none"}}}`,
	} {
		result, err := BridgeGeminiTools([]byte(raw), chat)
		if err != nil || !bytes.Equal(result, chat) {
			t.Fatalf("unexpected change: %s %v", result, err)
		}
	}
}

func TestCatalogBridgeGeminiKeepsNonFunctionTools(t *testing.T) {
	chat := []byte(`{"tools":[{"type":"code_execution"}]}`)
	result, err := BridgeGeminiTools([]byte(`{"tools":[{"networkWeather":{}}]}`), chat)
	if err != nil || gjson.GetBytes(result, "tools.0.type").Str != "code_execution" || gjson.GetBytes(result, "tools.1.type").Str != "network_weather" {
		t.Fatalf("lost Chat tool: %s %v", result, err)
	}
}

func TestCatalogBridgeGeminiRestrictions(t *testing.T) {
	for _, raw := range []string{
		`{"tools":[{"googleSearch":{"excludeDomains":["example.com"]}}]}`,
		`{"tools":[{"networkWeather":{"external_web_access":false}}]}`,
		`{"tools":[{"googleSearch":{}},{"networkSearch":{}}]}`,
		`{"tools":[{"urlContext":{}}],"toolConfig":{"functionCallingConfig":{"mode":"ANY","allowedFunctionNames":["local"]}}}`,
		`{"tools":[{"googleSearch":{}}],"toolConfig":{"functionCallingConfig":{"mode":"VALIDATED"}}}`,
		`{"tools":[{"networkFinance":{}}],"toolConfig":{"retrievalConfig":{"latLng":{}}}}`,
		`{"tools":[{"googleSearch":{}}],"toolConfig":{"functionCallingConfig":{"unknown":true}}}`,
	} {
		if output, err := BridgeGeminiTools([]byte(raw), []byte(`{}`)); err == nil || output != nil {
			t.Fatalf("discarded restriction: %s", raw)
		}
	}
	if output, err := BridgeGeminiTools([]byte(`{"tools":[{"googleSearch":{}}]}`), []byte(`{"tools":[{"type":"function","function":{"name":"web_search"}}]}`)); err == nil || output != nil {
		t.Fatal("did not reject projected name collision")
	}
}

func TestCatalogRewrite(t *testing.T) {
	for _, test := range []struct {
		protocol                        Protocol
		raw, operation, decl, firstPath string
	}{
		{Chat, `"web_search_options":{}`, "search", "web_search_options", "tools.0.function"},
		{Chat, `"tools":[{"type":"deepseek_web_search"}]`, "search", "deepseek_web_search", "tools.0.function"},
		{Chat, `"tools":[{"type":"deepseek_read_url"}]`, "fetch", "deepseek_read_url", "tools.0.function"},
		{Responses, `"tools":[{"type":"web_search_preview_2025_03_11"}]`, "search", "web_search_preview_2025_03_11", "tools.0"},
		{Responses, `"tools":[{"type":"web_search_2025_08_26"}]`, "search", "web_search_2025_08_26", "tools.0"},
		{Messages, `"tools":[{"type":"web_search_20250305","name":"web_search"}]`, "search", "web_search_20250305", "tools.0"},
		{Messages, `"tools":[{"type":"web_fetch_20250910","name":"web_fetch"}]`, "fetch", "web_fetch_20250910", "tools.0"},
		{Gemini, `"tools":[{"googleSearch":{}}]`, "search", "googleSearch", "tools.0.functionDeclarations.0"},
		{Gemini, `"tools":[{"google_search":{}}]`, "search", "google_search", "tools.0.functionDeclarations.0"},
		{Gemini, `"tools":[{"urlContext":{}}]`, "fetch", "urlContext", "tools.0.functionDeclarations.0"},
	} {
		t.Run(test.decl, func(t *testing.T) {
			wire := `{"model":"keep","stream":true,"messages":[{"content":"keep"}],"metadata":{"id":9007199254740993},` + test.raw + `}`
			for _, supported := range []bool{true, false} {
				body := []byte(wire)
				var called bool
				plan, err := Prepare(test.protocol, body, func(operation, decl string) bool {
					called = true
					if operation != test.operation || decl != test.decl {
						t.Fatalf("capability lookup %q / %q", operation, decl)
					}
					return supported
				})
				if !called || err != nil || string(body) != wire {
					t.Fatalf("invalid preparation %v", err)
				}
				if supported {
					if plan != nil {
						t.Fatal("native tool replaced")
					}
					continue
				}
				if plan == nil || plan.Protocol != test.protocol || plan.Limit != 4 {
					t.Fatalf("invalid plan: %+v", plan)
				}
				name := "sub2api_net_" + test.operation
				if len(plan.Names) != 1 || plan.Names[name] != test.operation || gjson.GetBytes(plan.First, test.firstPath+".name").Str != name {
					t.Fatalf("bad first round: %s", plan.First)
				}
				key := "parameters"
				if test.protocol == Messages {
					key = "input_schema"
				}
				if !gjson.GetBytes(plan.First, test.firstPath+"."+key+".properties").IsObject() {
					t.Fatalf("missing schema %s", plan.First)
				}
				if gjson.GetBytes(plan.Final, "tools").Exists() || gjson.GetBytes(plan.Final, "web_search_options").Exists() || gjson.GetBytes(plan.First, "web_search_options").Exists() {
					t.Fatalf("hosted declaration retained: %s", plan.Final)
				}
				for _, out := range [][]byte{plan.First, plan.Final} {
					if !json.Valid(out) || gjson.GetBytes(out, "model").Str != "keep" || !gjson.GetBytes(out, "stream").Bool() || gjson.GetBytes(out, "messages.0.content").Str != "keep" || gjson.GetBytes(out, "metadata.id").Raw != "9007199254740993" {
						t.Fatalf("other fields changed: %s", out)
					}
				}
			}
		})
	}
}

func TestCatalogExplicitTools(t *testing.T) {
	for _, test := range []struct {
		protocol Protocol
		body     string
	}{
		{Gemini, `{"tools":[{"networkSearch":{}},{"networkFetch":{}},{"networkFindInPage":{}},{"networkImageSearch":{}},{"networkWeather":{}},{"networkFinance":{}}]}`},
		{Responses, `{"tools":[{"type":"network_search"},{"type":"network_fetch"},{"type":"network_find_in_page"},{"type":"network_image_search"},{"type":"network_weather"},{"type":"network_finance"}]}`},
	} {
		plan, err := Prepare(test.protocol, []byte(test.body), func(string, string) bool { t.Fatal("explicit tools cannot use native fallback"); return true })
		if err != nil || plan == nil || len(plan.Names) != 6 {
			t.Fatalf("bad explicit tool plan %v %v", plan, err)
		}
		for _, operation := range []string{"search", "fetch", "find_in_page", "image_search", "weather", "finance"} {
			if plan.Names["sub2api_net_"+operation] != operation {
				t.Errorf("missing operation %s", operation)
			}
		}
	}
}

func TestCatalogNoInterception(t *testing.T) {
	for _, test := range []struct {
		protocol Protocol
		body     string
	}{
		{Chat, `{"messages":[{"role":"user","content":"please search"}]}`},
		{Chat, `{"tools":[{"type":"function","function":{"name":"web_search"}}]}`},
		{Responses, `{"tools":[{"type":"function","name":"network_weather"}]}`},
		{Messages, `{"tools":[{"name":"web_search","input_schema":{"type":"object"}}]}`},
		{Gemini, `{"tools":[{"functionDeclarations":[{"name":"googleSearch"}]}]}`},
		{Chat, `{"tools":[{"type":"web_search"}],"tool_choice":"none"}`},
		{Messages, `{"tools":[{"type":"network_finance"}],"tool_choice":{"type":"none"}}`},
		{Chat, `{"tools":[{"type":"web_search"},{"type":"function","function":{"name":"mine"}}],"tool_choice":{"type":"function","function":{"name":"mine"}}}`},
		{Gemini, `{"tools":[{"networkFinance":{}}],"toolConfig":{"functionCallingConfig":{"mode":"NONE"}}}`},
		{Gemini, `{"tools":[{"networkWeather":{}}],"tool_config":{"function_calling_config":{"mode":"NONE"}}}`},
	} {
		if plan, err := Prepare(test.protocol, []byte(test.body), nil); err != nil || plan != nil {
			t.Errorf("unexpected rewrite: %s %v", test.body, err)
		}
	}
}

func TestCatalogRejectsUnsafeDeclarations(t *testing.T) {
	for _, test := range []struct {
		protocol Protocol
		body     string
	}{
		{Chat, `{"web_search_options":{"user_location":{"city":"Tokyo"}}}`},
		{Responses, `{"tools":[{"type":"web_search","filters":{"allowed_domains":["example.com"]}}]}`},
		{Responses, `{"tools":[{"type":"web_search","external_web_access":false}]}`},
		{Messages, `{"tools":[{"type":"web_fetch","blocked_domains":["example.com"]}]}`},
		{Responses, `{"tools":[{"type":"web_search"},{"type":"network_search"}]}`},
		{Chat, `{"web_search_options":{},"tools":[{"type":"web_search"}]}`},
		{Messages, `{"tools":[{"type":"web_search","name":"lookup"},{"name":"lookup","input_schema":{}}]}`},
		{Chat, `{"tools":[{"type":"web_search"},{"type":"function","function":{"name":"sub2api_net_search"}}]}`},
		{Gemini, `{"tools":[{"networkSearch":{}},{"function_declarations":[{"name":"sub2api_net_fetch"}]}]}`},
		{Gemini, `{"tools":[{"googleSearch":{},"networkWeather":{}}]}`},
		{Gemini, `{"tools":[{"googleSearch":{"excludeDomains":["example.com"]}}]}`},
		{Gemini, `{"tools":[{"networkFinance":{}}],"toolConfig":{"functionCallingConfig":{"mode":"ANY","allowedFunctionNames":["lookup"]}}}`},
		{Responses, `{"tools":[{"type":"network_fetch"}],"max_tool_calls":0}`},
		{Messages, `{"tools":[{"type":"web_search","max_uses":"2"}]}`},
		{Messages, `{"tools":[{"type":"web_search","max_uses":1,"max_uses":2}]}`},
		{Chat, `{"tools":[{"type":"network_weather"},{"type":"function","function":{"name":"custom","name":"sub2api_net_weather"}}]}`},
	} {
		if plan, err := Prepare(test.protocol, []byte(test.body), nil); err == nil || plan != nil {
			t.Errorf("accepted %s", test.body)
		}
	}
}

func TestCatalogChoiceOnlyAuthorizesRequestedOperation(t *testing.T) {
	plan, err := Prepare(Messages, []byte(`{"tools":[{"type":"web_search_20250305","name":"web_search","max_uses":2},{"type":"network_finance"}],"tool_choice":{"type":"tool","name":"web_search"}}`), nil)
	if err != nil || plan == nil || len(plan.Names) != 1 || plan.Names["sub2api_net_search"] != "search" || plan.Limit != 2 {
		t.Fatalf("named tool expanded permissions: %+v %v", plan, err)
	}
}

func TestCatalogChoiceAndMixedTools(t *testing.T) {
	raw := []byte(`{"tools":[{"type":"web_search_20250305","name":"web_search","max_uses":2},{"type":"web_fetch","name":"web_fetch"},{"name":"mine","input_schema":{"type":"object"}}],"tool_choice":{"type":"tool","name":"web_search"},"max_tool_calls":1}`)
	plan, err := Prepare(Messages, raw, func(operation, decl string) bool { return operation == "fetch" })
	if err != nil || plan == nil || plan.Limit != 1 || len(plan.Names) != 1 {
		t.Fatalf("plan=%+v err=%v", plan, err)
	}
	if gjson.GetBytes(plan.First, "tool_choice.name").Str != "sub2api_net_search" || !gjson.GetBytes(plan.First, "tool_choice.disable_parallel_tool_use").Bool() {
		t.Fatalf("choice: %s", plan.First)
	}
	if gjson.GetBytes(plan.Final, "tool_choice.type").Str != "auto" || gjson.GetBytes(plan.Final, "tools.0.name").Str != "web_fetch" || gjson.GetBytes(plan.Final, "tools.1.name").Str != "mine" || strings.Contains(string(plan.Final), "web_search") {
		t.Fatalf("final: %s", plan.Final)
	}
	plan, err = Prepare(Responses, []byte(`{"tools":[{"type":"web_search_preview"}],"tool_choice":{"type":"web_search_preview"}}`), nil)
	if err != nil || plan == nil || gjson.GetBytes(plan.First, "tool_choice.name").Str != "sub2api_net_search" || gjson.GetBytes(plan.First, "parallel_tool_calls").Raw != "false" || gjson.GetBytes(plan.Final, "tool_choice").Exists() {
		t.Fatalf("responses: %+v %v", plan, err)
	}
	plan, err = Prepare(Gemini, []byte(`{"tools":[{"networkWeather":{}},{"functionDeclarations":[{"name":"local"}]}],"toolConfig":{"functionCallingConfig":{"mode":"ANY"}}}`), nil)
	if err != nil || plan == nil || gjson.GetBytes(plan.Final, "toolConfig.functionCallingConfig.mode").Str != "AUTO" || gjson.GetBytes(plan.Final, "tools.0.functionDeclarations.0.name").Str != "local" {
		t.Fatalf("gemini: %+v %v", plan, err)
	}
}

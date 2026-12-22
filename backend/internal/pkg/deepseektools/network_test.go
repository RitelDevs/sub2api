package deepseektools

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

const (
	findInput  = `{"url":"https://www.iana.org/help/example-domains","pattern":"RFC 2606"}`
	findOutput = `Example Domains (https://www.iana.org/help/example-domains)
citeturn0view0 [wordlim: 200] Source: find({"pattern":"RFC 2606"}); Total lines: 42
L0: * 【0†Domains】
L4: As described in 【2†RFC 2606】, example domains are reserved.
Other (https://example.com/other)
L1: RFC 2606 on the wrong page`
	imageInput  = `{"query":"humpback whales","count":1}`
	imageOutput = `Whales and Dolphins (https://dlnr.hawaii.gov/dar/)
citeturn0image0
Image URL: https://dlnr.hawaii.gov/dar/whale.png# Humpback Whale Blow

A humpback whale surfaces.
Other (https://example.com/)
citeturn0image1
Image URL: https://example.com/other.jpg`
	weatherInput  = `{"location":"Tokyo, Japan"}`
	weatherOutput = `citeturn0forecast0 Weather for Tokyo, Japan, Japan:
Current Conditions: Snow, 34°F (1°C)
Daily Forecast:
Sunday, December 20: Cooler with rain, High: 47°F (9°C), Low: 34°F (1°C)`
	financeInput  = `{"ticker":"MSFT","type":"equity","market":"USA"}`
	financeOutput = `citeturn0finance0 Microsoft Corporation (MSFT) is a equity in the USA market. The price is 452.15 USD currently with a change of 13.12000 (2.98725%) from the previous close.`
)

func TestNetworkAlphaRoundTrip(t *testing.T) {
	for _, test := range []struct {
		operation, input, command, output, expected string
		params                                      map[string]string
	}{
		{"find_in_page", findInput, "find", findOutput, `"matches":[{"line":4,"text":"As described in RFC 2606, example domains are reserved."}]`, map[string]string{"ref_id": "https://www.iana.org/help/example-domains", "pattern": "RFC 2606"}},
		{"image_search", imageInput, "image_query", imageOutput, `"image_url":"https://dlnr.hawaii.gov/dar/whale.png"`, map[string]string{"q": "humpback whales"}},
		{"weather", weatherInput, "weather", weatherOutput, `Current Conditions: Snow`, map[string]string{"location": "Tokyo, Japan"}},
		{"finance", financeInput, "finance", financeOutput, `452.15 USD`, map[string]string{"ticker": "MSFT", "type": "equity", "market": "USA"}},
	} {
		t.Run(test.operation, func(t *testing.T) {
			request := mustRequest(t, test.operation, test.input)
			body, err := request.AlphaBody("gpt-6.3-astra")
			if err != nil {
				t.Fatal(err)
			}
			var envelope struct {
				Commands map[string]json.RawMessage `json:"commands"`
			}
			var params []map[string]string
			if json.Unmarshal(body, &envelope) != nil || len(envelope.Commands) != 2 || string(envelope.Commands["response_length"]) != `"long"` || json.Unmarshal(envelope.Commands[test.command], &params) != nil || len(params) != 1 || !reflect.DeepEqual(params[0], test.params) {
				t.Fatalf("bad commands: %s", body)
			}
			raw := alphaJSON(t, test.output, []any{})
			for _, backend := range []ResponseBackend{BackendAuto, BackendNativeAlpha} {
				var usable bool
				if backend == BackendAuto {
					body, usable, err = AdaptResponse(raw, request)
				} else {
					body, usable, err = AdaptResponseFrom(raw, request, backend)
				}
				if !usable || err != nil || !strings.Contains(string(body), test.expected) || !strings.Contains(string(body), `"provider":"openai"`) {
					t.Fatalf("unusable result %s: %v", body, err)
				}
				for _, leak := range []string{"SECRET", "encrypted_output", "turn0", "wrong page", "other.jpg", "wordlim"} {
					if strings.Contains(string(body), leak) {
						t.Fatalf("leaked %q: %s", leak, body)
					}
				}
			}
			if raw, usable, err := AdaptResponseFrom(raw, request, BackendResponsesWebSearch); err == nil || usable || raw != nil {
				t.Fatalf("accepted PAT: %s", raw)
			}
		})
	}
}

func TestNetworkRequestsFailClosed(t *testing.T) {
	for operation, inputs := range map[string][]string{
		"find_in_page": {`{"url":"http://localhost","pattern":"x"}`, `{"url":"https://server","pattern":"x"}`, `{"url":"https://example.com/","pattern":""}`, `{"url":"http://10.0.0.1","pattern":"x"}`},
		"image_search": {`{"query":"x","count":0}`, `{"query":"x","count":null}`, `{"query":"x","count":51}`, `{"query":"x","commands":{}}`, `{"query":"\u0000x"}`},
		"weather":      {`{"location":true}`, `{"location":"  "}`, `{"location":"x","model":"m"}`, `{"location":"` + strings.Repeat("界", 129) + `"}`},
		"finance":      {`{"ticker":"☀","type":"equity","market":"USA"}`, `{"ticker":"MSFT","type":"other","market":"USA"}`, `{"ticker":"MSFT","type":"equity"}`},
	} {
		for _, input := range inputs {
			if _, err := ParseRequest(operation, []byte(input)); err == nil {
				t.Fatalf("accepted %s %s", operation, input)
			}
		}
	}
	request := mustRequest(t, "find_in_page", findInput)
	request.URL = "http://metadata.google.internal/"
	if _, err := request.AlphaBody("model"); err == nil {
		t.Fatal("did not validate mutated URL")
	}
}

func TestNetworkResultErrors(t *testing.T) {
	for _, test := range []struct{ operation, input, output string }{
		{"find_in_page", findInput, strings.Replace(findOutput, "iana.org", "other.org", 1)},
		{"find_in_page", findInput, `Example Domains (https://www.iana.org/help/example-domains)
L0: Error: failed to open`},
		{"image_search", imageInput, `Whales (https://example.com/)
Image URL: http://127.0.0.1/private`},
		{"image_search", imageInput, "Error parsing function call: unsupported\n" + imageOutput},
		{"weather", weatherInput, "Weather for Tokyo:\nNo data"},
		{"weather", weatherInput, strings.Replace(weatherOutput, "Tokyo", "Osaka", 1) + "\nTravel to Tokyo"},
		{"weather", weatherInput, "Weather for Tokyo:\nNo data\nWeather for Osaka:\nHigh: 45°F"},
		{"weather", `{"location":"York"}`, "Weather for New York, USA:\nHigh: 45°F"},
		{"weather", `{"location":"北京，中国"}`, "Weather for 上海, 中国:\nHigh: 45°F"},
		{"finance", financeInput, strings.Replace(financeOutput, "MSFT", "AAPL", 1)},
		{"finance", financeInput, strings.Replace(financeOutput, "USA market", "CAN market", 1)},
		{"finance", financeInput, "Error parsing function call: invalid\n" + financeOutput},
	} {
		request := mustRequest(t, test.operation, test.input)
		if body, ok, err := AdaptResponseFrom(alphaJSON(t, test.output, []any{}), request, BackendNativeAlpha); err == nil || ok || body != nil {
			t.Fatalf("unexpected success %s: %s", test.operation, body)
		}
	}
	request := mustRequest(t, "weather", weatherInput)
	if body, ok, err := AdaptResponseFrom(alphaJSON(t, weatherOutput, []any{map[string]string{"error": "denied"}}), request, BackendNativeAlpha); err == nil || ok || body != nil {
		t.Fatalf("ignored embedded error %s", body)
	}
}

func TestNetworkCompatibleLocationAndMarket(t *testing.T) {
	for _, test := range []struct{ operation, input, output string }{
		{"weather", weatherInput, "Weather for TOKYO:\nHigh: 45°F"},
		{"weather", `{"location":" New  York, NY "}`, "Weather for New York, New York, USA:\nHigh: 45°F"},
		{"weather", `{"location":"东京"}`, weatherOutput},
		{"finance", financeInput, "Microsoft (MSFT). The price is 452.15 USD."},
		{"finance", financeInput, strings.Replace(financeOutput, "USA market", "us market", 1)},
		{"finance", financeInput, strings.Replace(financeOutput, "USA market", "usa market", 1)},
	} {
		request := mustRequest(t, test.operation, test.input)
		if body, usable, err := AdaptResponseFrom(alphaJSON(t, test.output, nil), request, BackendNativeAlpha); err != nil || !usable || body == nil {
			t.Errorf("rejected compatible response %s: %v", test.output, err)
		}
	}
}

func TestNetworkEmptyResultsAndLimits(t *testing.T) {
	request := mustRequest(t, "find_in_page", findInput)
	request.Pattern = "missing"
	body, ok, err := AdaptResponseFrom(alphaJSON(t, findOutput, []any{}), request, BackendNativeAlpha)
	if err != nil || ok || !strings.Contains(string(body), `"matches":[]`) {
		t.Fatalf("no match: %s %v", body, err)
	}
	request = mustRequest(t, "image_search", imageInput)
	body, ok, err = AdaptResponseFrom(alphaJSON(t, "No results found.", []any{}), request, BackendNativeAlpha)
	if err != nil || ok || !strings.Contains(string(body), `"results":[]`) {
		t.Fatalf("empty search: %s %v", body, err)
	}
	request = mustRequest(t, "weather", weatherInput)
	body, ok, err = AdaptResponseFrom(alphaJSON(t, weatherOutput+strings.Repeat("雪", maxFieldBytes), nil), request, BackendNativeAlpha)
	if err != nil || !ok || len(body) > maxOutputBytes || !json.Valid(body) || !strings.Contains(string(body), `"truncated":true`) {
		t.Fatalf("failed to bound output: %v", err)
	}
}

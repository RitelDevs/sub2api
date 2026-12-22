package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNativeChatNetworkToolDeepSeek(test *testing.T) {
	for _, wire := range []string{APIProtocolChatCompletions, APIProtocolAnthropic, APIProtocolResponses, APIProtocolAdaptive} {
		account := &Account{Platform: PlatformDeepseek, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_protocol": wire}, Extra: map[string]any{"deepseek_tools_mode": "force_unsupported"}}
		for _, inbound := range []string{"messages", "chat", "responses"} {
			want := inbound == "chat" || wire != APIProtocolChatCompletions
			require.Equal(test, want, account.NativeChatNetworkTool(inbound, "deepseek-chat", "search", "deepseek_web_search"), "%s to %s", inbound, wire)
			require.Equal(test, want, account.NativeChatNetworkTool(inbound, "deepseek-chat", "fetch", "deepseek_read_url"), "%s to %s", inbound, wire)
			require.False(test, account.NativeChatNetworkTool(inbound, "deepseek-chat", "search", "web_search"))
		}
	}
}

func TestNativeChatNetworkToolRelayOverride(test *testing.T) {
	const relay = "https://api.deepseek.com.relay.invalid"
	account := &Account{Platform: PlatformDeepseek, Type: AccountTypeAPIKey, Credentials: map[string]any{
		"api_protocol":  APIProtocolAdaptive,
		"api_base_urls": map[string]any{APIProtocolChatCompletions: relay, APIProtocolResponses: relay, APIProtocolAnthropic: "https://api.deepseek.com/anthropic"},
	}, Extra: map[string]any{"deepseek_tools_supported": true, "deepseek_tools_mode": "force_supported"}}
	require.False(test, account.NativeChatNetworkTool("chat", "deepseek-chat", "search", "deepseek_web_search"))
	require.False(test, account.NativeChatNetworkTool("responses", "deepseek-chat", "fetch", "deepseek_read_url"))
	require.True(test, account.NativeChatNetworkTool("messages", "deepseek-chat", "search", "deepseek_web_search"))
	account.Extra["network_tools_native"] = map[string]any{"search": false, "fetch": true}
	require.False(test, account.NativeChatNetworkTool("messages", "deepseek-chat", "search", "deepseek_web_search"))
	require.True(test, account.NativeChatNetworkTool("responses", "deepseek-chat", "fetch", "deepseek_read_url"))
	account.Extra["network_tools_native"] = map[string]any{"search": "true"}
	require.False(test, account.NativeChatNetworkTool("chat", "deepseek-chat", "search", "deepseek_web_search"))
	account.Extra["network_tools_native"] = map[string]bool{"search": true, "fetch": true}
	account.Credentials["api_protocol"] = APIProtocolChatCompletions
	account.Credentials["base_url"] = relay
	require.True(test, account.NativeChatNetworkTool("chat", "deepseek-chat", "search", "deepseek_web_search"))
	require.False(test, account.NativeChatNetworkTool("messages", "deepseek-chat", "search", "deepseek_web_search"))
	require.False(test, account.NativeChatNetworkTool("responses", "deepseek-chat", "fetch", "deepseek_read_url"))
}

func TestNativeChatNetworkToolProtocolMatrix(test *testing.T) {
	for _, sample := range []struct {
		platform, inbound, operation, kind string
		want                               bool
	}{
		{PlatformOpenAI, "chat", "search", "web_search_options", true},
		{PlatformOpenAI, "responses", "search", "web_search_preview", true},
		{PlatformOpenAI, "messages", "search", "web_search_20250305", true},
		{PlatformOpenAI, "messages", "fetch", "web_fetch_20250910", false},
		{PlatformOpenAI, "chat", "search", "deepseek_web_search", false},
		{PlatformAnthropic, "messages", "search", "web_search_20250305", true},
		{PlatformAnthropic, "messages", "fetch", "web_fetch_20250910", true},
		{PlatformAnthropic, "responses", "search", "web_search", true},
		{PlatformAnthropic, "messages", "search", "function", false},
		{PlatformGemini, "gemini", "search", "googleSearch", true},
		{PlatformGemini, "gemini", "search", "google_search", true},
		{PlatformGemini, "gemini", "fetch", "urlContext", true},
		{PlatformGemini, "gemini", "fetch", "url_context", true},
		{PlatformGemini, "messages", "search", "web_search_20250305", true},
		{PlatformGemini, "messages", "fetch", "web_fetch_20250910", false},
		{PlatformGemini, "gemini", "weather", "networkWeather", false},
		{PlatformGrok, "responses", "search", "web_search", true},
	} {
		account := &Account{Platform: sample.platform, Type: AccountTypeAPIKey}
		require.Equal(test, sample.want, account.NativeChatNetworkTool(sample.inbound, "model", sample.operation, sample.kind), "%+v", sample)
		account.Extra = map[string]any{"network_tools_native": map[string]any{sample.operation: false}}
		require.False(test, account.NativeChatNetworkTool(sample.inbound, "model", sample.operation, sample.kind))
	}
	gemini := &Account{Platform: PlatformGemini, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_protocol": APIProtocolChatCompletions}, Extra: map[string]any{"network_tools_native": map[string]bool{"search": true}}}
	require.False(test, gemini.NativeChatNetworkTool("gemini", "gemini-test", "search", "googleSearch"))
	openai := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Extra: map[string]any{"openai_responses_supported": false}}
	require.False(test, openai.NativeChatNetworkTool("responses", "test", "search", "web_search"))
	require.False(test, openai.NativeChatNetworkTool("messages", "test", "search", "web_search_20250305"))
}

func TestUnsafeNetworkChatHistory(test *testing.T) {
	account := &Account{Platform: PlatformDeepseek}
	for _, raw := range []string{
		`{"input":[{"type":"web_search_call","signature":"signed"}]}`,
		`{"messages":[{"role":"assistant","content":[{"type":"web_fetch_tool_result","kind":"read_link"}]}]}`,
		`{"messages":[{"role":"assistant","content":[{"type":"server_tool_use","name":"deepseek_read_url"}]}]}`,
		`{"messages":[{"role":"assistant","server_tool_calls":[{"signature":"signed"}]}]}`,
	} {
		require.True(test, account.UnsafeNetworkChatHistory([]byte(raw)), raw)
	}
	for _, raw := range []string{
		`{"input":[{"type":"web_search_call","status":"completed"}]}`,
		`{"tools":[{"type":"deepseek_web_search"}],"messages":[{"role":"assistant","content":[{"type":"thinking","signature":"signed"}]}]}`,
		`{"messages":[{"role":"assistant","tool_calls":[{"type":"function","function":{"name":"deepseek_web_search"}}]}]}`,
	} {
		require.False(test, account.UnsafeNetworkChatHistory([]byte(raw)), raw)
	}
}

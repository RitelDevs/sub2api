package service

import (
	"errors"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
	"github.com/tidwall/gjson"
)

var ErrNetworkToolTurn = errors.New("network tool turn failed")

func (account *Account) NativeChatNetworkTool(protocol, model, operation, declaration string) bool {
	if account == nil || (operation != "search" && operation != "fetch") {
		return false
	}
	var inbound string
	switch protocol {
	case "messages":
		inbound = APIProtocolAnthropic
	case "chat":
		inbound = APIProtocolChatCompletions
	case "responses":
		inbound = APIProtocolResponses
	case "gemini":
		inbound = APIProtocolGemini
	default:
		return false
	}
	mapped := normalizeOpenAIModelForUpstream(account, resolveOpenAIForwardModel(account, model, ""))
	upstream := account.networkChatProtocol(inbound, mapped)
	if upstream == APIProtocolChatCompletions && inbound != APIProtocolChatCompletions || inbound == APIProtocolGemini && upstream != APIProtocolGemini {
		return false
	}
	native, overridden := account.networkChatOverride(operation)
	if overridden && !native {
		return false
	}
	if apicompat.IsDeepSeekWebTool(declaration) {
		if (operation == "search") != (declaration == "deepseek_web_search") || inbound == APIProtocolGemini {
			return false
		}
		if account.Platform != PlatformDeepseek {
			return inbound == APIProtocolAnthropic && account.IsAnthropicPayloadPassthroughEnabled() && (native || isDeepseekOfficialHost(account.GetBaseURL()))
		}
		base := account.GetOpenAIBaseURL()
		if account.IsAdaptiveAPIProtocol() {
			base = account.GetCNProtocolBaseURL(upstream)
		} else if upstream == APIProtocolAnthropic {
			base = account.GetAnthropicProtocolBaseURL()
		}
		return native || isDeepseekOfficialHost(base)
	}
	if inbound == APIProtocolGemini {
		if operation == "fetch" {
			return declaration == "urlContext" || declaration == "url_context"
		}
		return declaration == "googleSearch" || declaration == "google_search"
	}
	if operation == "fetch" {
		return strings.HasPrefix(declaration, "web_fetch") && inbound == APIProtocolAnthropic && upstream == APIProtocolAnthropic &&
			(native || account.Platform == PlatformAnthropic && !account.IsBedrock() && isOfficialAnthropicAPIBaseURL(account.GetBaseURL()))
	}
	if !isOpenAIWebSearchToolType(declaration) && declaration != "google_search" {
		return false
	}
	if declaration == "web_search_options" && inbound != APIProtocolChatCompletions {
		return false
	}
	if upstream == APIProtocolChatCompletions {
		return native || declaration == "web_search_options" && account.Platform == PlatformOpenAI && isOfficialOpenAIModelsBaseURL(account.GetOpenAIBaseURL())
	}
	if native {
		return true
	}
	switch account.Platform {
	case PlatformAnthropic:
		return !account.IsBedrock() && isOfficialAnthropicAPIBaseURL(account.GetBaseURL())
	case PlatformOpenAI:
		return account.IsOpenAIOAuthLike() || isOfficialOpenAIModelsBaseURL(account.GetOpenAIBaseURL())
	case PlatformGemini, PlatformAntigravity:
		return upstream == APIProtocolGemini
	case PlatformGrok:
		return inbound == APIProtocolResponses || account.IsGrokOAuth()
	}
	return false
}

func (account *Account) networkChatProtocol(inbound, model string) string {
	switch account.Platform {
	case PlatformAnthropic:
		return APIProtocolAnthropic
	case PlatformGemini:
		return account.resolveGeminiUpstreamProtocol(inbound)
	case PlatformAntigravity:
		return APIProtocolGemini
	default:
		return resolveUpstreamProtocol(account, inbound, model, nil)
	}
}

func (account *Account) networkChatOverride(operation string) (bool, bool) {
	switch values := account.Extra["network_tools_native"].(type) {
	case map[string]any:
		value, ok := values[operation].(bool)
		return value, ok
	case map[string]bool:
		value, ok := values[operation]
		return value, ok
	}
	return false, false
}

func (account *Account) UnsafeNetworkChatHistory(body []byte) bool {
	if deepSeekChatWebHistory(body) {
		return true
	}
	for _, message := range gjson.GetBytes(body, "messages").Array() {
		for _, call := range message.Get("server_tool_calls").Array() {
			if call.Get("signature").Exists() || apicompat.IsDeepSeekWebTool(call.Get("type").Str) || apicompat.IsDeepSeekWebTool(call.Get("name").Str) {
				return true
			}
		}
	}
	return false
}

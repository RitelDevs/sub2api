package apicompat

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestResponsesToChatCacheWritePresence(test *testing.T) {
	for _, scenario := range []struct {
		name         string
		fields       string
		wantWrite    string
		wantCreation int
	}{
		{"missing write falls back", `"input_tokens_details":{"cached_tokens":3,"cache_creation_tokens":4}`, "", 4},
		{"zero overrides creation", `"input_tokens_details":{"cached_tokens":3,"cache_write_tokens":0,"cache_creation_tokens":4}`, "0", 0},
		{"positive overrides creation", `"input_tokens_details":{"cached_tokens":3,"cache_write_tokens":2,"cache_creation_tokens":4}`, "2", 2},
		{"zero only", `"input_tokens_details":{"cache_write_tokens":0}`, "0", 0},
		{"zero overrides top level", `"cache_creation_input_tokens":4,"input_tokens_details":{"cache_write_tokens":0}`, "0", 0},
		{"prompt alias zero", `"prompt_tokens_details":{"cache_write_tokens":0,"cache_creation_tokens":4}`, "0", 0},
		{"prompt zero overrides input creation", `"input_tokens_details":{"cached_tokens":3,"cache_creation_tokens":4},"prompt_tokens_details":{"cache_write_tokens":0}`, "0", 0},
		{"top level only", `"cache_creation_input_tokens":4`, "", 4},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			payload := `{"type":"response.completed","response":{"id":"resp_cache","status":"completed","output":[],"usage":{"input_tokens":10,"output_tokens":2,` + scenario.fields + `}}}`
			var event ResponsesStreamEvent
			require.NoError(test, json.Unmarshal([]byte(payload), &event))
			direct := ResponsesToAnthropic(event.Response, "demo").Usage
			require.Equal(test, scenario.wantCreation, direct.CacheCreationInputTokens)

			checkUsage := func(test *testing.T, usage *ChatUsage) {
				test.Helper()
				wire, err := json.Marshal(usage)
				require.NoError(test, err)
				var decoded ChatUsage
				require.NoError(test, json.Unmarshal(wire, &decoded))
				viaChat := ChatCompletionsResponseToAnthropic(&ChatCompletionsResponse{Usage: &decoded}, "demo").Usage
				require.Equal(test, direct, viaChat)
				require.Equal(test, scenario.wantCreation, ChatUsageToResponsesUsage(&decoded).CacheCreationInputTokens)
				require.Equal(test, scenario.wantWrite, gjson.GetBytes(wire, "prompt_tokens_details.cache_write_tokens").Raw)
			}
			test.Run("buffered", func(test *testing.T) {
				checkUsage(test, ResponsesToChatCompletions(event.Response, "demo").Usage)
			})
			test.Run("stream", func(test *testing.T) {
				state := NewResponsesEventToChatState()
				state.IncludeUsage = true
				chunks := ResponsesEventToChatChunks(&event, state)
				require.NotEmpty(test, chunks)
				checkUsage(test, chunks[len(chunks)-1].Usage)
			})
		})
	}
}

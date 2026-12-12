package apicompat

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChatStreamOutputTextDoneMatchesBuffered(t *testing.T) {
	const answer = "New York 🗽"
	for _, test := range []struct {
		name   string
		deltas []string
	}{
		{"done only", nil},
		{"missing suffix", []string{"New", " York"}},
		{"complete deltas", []string{"New", " York 🗽"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			state := NewResponsesEventToChatState()
			state.IncludeUsage = true
			var content strings.Builder
			var finishes []string
			var usage []int
			emit := func(event ResponsesStreamEvent) {
				for _, chunk := range ResponsesEventToChatChunks(&event, state) {
					wire, err := ChatChunkToSSE(chunk)
					require.NoError(t, err)
					var received ChatCompletionsChunk
					require.NoError(t, json.Unmarshal([]byte(strings.TrimPrefix(wire, "data: ")), &received))
					for _, choice := range received.Choices {
						if choice.Delta.Content != nil {
							require.Empty(t, finishes)
							content.WriteString(*choice.Delta.Content)
						}
						if choice.FinishReason != nil {
							finishes = append(finishes, *choice.FinishReason)
						}
					}
					if received.Usage != nil {
						usage = append(usage, received.Usage.CompletionTokens)
					}
				}
			}
			emit(ResponsesStreamEvent{Type: "response.created", Response: &ResponsesResponse{ID: "resp_1"}})
			emit(ResponsesStreamEvent{Type: "response.output_item.added", Item: &ResponsesOutput{Type: "message", ID: "msg_1", Role: "assistant"}})
			emit(ResponsesStreamEvent{Type: "response.content_part.added", ItemID: "msg_1", Part: &ResponsesContentPart{Type: "output_text"}})
			for _, delta := range test.deltas {
				emit(ResponsesStreamEvent{Type: "response.output_text.delta", ItemID: "msg_1", Delta: delta})
			}
			emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "msg_1", Text: answer})
			part := ResponsesContentPart{Type: "output_text", Text: answer}
			item := ResponsesOutput{Type: "message", ID: "msg_1", Role: "assistant", Content: []ResponsesContentPart{part}}
			emit(ResponsesStreamEvent{Type: "response.content_part.done", ItemID: "msg_1", Part: &part})
			emit(ResponsesStreamEvent{Type: "response.output_item.done", Item: &item})
			terminal := &ResponsesResponse{ID: "resp_1", Status: "completed", Output: []ResponsesOutput{item}, Usage: &ResponsesUsage{OutputTokens: 3}}
			emit(ResponsesStreamEvent{Type: "response.completed", Response: terminal})
			buffered := ResponsesToChatCompletions(terminal, "model")
			require.JSONEq(t, `"New York 🗽"`, string(buffered.Choices[0].Message.Content))
			require.Equal(t, []string{"stop"}, finishes)
			require.Equal(t, []int{3}, usage)
			require.Equal(t, answer, content.String())
		})
	}
}

func TestChatStreamOutputTextDoneOnlyExtendsMatchingPart(t *testing.T) {
	state := NewResponsesEventToChatState()
	emit := func(event ResponsesStreamEvent) []ChatCompletionsChunk {
		return ResponsesEventToChatChunks(&event, state)
	}
	first := ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "first", Text: "One"}
	chunks := emit(first)
	require.Len(t, chunks, 1)
	require.Equal(t, "One", *chunks[0].Choices[0].Delta.Content)
	require.Empty(t, emit(first))
	require.Empty(t, emit(ResponsesStreamEvent{Type: "response.output_text.done", ContentIndex: 1, Text: "One"}))

	emit(ResponsesStreamEvent{Type: "response.content_part.added", ItemID: "first", ContentIndex: 1, Part: &ResponsesContentPart{Type: "output_text"}})
	chunks = emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "first", ContentIndex: 1, Text: " Two"})
	require.Len(t, chunks, 1)
	require.Equal(t, " Two", *chunks[0].Choices[0].Delta.Content)

	emit(ResponsesStreamEvent{Type: "response.output_text.delta", ItemID: "next", OutputIndex: 1, Delta: " Th"})
	require.Empty(t, emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "wrong", OutputIndex: 1, Text: " This"}))
	require.Empty(t, emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "next", OutputIndex: 1, ContentIndex: 1, Text: " This"}))
	require.Empty(t, emit(first))
	chunks = emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "next", OutputIndex: 1, Text: " Three"})
	require.Len(t, chunks, 1)
	require.Equal(t, "ree", *chunks[0].Choices[0].Delta.Content)
	chunks = emit(ResponsesStreamEvent{Type: "response.output_text.annotation.added", OutputIndex: 1,
		Annotation: &ResponsesAnnotation{Type: "url_citation", URL: "https://example.org/", StartIndex: 1, EndIndex: 6}})
	require.Len(t, chunks, 1)
	require.Equal(t, 8, chunks[0].Choices[0].Delta.Annotations[0].URLCitation.StartIndex)
	require.Empty(t, emit(ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "next", OutputIndex: 1, Text: " Three again"}))
}

func TestChatStreamOutputTextDoneDoesNotRewriteOrReopenText(t *testing.T) {
	t.Run("conflicting item IDs", func(t *testing.T) {
		state := NewResponsesEventToChatState()
		ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.delta", ItemID: "one", Delta: "A"}, state)
		ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.delta", ItemID: "two", Delta: "B"}, state)
		require.Empty(t, ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.done", ItemID: "one", Text: "ABC"}, state))
	})
	for _, terminal := range []string{"response.completed", "response.failed", "response.incomplete"} {
		t.Run(terminal, func(t *testing.T) {
			state := NewResponsesEventToChatState()
			ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "Keep"}, state)
			require.Empty(t, ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.done", Text: "Replace"}, state))
			ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.delta", OutputIndex: 1, Delta: " last"}, state)
			ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: terminal}, state)
			require.Empty(t, ResponsesEventToChatChunks(&ResponsesStreamEvent{Type: "response.output_text.done", OutputIndex: 1, Text: " last-minute"}, state))
		})
	}
}

// When the terminal event carries a non-empty output array whose message has
// no text, the text that already streamed must be restored. Otherwise the
// client gets an empty reply while usage still bills the terminal
// output_tokens. The accumulator previously rebuilt output only when the
// terminal output array was empty, so this upstream shape silently lost text.
func TestSupplementResponseOutput_RecoversTextWhenTerminalMessageIsEmpty(t *testing.T) {
	acc := NewBufferedResponseAccumulator()
	acc.ProcessEvent(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "Hello, "})
	acc.ProcessEvent(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "world"})

	resp := &ResponsesResponse{
		ID:     "resp_empty_msg",
		Status: "completed",
		Output: []ResponsesOutput{{
			Type:    "message",
			Role:    "assistant",
			Content: []ResponsesContentPart{},
		}},
		Usage: &ResponsesUsage{InputTokens: 13168, OutputTokens: 3329},
	}

	acc.SupplementResponseOutput(resp)

	chat := ResponsesToChatCompletions(resp, "gpt-5.5")
	require.Len(t, chat.Choices, 1)
	require.NotNil(t, chat.Choices[0].Message.Content, "the client must not receive an empty reply")

	var got string
	require.NoError(t, json.Unmarshal(chat.Choices[0].Message.Content, &got))
	assert.Equal(t, "Hello, world", got)
}

// Whitespace-only terminal text counts as missing too.
func TestSupplementResponseOutput_RecoversTextWhenTerminalTextIsBlank(t *testing.T) {
	acc := NewBufferedResponseAccumulator()
	acc.ProcessEvent(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "real text"})

	resp := &ResponsesResponse{
		Status: "completed",
		Output: []ResponsesOutput{{
			Type:    "message",
			Content: []ResponsesContentPart{{Type: "output_text", Text: "   "}},
		}},
	}

	acc.SupplementResponseOutput(resp)

	chat := ResponsesToChatCompletions(resp, "m")
	var got string
	require.NotNil(t, chat.Choices[0].Message.Content)
	require.NoError(t, json.Unmarshal(chat.Choices[0].Message.Content, &got))
	assert.Equal(t, "real text", got)
}

// A terminal output array without any message item gets one appended to carry
// the accumulated text; existing items are kept.
func TestSupplementResponseOutput_AppendsMessageWhenTerminalHasNoMessage(t *testing.T) {
	acc := NewBufferedResponseAccumulator()
	acc.ProcessEvent(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "only in the stream"})

	resp := &ResponsesResponse{
		Status: "completed",
		Output: []ResponsesOutput{{
			Type:   "function_call",
			CallID: "call_1",
			Name:   "verify",
		}},
	}

	acc.SupplementResponseOutput(resp)

	var text string
	for _, item := range resp.Output {
		if item.Type != "message" {
			continue
		}
		for _, p := range item.Content {
			text += p.Text
		}
	}
	assert.Equal(t, "only in the stream", text)

	require.Len(t, resp.Output, 2)
	assert.Equal(t, "function_call", resp.Output[0].Type)
	assert.Equal(t, "verify", resp.Output[0].Name)
}

// Non-empty terminal text stays authoritative and is never overwritten by the
// accumulated stream.
func TestSupplementResponseOutput_KeepsTerminalTextAuthoritative(t *testing.T) {
	acc := NewBufferedResponseAccumulator()
	acc.ProcessEvent(&ResponsesStreamEvent{Type: "response.output_text.delta", Delta: "from the stream"})

	resp := &ResponsesResponse{
		Status: "completed",
		Output: []ResponsesOutput{{
			Type:    "message",
			Content: []ResponsesContentPart{{Type: "output_text", Text: "from the terminal event"}},
		}},
	}

	acc.SupplementResponseOutput(resp)

	require.Len(t, resp.Output, 1)
	assert.Equal(t, "from the terminal event", resp.Output[0].Content[0].Text)
}

// Without streamed text no synthetic message is created.
func TestSupplementResponseOutput_NoSyntheticMessageWithoutStreamText(t *testing.T) {
	acc := NewBufferedResponseAccumulator()

	resp := &ResponsesResponse{
		Status: "completed",
		Output: []ResponsesOutput{{
			Type:    "message",
			Content: []ResponsesContentPart{},
		}},
	}

	acc.SupplementResponseOutput(resp)

	require.Len(t, resp.Output, 1)
	assert.Empty(t, resp.Output[0].Content)
}

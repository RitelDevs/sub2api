package service

import "github.com/tidwall/gjson"

func OpenAIRitelSessionWSCompletedID(payload []byte) string {
	switch gjson.GetBytes(payload, "type").String() {
	case "response.completed", "response.done":
	default:
		return ""
	}
	if !openAIAgentCompletedResponse(payload, true) || !ritelTerminalIDKnown(payload, "response.id", "") ||
		gjson.GetBytes(payload, "error").Type != gjson.Null || gjson.GetBytes(payload, "response.incomplete_details").Type != gjson.Null {
		return ""
	}
	responseID := gjson.GetBytes(payload, "response.id").String()
	if outer := gjson.GetBytes(payload, "response_id"); outer.Exists() && (outer.Type != gjson.String || outer.String() != responseID) {
		return ""
	}
	return responseID
}

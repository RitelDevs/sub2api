package service

import (
	"encoding/json"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// A close or an unclassified response.failed triggers HTTP replay in Codex.
// Report an incomplete result after ambiguous delivery, without inventing usage
// or binding the synthetic response ID to an upstream conversation.
func writeOpenAIWSDeliveryUnknown(c *gin.Context, write func([]byte) error, responseID, model string) {
	if responseID == "" {
		responseID = "resp_ws_incomplete_" + uuid.NewString()
	}
	payload, err := json.Marshal(map[string]any{
		"type": "response.incomplete",
		"response": map[string]any{
			"id": responseID, "object": "response", "status": "incomplete", "model": model,
			"incomplete_details": map[string]string{"reason": "upstream_delivery_unknown"},
		},
	})
	if err == nil && write(payload) == nil {
		markOpenAIWSClientVisibleFailure(c, "response.incomplete", payload)
	}
}

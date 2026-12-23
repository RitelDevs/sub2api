package admin

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// PUT /api/v1/admin/settings/openai-weekly-quota updates one estimate without
// replacing other plans or writing account limits and billing settings.
func (h *SettingHandler) UpdateOpenAIWeeklyQuotaLimit(c *gin.Context) {
	var req struct {
		Plan        string   `json:"plan"`
		WeeklyLimit *float64 `json:"weekly_limit"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 4096))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&req) != nil || decoder.Decode(new(any)) != io.EOF || req.Plan == "" || req.WeeklyLimit == nil {
		response.BadRequest(c, "Expected a single plan and numeric weekly_limit")
		return
	}
	if err := h.settingService.SetOpenAIWeeklyQuotaLimit(c.Request.Context(), req.Plan, *req.WeeklyLimit); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, req)
}

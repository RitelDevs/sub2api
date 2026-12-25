package service

import (
	"context"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"go.uber.org/zap"

	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

// A native Images response has one authoritative data array. Keep the same
// ordered selection for delivery, size tiers and per-image billing. Never
// synthesize missing results or replay a completed generation.
type nativeImageDelivery struct {
	body  []byte
	count int
	sizes []string
}

// Codex direct requires b64_json for its existing validation and size detection.
// API-key relays may instead supply a URL. Run before optional URL backfill so
// discarded URLs are never fetched and the opt-in backfill contract is preserved.
func selectNativeImageData(ctx context.Context, body []byte, req *OpenAIImagesRequest, codexDirect bool) (nativeImageDelivery, bool) {
	if req == nil || req.Stream || !gjson.ValidBytes(body) {
		return nativeImageDelivery{}, false
	}
	data := gjson.GetBytes(body, "data")
	if !data.IsArray() || gjson.GetBytes(body, "error").Type != gjson.Null {
		return nativeImageDelivery{}, false
	}
	limit := max(1, req.N)
	var rows []string
	var sizes []string
	changed := false
	upstreamRows := 0
	dualFields := 0
	data.ForEach(func(_, row gjson.Result) bool {
		upstreamRows++
		if len(rows) == limit {
			changed = true
			return true
		}
		if !row.IsObject() || row.Get("error").Type != gjson.Null || row.Get("is_image_safe").Type == gjson.False {
			changed = true
			return true
		}
		b64, url := row.Get("b64_json"), row.Get("url")
		hasB64 := b64.Type == gjson.String && strings.TrimSpace(b64.Str) != ""
		hasURL := url.Type == gjson.String && strings.TrimSpace(url.Str) != ""
		if !hasB64 && (codexDirect || !hasURL) {
			changed = true
			return true
		}
		raw := row.Raw
		if b64.Exists() && url.Exists() {
			dualFields++
			drop := "url"
			if !hasB64 || (!codexDirect && req.ResponseFormat == "url" && hasURL) {
				drop = "b64_json"
			}
			if updated, err := sjson.Delete(raw, drop); err == nil {
				raw = updated
				changed = true
			}
		}
		rows = append(rows, raw)
		if size := strings.TrimSpace(row.Get("size").String()); size != "" {
			sizes = append(sizes, size)
		}
		return true
	})
	// Keep the original diagnostic payload when no usable image exists. The
	// caller's established empty/error handling still applies, with no new retry.
	if changed && len(rows) > 0 {
		array := []byte{'['}
		for i, raw := range rows {
			if i != 0 {
				array = append(array, ',')
			}
			array = append(array, raw...)
		}
		updated, err := sjson.SetRawBytes(body, "data", append(array, ']'))
		if err != nil {
			return nativeImageDelivery{}, false
		}
		body = updated
	}
	if changed || len(rows) != limit {
		logger.FromContext(ctx).Info("openai.images.native_data_mismatch",
			zap.Int("requested_n", limit), zap.Int("upstream_rows", upstreamRows),
			zap.Int("selected_images", len(rows)), zap.Int("selected_dual_fields", dualFields))
	}
	return nativeImageDelivery{body: body, count: len(rows), sizes: sizes}, true
}

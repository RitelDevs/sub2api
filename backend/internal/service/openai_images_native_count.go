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
	body     []byte
	count    int
	sizes    []string
	rejected bool
}

// Codex direct requires b64_json for its existing validation and size detection.
// API-key relays may instead supply a URL. Run before optional URL backfill so
// discarded URLs are never fetched and the opt-in backfill contract is preserved.
func selectNativeImageData(ctx context.Context, body []byte, req *OpenAIImagesRequest, codexDirect bool) (nativeImageDelivery, bool) {
	if req == nil || !gjson.ValidBytes(body) {
		return nativeImageDelivery{}, false
	}
	root := gjson.ParseBytes(body)
	// Error envelopes are diagnostics. Never fall back to the requested n,
	// fetch URLs or transform an image attached to a top-level error.
	if root.Get("error").Type != gjson.Null {
		return nativeImageDelivery{body: body}, !codexDirect
	}
	data := root.Get("data")
	if !data.IsArray() {
		return nativeImageDelivery{}, false
	}
	limit := max(1, req.N)
	var rows []string
	var sizes []string
	changed := false
	rejected := false
	rejectedRoot := rejectedOpenAIImageOutput(root)
	upstreamRows := 0
	dualFields := 0
	data.ForEach(func(_, row gjson.Result) bool {
		upstreamRows++
		// A stream may fall back to JSON. Preserve all valid rows in that mode.
		if !req.Stream && len(rows) == limit {
			changed = true
			return true
		}
		b64, url := row.Get("b64_json"), row.Get("url")
		if rejectedRoot || !row.IsObject() || rejectedOpenAIImageOutput(row) {
			rejected = rejected || b64.Exists() || url.Exists()
			changed = true
			return true
		}
		hasB64 := b64.Type == gjson.String && strings.TrimSpace(b64.Str) != ""
		hasURL := url.Type == gjson.String && strings.TrimSpace(url.Str) != ""
		if !hasB64 && (codexDirect || !hasURL) {
			rejected = rejected || (b64.Type != gjson.Null && b64.Type != gjson.String) || (url.Type != gjson.Null && url.Type != gjson.String)
			changed = true
			return true
		}
		raw := row.Raw
		if !req.Stream && b64.Exists() && url.Exists() {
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
	// Preserve metadata-only diagnostics, but never return rejected image
	// bytes to a caller that could reinterpret them as successful outputs.
	if changed && (len(rows) > 0 || rejected) {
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
	return nativeImageDelivery{body: body, count: len(rows), sizes: sizes, rejected: rejected}, true
}

// A final Responses item may still say generating or in_progress. Reject
// explicit failures and preview fields, never arbitrary text in metadata.
func rejectedOpenAIImageOutput(item gjson.Result) bool {
	if item.Get("error").Type != gjson.Null || item.Get("is_image_safe").Type == gjson.False {
		return true
	}
	switch strings.TrimSpace(item.Get("status").String()) {
	case "failed", "canceled", "cancelled", "error", "rejected":
		return true
	}
	kind := strings.TrimSpace(item.Get("type").String())
	return kind == "error" || strings.HasSuffix(kind, ".error") ||
		kind == "partial_image" || strings.HasSuffix(kind, ".partial_image") ||
		item.Get("partial_image_index").Type != gjson.Null ||
		item.Get("partial_image_b64").Type != gjson.Null ||
		item.Get("partial_image").Type != gjson.Null
}

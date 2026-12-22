package service

import (
	"context"
	"fmt"
	"net/http"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
)

type alphaSearchResponseTransformKey struct{}

type networkToolParent struct{ context.Context }

func (parent networkToolParent) Value(key any) any {
	switch key.(type) {
	case apiKeyGroupConstraintKey, apiKeyAccountConstraintKey, teamRequestContextKey:
		return parent.Context.Value(key)
	}
	return nil
}

func NetworkToolChildContext(parent context.Context, key *APIKey, requestID string) context.Context {
	ctx := WithAPIKeyGroupConstraint(networkToolParent{parent}, key)
	ctx = context.WithValue(ctx, ctxkey.UserID, key.UserID)
	ctx = context.WithValue(ctx, ctxkey.Group, key.Group)
	ctx = context.WithValue(ctx, ctxkey.RequestID, requestID)
	ctx = context.WithValue(ctx, ctxkey.ClientRequestID, requestID)
	if pricingAt := RequestPricingAtFromContext(parent); !pricingAt.IsZero() {
		ctx = context.WithValue(ctx, openAIPricingAtCtxKey{}, pricingAt)
	}
	if key.AgentPricing != nil {
		ctx = WithAgentBillingTerms(ctx, key.AgentPricing)
	}
	return ctx
}

type AlphaSearchResponseTransform func([]byte) ([]byte, bool, error)

// WithAlphaSearchResponseTransform applies a protocol adapter before any success
// bytes or charge are committed. Ordinary alpha requests have no adapter.
func WithAlphaSearchResponseTransform(ctx context.Context, transform AlphaSearchResponseTransform) context.Context {
	return context.WithValue(ctx, alphaSearchResponseTransformKey{}, transform)
}

func hasAlphaSearchResponseTransform(ctx context.Context) bool {
	transform, _ := ctx.Value(alphaSearchResponseTransformKey{}).(AlphaSearchResponseTransform)
	return transform != nil
}

func transformAlphaSearchResponse(ctx context.Context, body []byte) ([]byte, int, error) {
	transform, _ := ctx.Value(alphaSearchResponseTransformKey{}).(AlphaSearchResponseTransform)
	if transform == nil {
		return body, 1, nil
	}
	adapted, billable, err := transform(body)
	if err != nil {
		return nil, 0, fmt.Errorf("adapt search response: %w", err)
	}
	if !billable {
		return adapted, 0, nil
	}
	return adapted, 1, nil
}

func (s *APIKeyService) NativeNetworkToolsAvailable(ctx context.Context, group *Group) (bool, error) {
	if s == nil || s.groupRouter == nil {
		return false, fmt.Errorf("native tool availability service unavailable")
	}
	availability, err := s.groupRouter.ProbeAPIKeyGroup(ctx, group, "", DeepseekToolsGroupKind)
	return availability.Available, err
}

func (s *OpenAIGatewayService) NetworkToolSchedulingContext(ctx context.Context, groupID int64, model string) (context.Context, error) {
	if s != nil && s.cfg != nil && s.cfg.RunMode == config.RunModeSimple {
		return nil, fmt.Errorf("search bridge requires group-isolated scheduling")
	}
	if groupID <= 0 || model == "" || s == nil || s.channelService == nil || s.channelService.groupRepo == nil {
		return nil, fmt.Errorf("search pool is not configured")
	}
	if primary, restricted := primaryOnlyGroupFromContext(ctx); restricted && primary != groupID {
		return nil, ErrAPIKeyPrimaryGroupRequired
	}
	if _, err := s.channelService.GetChannelForGroupStrict(ctx, groupID); err != nil {
		return nil, fmt.Errorf("search pool policy unavailable: %w", err)
	}
	group, err := s.channelService.groupRepo.GetByIDLite(ctx, groupID)
	if err != nil || !networkToolPoolAllowed(group, groupID, model) || s.checkChannelPricingRestriction(ctx, &groupID, model) {
		return nil, fmt.Errorf("search pool is unavailable")
	}
	// The scheduler receives the pool ID separately. ctxkey.Group must stay
	// the authenticated caller group: profit pricing and quotas use it.
	return s.withOpenAIProfitControlGate(ctx, &groupID), nil
}

func writeAdaptedAlphaSearchError(ctx context.Context, c *gin.Context, status int) bool {
	if !hasAlphaSearchResponseTransform(ctx) {
		return false
	}
	c.Writer.Header().Del("Content-Length")
	c.Writer.Header().Del("Content-Encoding")
	if status < 400 || status > 599 {
		status = http.StatusBadGateway
	}
	c.JSON(status, gin.H{"error": gin.H{"type": "upstream_error", "message": "Search backend request failed"}})
	return true
}

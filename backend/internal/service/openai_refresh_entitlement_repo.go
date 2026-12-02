package service

import "context"

// OpenAIRefreshEntitlementRepository publishes the verified credential rotation,
// its effective model policy and the release of its own 401 hold together.
// A policy revision pins the site template used to compute a Free mapping.
type OpenAIRefreshEntitlementRepository interface {
	OpenAIRefreshAccountDefaults(context.Context) (*OpenAIAccountDefaultsConfig, string, error)
	CommitOpenAIOAuthRefresh(ctx context.Context, expected *Account, credentials map[string]any, quarantine string, policyRevision *string) (bool, error)
}

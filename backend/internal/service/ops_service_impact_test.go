//go:build unit

package service

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type impactSubmission struct {
	samples                        []OpsServiceImpactSample
	observed, validUntil, failedAt time.Time
	failedScope                    string
}

type impactPipelineRepo struct {
	capacityEvaluatorRepo
	submitted chan impactSubmission
}

func (repo *impactPipelineRepo) AdvanceOpsServiceImpact(_ context.Context, primary, backup *OpsAlertRule, samples []OpsServiceImpactSample, observed, validUntil time.Time, failedScope string, failedAt time.Time) ([]*OpsAlertEvent, error) {
	if primary.ID != 91 || backup.ID != 102 {
		return nil, errors.New("unexpected rule pair")
	}
	repo.submitted <- impactSubmission{samples, observed, validUntil, failedAt, failedScope}
	return nil, nil
}

func TestOpsServiceImpactPipeline(test *testing.T) {
	start := time.Now().UTC().Add(-time.Second)
	oauth, backup, group, demand := opsServiceImpactFixture(start)
	oauth.Schedulable, backup.Schedulable = false, false
	demand.AllowedAccountIDs = []int64{backup.ID, oauth.ID}
	repo := &impactPipelineRepo{submitted: make(chan impactSubmission, 4)}
	repo.rules = []*OpsAlertRule{
		{ID: 91, MetricType: opsOAuthCapacity, UpdatedAt: start, Enabled: true, Threshold: 3, Operator: "<", SustainedMinutes: 10},
		{ID: 102, MetricType: opsAPICapacity, UpdatedAt: start, Enabled: true, Threshold: 2, Operator: "<", SustainedMinutes: 10},
	}
	repo.samples = make(map[int64][]OpsCapacitySample)
	repo.demands = []OpsCapacityDemand{demand}
	service := &OpsService{opsRepo: repo, accountRepo: &capacityInventory{pool: []*Account{oauth, backup}},
		gatewayService: &GatewayService{groupRepo: capacityGroups{groups: []Group{*group}}}, openAIGatewayService: &OpenAIGatewayService{}}
	evaluator := NewOpsAlertEvaluatorService(service, repo, nil, nil, nil, nil)
	evaluator.evaluateOnce(time.Minute)
	require.Equal(test, 1, repo.reads)
	require.Len(test, repo.submitted, 1)
	observation := <-repo.submitted
	require.Equal(test, time.Minute, observation.validUntil.Sub(observation.observed))
	require.Len(test, observation.samples, 1)
	require.Equal(test, "exhausted", observation.samples[0].State)
	require.Empty(test, observation.failedScope)
	key := &APIKey{ID: 811, UserID: 812, User: &User{ID: 812, Role: RoleUser, Status: StatusActive}, GroupID: &group.ID, Group: group,
		Status: StatusActive, AllowedAccountIDs: []int64{oauth.ID, backup.ID}, ModelMapping: map[string]string{demand.RequestedModel: demand.MappedModel}}
	ctx := context.Background()
	selectionErr := noAvailableOpenAISelectionError(opsCapacityFixtureModel, false, "")
	service.ObserveOpenAIServiceImpact(ctx, key, demand.RequestedModel, demand.MappedModel, opsCapacityFixtureModel, selectionErr)
	select {
	case failure := <-repo.submitted:
		require.Equal(test, observation.samples[0].Scope, failure.failedScope)
		require.True(test, failure.observed.IsZero() && failure.validUntil.IsZero())
		require.False(test, failure.failedAt.Before(observation.observed))
		require.Empty(test, failure.samples)
	case <-time.After(time.Second):
		test.Fatal("first confirmed failure was not submitted before another evaluation")
	}
	require.Equal(test, 1, repo.reads)
	repo.muted = group.ID
	evaluator.evaluateOnce(time.Minute)
	require.Len(test, repo.submitted, 1)
	require.Empty(test, (<-repo.submitted).samples)
	repo.muted, repo.failed = 0, true
	evaluator.evaluateOnce(time.Minute)
	require.Len(test, repo.submitted, 1)
	require.Empty(test, (<-repo.submitted).samples)
}

func TestOpsServiceImpactFailureEvidence(test *testing.T) {
	now := time.Now().UTC()
	_, _, group, demand := opsServiceImpactFixture(now)
	key := &APIKey{ID: 831, UserID: 832, User: &User{ID: 832, Role: RoleUser, Status: StatusActive}, GroupID: &group.ID, Group: group,
		Status: StatusActive, ModelMapping: map[string]string{demand.RequestedModel: demand.MappedModel}}
	ctx := context.Background()
	scope := func(input context.Context, cause error) string {
		return opsServiceImpactFailureScope(input, key, demand.RequestedModel, demand.MappedModel, opsCapacityFixtureModel, cause, now)
	}
	valid := noAvailableOpenAISelectionError(opsCapacityFixtureModel, false, "")
	baseline := opsServiceImpactScope(demand, opsCapacityFixtureModel, group, now)
	require.NotEmpty(test, baseline)
	require.Equal(test, baseline, scope(ctx, valid))
	require.Equal(test, baseline, scope(ctx, ErrOpenAIRPMExhausted))
	for _, failure := range []error{nil, ErrNoAvailableAccounts, fmt.Errorf("other: %w", ErrNoAvailableAccounts), errors.New("503"),
		ErrOpenAIRPMUnavailable, ErrPriorityLatencyUnavailable, ErrNoAvailableCompactAccounts, ErrOpenAIMediaUnavailable, context.DeadlineExceeded} {
		require.Empty(test, scope(ctx, failure))
	}
	for _, probe := range []context.Context{context.WithValue(ctx, qualityProbeContextKey{}, true), context.WithValue(ctx, aiOpsRecoveryProbeKey{}, true),
		WithOpenAIFileProbe(ctx), context.WithValue(ctx, mediaRouteKey{}, &mediaRoute{required: 1}),
		context.WithValue(ctx, openAIAgentRecoveryContextKey{}, &openAIAgentRecoveryRequest{previousResponseID: "synthetic"})} {
		require.Empty(test, scope(probe, valid))
	}
	key.AllowedAccountIDs = []int64{83}
	require.NotEqual(test, baseline, scope(ctx, valid))
	key.AllowedAccountIDs = nil
	key.User.Role = RoleAdmin
	require.Empty(test, scope(ctx, valid))
	key.User.Role = RoleUser
	group.RequireOAuthOnly = true
	require.Empty(test, scope(ctx, valid))
	group.RequireOAuthOnly = false
	group.ProfitControlEnabled = true
	require.Empty(test, scope(ctx, valid))
	rate := 1.0
	demand.DownstreamRate = &rate
	qualified := opsServiceImpactScope(demand, opsCapacityFixtureModel, group, now)
	require.NotEmpty(test, qualified)
	gate := &openAIProfitControlGate{groupID: group.ID, platform: PlatformOpenAI, pricingAt: now, threshold: rate}
	qualifiedCtx := context.WithValue(ctx, openAIProfitControlGateCtxKey{}, gate)
	require.Equal(test, qualified, scope(qualifiedCtx, valid))
	gate.threshold = 0.5
	require.NotEqual(test, qualified, scope(qualifiedCtx, valid))
}

func TestOpsServiceImpactBoundedCoalescing(test *testing.T) {
	queue := opsImpactQueue{}
	first := opsImpactFailure{groupID: 71, at: time.Now()}
	other := opsImpactFailure{groupID: 73, at: first.at.Add(time.Second)}
	require.True(test, queue.add("first", first))
	for range 5000 {
		require.False(test, queue.add("first", other))
	}
	require.False(test, queue.add("other", other))
	require.Len(test, queue.waiting, 2)
	scope, observed := queue.next()
	require.Equal(test, "first", scope)
	require.Equal(test, first, observed)
	scope, observed = queue.next()
	require.Equal(test, "other", scope)
	require.Equal(test, other, observed)
	scope, _ = queue.next()
	require.Empty(test, scope)
	require.True(test, queue.add("first", other))
}

package main

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestProvideCleanup_WithMinimalDependencies_NoPanic(t *testing.T) {
	cfg := &config.Config{}
	nativeIPv6 := service.NewNativeIPv6Service(config.NativeIPv6Config{}, nil, nil)
	overflow := service.NewSubscriptionOverflowNotificationService(nil, nil)
	overflow.Start() // Missing dependencies must leave the worker idle.
	lifecycle := testAppLifecycle(cfg, lifecycleWorkers{ipv6: nativeIPv6, overflow: overflow})
	lifecycle.Cleanup()
	lifecycle.Cleanup()
}

type lifecycleProxyStore struct {
	service.ProxyRepository
	service.NativeIPv6Store
	reads atomic.Int64
}

func (s *lifecycleProxyStore) ListNativeIPv6Addresses(context.Context) ([]service.NativeIPv6Address, error) {
	s.reads.Add(1)
	// Stop reconciliation before any host network operations.
	return nil, errors.New("offline proxy store")
}

type lifecycleOverflowStore struct {
	service.SubscriptionOverflowNotificationRepository
	claims atomic.Int64
}

func (s *lifecycleOverflowStore) Claim(context.Context, time.Time) (*service.SubscriptionOverflowNotification, error) {
	s.claims.Add(1)
	return nil, nil
}

func TestAppLifecycleStopsIPv6AndOverflowOnDrain(t *testing.T) {
	for _, role := range []string{config.RuntimeRoleFull, config.RuntimeRoleServing, config.RuntimeRoleGateway} {
		t.Run(role, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				cfg := &config.Config{
					Runtime:    config.RuntimeConfig{Role: role},
					NativeIPv6: config.NativeIPv6Config{Prefix: "2001:db8::/120", Interface: "test0"},
				}
				proxies := &lifecycleProxyStore{}
				admin := service.NewAdminService(cfg, nil, nil, nil, proxies, nil, nil, nil, nil, nil,
					nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil)
				ipv6, err := service.ProvideNativeIPv6Service(cfg, proxies, nil, admin)
				require.NoError(t, err)
				defer ipv6.Stop()
				require.Same(t, ipv6, admin.(interface {
					NativeIPv6() service.NativeIPv6Admin
				}).NativeIPv6())
				require.Equal(t, int64(1), proxies.reads.Load(), "restore addresses before serving")
				outbox := &lifecycleOverflowStore{}
				overflow := service.ProvideSubscriptionOverflowNotificationService(outbox, &service.NotificationEmailService{}, cfg)
				defer overflow.Stop()
				lifecycle := testAppLifecycle(cfg, lifecycleWorkers{ipv6: ipv6, overflow: overflow})
				defer lifecycle.Cleanup()

				time.Sleep(time.Minute) // virtual time, enough for both workers to poll
				synctest.Wait()
				reads, claims := proxies.reads.Load(), outbox.claims.Load()
				require.Greater(t, reads, int64(1))
				require.Equal(t, role == config.RuntimeRoleFull, claims > 0)

				lifecycle.StopBackground()
				time.Sleep(time.Minute)
				synctest.Wait()
				require.Equal(t, reads, proxies.reads.Load(), "IPv6 reconciliation continued after drain")
				require.Equal(t, claims, outbox.claims.Load(), "overflow claims continued after drain")
			})
		})
	}
}

type lifecycleAccounts struct {
	service.AccountRepository
	updates map[int64]time.Time
}

func (a *lifecycleAccounts) BatchUpdateLastUsed(_ context.Context, updates map[int64]time.Time) error {
	a.updates = updates
	return nil
}

func TestAppLifecycleFlushesUsageFromDrainingRequests(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		wheel, err := service.ProvideTimingWheelService()
		require.NoError(t, err)
		defer wheel.Stop()
		accounts := &lifecycleAccounts{}
		updates := service.ProvideDeferredService(accounts, wheel)
		cfg := &config.Config{Runtime: config.RuntimeConfig{Role: config.RuntimeRoleGateway}}
		lifecycle := testAppLifecycle(cfg, lifecycleWorkers{deferred: updates, wheel: wheel})
		defer lifecycle.Cleanup()
		lifecycle.StopBackground()
		updates.ScheduleLastUsedUpdate(42)
		lifecycle.Cleanup()
		require.Contains(t, accounts.updates, int64(42))
	})
}

type lifecycleWorkers struct {
	ipv6     *service.NativeIPv6Service
	overflow *service.SubscriptionOverflowNotificationService
	deferred *service.DeferredService
	wheel    *service.TimingWheelService
}

func testAppLifecycle(cfg *config.Config, workers lifecycleWorkers) *AppLifecycle {
	oauthSvc := service.NewOAuthService(nil, nil)
	openAIOAuthSvc := service.NewOpenAIOAuthService(nil, nil)
	geminiOAuthSvc := service.NewGeminiOAuthService(nil, nil, nil, nil, cfg)
	antigravityOAuthSvc := service.NewAntigravityOAuthService(nil)

	tokenRefreshSvc := service.NewTokenRefreshService(
		nil,
		oauthSvc,
		openAIOAuthSvc,
		geminiOAuthSvc,
		antigravityOAuthSvc,
		nil,
		nil,
		cfg,
		nil,
	)
	accountExpirySvc := service.NewAccountExpiryService(nil, time.Second)
	codexVersionSyncSvc := service.NewOpenAICodexVersionSyncService(nil, nil, nil, time.Second)
	claudeCodeVersionSyncSvc := service.NewClaudeCodeVersionSyncService(nil, nil, nil, time.Second)
	proxyExpirySvc := service.NewProxyExpiryService(nil, time.Second)
	subscriptionExpirySvc := service.NewSubscriptionExpiryService(nil, time.Second)
	pricingSvc := service.NewPricingService(cfg, nil)
	emailQueueSvc := service.NewEmailQueueService(nil, 1)
	billingCacheSvc := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil)
	idempotencyCleanupSvc := service.NewIdempotencyCleanupService(nil, cfg)
	schedulerSnapshotSvc := service.NewSchedulerSnapshotService(nil, nil, nil, nil, cfg)
	opsSystemLogSinkSvc := service.NewOpsSystemLogSink(nil)
	accountPerformanceSvc := service.NewAccountPerformanceService(nil)

	return provideAppLifecycle(
		nil, // provider refresh worker
		nil, // QQ community worker
		nil, // auto credit email worker
		cfg,
		nil, // request capture manager
		nil, // entClient
		nil, // redis
		&service.OpsMetricsCollector{},
		&service.OpsAggregationService{},
		&service.OpsAlertEvaluatorService{},
		&service.OpsCleanupService{},
		&service.OpsScheduledReportService{},
		opsSystemLogSinkSvc,
		nil, // opsService
		nil, // opsIngressRejectAggregator
		nil, // apiKeyService
		nil, // concurrencyService
		nil, // userMessageQueue
		nil, // authCacheInvalidationWorker
		schedulerSnapshotSvc,
		tokenRefreshSvc,
		accountExpirySvc,
		nil, // cnProviderBalanceCheck
		codexVersionSyncSvc,
		claudeCodeVersionSyncSvc,
		proxyExpirySvc,
		workers.ipv6,
		subscriptionExpirySvc,
		workers.overflow,
		&service.UsageCleanupService{},
		idempotencyCleanupSvc,
		service.NewGeminiCachedContentService(nil, nil, cfg),
		&service.BatchImageCleanupService{},
		nil, // batchImageWorker
		pricingSvc,
		emailQueueSvc,
		billingCacheSvc,
		&service.UsageRecordWorkerPool{},
		nil, // usageBillingLanes
		workers.deferred,
		workers.wheel,
		&service.SubscriptionService{},
		oauthSvc,
		openAIOAuthSvc,
		geminiOAuthSvc,
		antigravityOAuthSvc,
		nil, // grokOAuth
		nil, // openAIGateway
		nil, // scheduledTestRunner
		nil, // controlledExperiment
		nil, // accountOps
		accountPerformanceSvc,
		nil, // openAIRelogin
		nil, // accountTokenGuardV2
		nil, // backupSvc
		nil, // paymentOrderExpiry
		nil, // squarespacePaymentBridge
		nil, // channelMonitorRunner
		nil, // channelMonitorV2Aggregator
		nil, // channelMonitorV3Prober
		nil, // quotaFlusher
		nil, // upstreamBillingProbe
		nil, // ollamaCloudUsage
		nil, // opencodeGoUsage
		nil, // auditLog
		nil, // openAIAutoReset
		nil, // promptAudit
		nil, // pluginManager
		nil, // cyberModeration
	)
}

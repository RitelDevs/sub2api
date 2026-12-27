//go:build unit

package service

import (
	"context"
	"net/mail"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestWireSubsiteMailKeepsDeliveryAlias(t *testing.T) {
	smtp := startNotificationEmailTestSMTPServer(t)
	settings := &notificationEmailMemorySettingRepo{values: smtp.settings()}
	cfg := &config.Config{EmailDelivery: config.EmailDeliveryConfig{RecipientDomainAliases: []string{"legacy.example=delivery.example"}}}
	site := &Subsite{ID: 7, Status: "active", SiteName: "Tenant API", MatchedDomain: "tenant.example.org"}
	mailer, err := ProvideEmailServiceWithSubsite(settings, nil, cfg, nil, &mailSiteRepo{site: site})
	require.NoError(t, err)
	notifications := ProvideNotificationEmailWithQQ(settings, mailer, nil)
	require.NoError(t, notifications.Send(t.Context(), NotificationEmailSendInput{
		Event: NotificationEmailEventBalanceRechargeSuccess, UserID: 2, RecipientEmail: "buyer@legacy.example", Locale: "en",
	}))
	message, err := mail.ReadMessage(strings.NewReader(smtp.lastMessage()))
	require.NoError(t, err)
	from, err := mail.ParseAddress(message.Header.Get("From"))
	require.NoError(t, err)
	to, err := mail.ParseAddress(message.Header.Get("To"))
	require.NoError(t, err)
	require.Equal(t, site.SiteName, from.Name)
	require.Equal(t, "buyer@delivery.example", to.Address)
}

type wireCommissionStore struct {
	SubsiteRepository
	CommissionStore
}

func (wireCommissionStore) CommissionAction(context.Context, int64, int64, CommissionAction) (string, error) {
	return "", nil
}

type wireBalanceCache struct {
	BillingCache
	invalidated []int64
}

func (c *wireBalanceCache) InvalidateUserBalance(_ context.Context, id int64) error {
	c.invalidated = append(c.invalidated, id)
	return nil
}

func TestWireSubsiteTransferInvalidatesOwnerCaches(t *testing.T) {
	cfg := &config.Config{}
	sites := NewSubsiteService(wireCommissionStore{}, nil)
	balances := &wireBalanceCache{}
	billing := NewBillingCacheService(balances, nil, nil, nil, nil, nil, cfg, nil)
	defer billing.Stop()
	auth := &authCacheStub{}
	keys := &authRepoStub{listKeysByUserID: func(_ context.Context, id int64) ([]string, error) {
		require.Equal(t, int64(23), id)
		return []string{"owner-key"}, nil
	}}
	_, err := ProvideAPIKeyServiceWithGroupProtection(keys, nil, nil, nil, nil, auth, cfg, billing,
		nil, nil, nil, nil, nil, nil, nil, sites, nil)
	require.NoError(t, err)
	_, err = sites.ApplyCommission(t.Context(), 7, 23, CommissionAction{Source: "transfer_balance", Amount: "5"})
	require.NoError(t, err)
	require.Len(t, auth.deleteAuthKeys, 1)
	require.Equal(t, []int64{23}, balances.invalidated)
}

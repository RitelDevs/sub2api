package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"regexp"
	"strconv"
	"strings"
	"time"

	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/sql"
	"entgo.io/ent/dialect/sql/sqljson"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/paymentproviderinstance"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/payment/provider"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

// validateProviderConfig runs the provider's constructor to surface config-level
// errors at save time (e.g. wxpay missing certSerial), instead of only failing
// when an order is created. Returns the structured ApplicationError from the
// constructor so the frontend i18n layer can localize it.
//
// Only validates enabled instances — a disabled instance may be a half-filled
// draft the admin will complete later.
func (s *PaymentConfigService) validateProviderConfig(providerKey string, config map[string]string) error {
	_, err := provider.CreateProvider(providerKey, "_validate_", config)
	return err
}

// --- Provider Instance CRUD ---

func (s *PaymentConfigService) ListProviderInstances(ctx context.Context) ([]*dbent.PaymentProviderInstance, error) {
	instances, err := s.entClient.PaymentProviderInstance.Query().Order(paymentproviderinstance.BySortOrder()).All(ctx)
	if err != nil {
		return nil, err
	}
	for _, inst := range instances {
		normalizeProviderInstanceFees(inst)
	}
	return instances, nil
}

func normalizeProviderInstanceFees(inst *dbent.PaymentProviderInstance) {
	if inst == nil {
		return
	}
	if inst.FeeRate != nil {
		normalized := payment.NormalizeFeeRate(*inst.FeeRate)
		inst.FeeRate = &normalized
	}
	for method, rate := range inst.MethodFeeRates {
		inst.MethodFeeRates[method] = payment.NormalizeFeeRate(rate)
	}
}

// ProviderInstanceResponse is the API response for a provider instance.
type ProviderInstanceResponse struct {
	FeeRate         *float64           `json:"fee_rate"`
	MethodFeeRates  map[string]float64 `json:"method_fee_rates"`
	ID              int64              `json:"id"`
	ProviderKey     string             `json:"provider_key"`
	Name            string             `json:"name"`
	Config          map[string]string  `json:"config"`
	SupportedTypes  []string           `json:"supported_types"`
	Limits          string             `json:"limits"`
	Enabled         bool               `json:"enabled"`
	RefundEnabled   bool               `json:"refund_enabled"`
	AllowUserRefund bool               `json:"allow_user_refund"`
	SortOrder       int                `json:"sort_order"`
	PaymentMode     string             `json:"payment_mode"`
}

// ListProviderInstancesWithConfig returns provider instances with masked config.
func (s *PaymentConfigService) ListProviderInstancesWithConfig(ctx context.Context) ([]ProviderInstanceResponse, error) {
	instances, err := s.entClient.PaymentProviderInstance.Query().
		Order(paymentproviderinstance.BySortOrder()).All(ctx)
	if err != nil {
		return nil, err
	}
	result := make([]ProviderInstanceResponse, 0, len(instances))
	for _, inst := range instances {
		resp, err := s.ProviderInstanceForResponse(inst)
		if err != nil {
			return nil, err
		}
		result = append(result, *resp)
	}
	return result, nil
}

// ProviderInstanceForResponse is the shared safe projection for admin reads and
// writes. Internal CRUD callers retain the persisted entity, including config.
func (s *PaymentConfigService) ProviderInstanceForResponse(inst *dbent.PaymentProviderInstance) (*ProviderInstanceResponse, error) {
	normalizeProviderInstanceFees(inst)
	config, err := s.decryptAndMaskConfig(inst.ProviderKey, inst.Config)
	if err != nil {
		return nil, fmt.Errorf("mask config for instance %d: %w", inst.ID, err)
	}
	return &ProviderInstanceResponse{
		FeeRate: inst.FeeRate, MethodFeeRates: inst.MethodFeeRates,
		ID: inst.ID, ProviderKey: inst.ProviderKey, Name: inst.Name, Config: config,
		SupportedTypes: splitTypes(inst.SupportedTypes), Limits: inst.Limits,
		Enabled: inst.Enabled, RefundEnabled: inst.RefundEnabled, AllowUserRefund: inst.AllowUserRefund,
		SortOrder: inst.SortOrder, PaymentMode: inst.PaymentMode,
	}, nil
}

// decryptAndMaskConfig returns the stored config with sensitive fields omitted.
// Admin UIs display masked placeholders for these; the raw values never leave
// the server. Callers that need the full config (e.g. payment runtime) must
// use decryptConfig directly.
func (s *PaymentConfigService) decryptAndMaskConfig(providerKey, encrypted string) (map[string]string, error) {
	cfg, err := s.decryptConfig(encrypted)
	if err != nil {
		return nil, err
	}
	if cfg == nil {
		return nil, nil
	}
	masked := make(map[string]string, len(cfg))
	for k, v := range cfg {
		if isSensitiveProviderConfigField(providerKey, k) {
			continue
		}
		masked[k] = v
	}
	return masked, nil
}

// pendingOrderStatuses are order statuses considered "in progress".
var pendingOrderStatuses = []string{
	payment.OrderStatusPending,
	payment.OrderStatusPaid,
	payment.OrderStatusRecharging,
}

const (
	bepusdtOrderRecoveryWindow = 3 * time.Hour
	qufuOrderRecoveryWindow    = 3 * time.Hour
)

// providerSensitiveConfigFields is the authoritative list of config keys that
// are treated as secrets per provider. Must stay in sync with the frontend
// definition at frontend/src/components/payment/providerConfig.ts
// (PROVIDER_CONFIG_FIELDS, fields with sensitive: true).
//
// Key matching is case-insensitive. Non-listed keys (e.g. appId, notifyUrl,
// stripe publishableKey) are returned in plaintext by the admin GET API.
var providerSensitiveConfigFields = map[string]map[string]struct{}{
	payment.TypeGelv:       {"partnersecret": {}},
	payment.TypeBinancePay: {"apikey": {}, "secretkey": {}, "proxyurl": {}},
	payment.TypeOKXPay:     {"apikey": {}, "secretkey": {}, "passphrase": {}, "proxyurl": {}},
	payment.TypeBEpusdt:    {"apitoken": {}},
	payment.TypeEasyPay:    {"pkey": {}},
	payment.TypeDFY:        {"partnersecret": {}},
	payment.TypeQufu:       {"merchantkey": {}},
	payment.TypeAlipay:     {"privatekey": {}, "publickey": {}, "alipaypublickey": {}},
	payment.TypeWxpay:      {"privatekey": {}, "apiv3key": {}, "publickey": {}},
	payment.TypeStripe:     {"secretkey": {}, "webhooksecret": {}},
	payment.TypeAirwallex:  {"apikey": {}, "webhooksecret": {}},
	"squarespace":          {"clientsecret": {}, "accesstoken": {}, "refreshtoken": {}, "webhooksecret": {}},
}

// providerPendingOrderProtectedConfigFields lists config keys that cannot be
// changed while the instance has in-progress orders. This includes secrets plus
// all provider identity fields that are snapshotted into orders or used by
// webhook/refund verification.
var providerPendingOrderProtectedConfigFields = map[string]map[string]struct{}{
	payment.TypeGelv:       {"partnerid": {}, "partnersecret": {}, "productids": {}, "alipayfeeratebps": {}},
	payment.TypeBinancePay: {"apikey": {}, "secretkey": {}, "receiverid": {}, "currency": {}, "receivelink": {}},
	payment.TypeOKXPay:     {"apikey": {}, "secretkey": {}, "passphrase": {}, "receiverid": {}, "currency": {}},
	payment.TypeBEpusdt:    {"apitoken": {}, "apibase": {}, "currency": {}, "mode": {}},
	payment.TypeEasyPay:    {"pkey": {}, "pid": {}},
	payment.TypeDFY:        {"partnersecret": {}},
	payment.TypeQufu:       {"merchantkey": {}, "mchid": {}, "apibase": {}, "alipaychannel": {}, "wxpaychannel": {}, "notifyurl": {}, "returnurl": {}},
	payment.TypeAlipay:     {"privatekey": {}, "publickey": {}, "alipaypublickey": {}, "appid": {}},
	payment.TypeWxpay:      {"privatekey": {}, "apiv3key": {}, "publickey": {}, "appid": {}, "mpappid": {}, "mchid": {}, "publickeyid": {}, "certserial": {}},
	payment.TypeStripe:     {"secretkey": {}, "webhooksecret": {}, "currency": {}},
	payment.TypeAirwallex:  {"clientid": {}, "apikey": {}, "webhooksecret": {}, "apibase": {}, "accountid": {}, "currency": {}},
	"squarespace":          {"websiteid": {}, "paylinkurl": {}, "currency": {}, "referencefieldlabel": {}, "productid": {}, "paymentclaimmode": {}, "productionapproved": {}, "clientid": {}, "clientsecret": {}, "accesstoken": {}, "refreshtoken": {}, "webhooksecret": {}},
}

// providerClearableSensitiveConfigFields lists secrets that administrators can
// explicitly remove. Empty sensitive values otherwise mean "keep existing".
var providerClearableSensitiveConfigFields = map[string]map[string]struct{}{
	payment.TypeBinancePay: {"proxyurl": {}},
	payment.TypeOKXPay:     {"proxyurl": {}},
}

func isSensitiveProviderConfigField(providerKey, fieldName string) bool {
	fields, ok := providerSensitiveConfigFields[providerKey]
	if !ok {
		return false
	}
	_, found := fields[strings.ToLower(fieldName)]
	return found
}

func hasPendingOrderProtectedConfigChange(providerKey string, currentConfig, nextConfig map[string]string) bool {
	fields, ok := providerPendingOrderProtectedConfigFields[providerKey]
	if !ok {
		return false
	}
	for fieldName := range fields {
		if providerConfigFieldValue(currentConfig, fieldName) != providerConfigFieldValue(nextConfig, fieldName) {
			return true
		}
	}
	return false
}

func providerConfigFieldValue(config map[string]string, fieldName string) string {
	for key, value := range config {
		if strings.EqualFold(key, fieldName) {
			return value
		}
	}
	return ""
}

func (s *PaymentConfigService) countPendingOrders(ctx context.Context, providerInstanceID int64) (int, error) {
	return s.entClient.PaymentOrder.Query().
		Where(
			paymentorder.ProviderInstanceIDEQ(strconv.FormatInt(providerInstanceID, 10)),
			paymentorder.Or(
				paymentorder.StatusIn(pendingOrderStatuses...),
				paymentorder.And(
					paymentorder.ProviderKeyIn(payment.TypeBinancePay, payment.TypeOKXPay),
					paymentorder.StatusIn(OrderStatusExpired, OrderStatusCancelled),
					paymentorder.CreatedAtGTE(time.Now().Add(-23*time.Hour)),
				),
				// Keep the original EasyPay instance while confirmation is
				// recoverable; deleting it would strand a paid expired order.
				paymentorder.And(
					paymentorder.ProviderKeyEQ(payment.TypeEasyPay),
					paymentorder.StatusEQ(OrderStatusExpired),
					paymentorder.ExpiresAtGTE(time.Now().Add(-easyPayOrderRecoveryWindow)),
				),
				paymentorder.And(
					paymentorder.ProviderKeyEQ(payment.TypeQufu),
					paymentorder.StatusEQ(OrderStatusExpired),
					paymentorder.ExpiresAtGTE(time.Now().Add(-qufuOrderRecoveryWindow)),
				),
				// An expired embedded order can still discover a transfer during
				// historical scanning. Keep its original provider available for
				// callback verification and active reconciliation in that window.
				paymentorder.And(
					paymentorder.ProviderKeyEQ(payment.TypeBEpusdt),
					paymentorder.StatusEQ(payment.OrderStatusExpired),
					paymentorder.UpdatedAtGTE(time.Now().Add(-bepusdtOrderRecoveryWindow)),
					func(selector *sql.Selector) {
						selector.Where(sqljson.ValueEQ(selector.C(paymentorder.FieldProviderSnapshot), "embedded", sqljson.Path("collection_mode")))
					},
				),
			),
		).Count(ctx)
}

func (s *PaymentConfigService) countPendingOrdersByPlan(ctx context.Context, planID int64) (int, error) {
	return s.entClient.PaymentOrder.Query().
		Where(
			paymentorder.PlanIDEQ(planID),
			paymentorder.StatusIn(pendingOrderStatuses...),
		).Count(ctx)
}

var validProviderKeys = map[string]bool{
	payment.TypeGelv:        true,
	payment.TypeBinancePay:  true,
	payment.TypeOKXPay:      true,
	payment.TypeBEpusdt:     true,
	payment.TypeDFY:         true,
	payment.TypeQufu:        true,
	payment.TypeEasyPay:     true,
	payment.TypeAlipay:      true,
	payment.TypeWxpay:       true,
	payment.TypeStripe:      true,
	payment.TypeAirwallex:   true,
	payment.TypeSquarespace: true,
}

func (s *PaymentConfigService) CreateProviderInstance(ctx context.Context, req CreateProviderInstanceRequest) (*dbent.PaymentProviderInstance, error) {
	if req.ProviderKey != payment.TypeDFY || s.entClient.Driver().Dialect() != dialect.Postgres {
		return s.createProviderInstance(ctx, req)
	}
	// One shared merchant inbox. Serialize concurrent first-time setup across administrators.
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('dfy-checkout:api',0))`); err != nil {
		return nil, err
	}
	scoped := *s
	scoped.entClient = tx.Client()
	inst, err := scoped.createProviderInstance(ctx, req)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return inst.Unwrap(), nil
}

func (s *PaymentConfigService) createProviderInstance(ctx context.Context, req CreateProviderInstanceRequest) (*dbent.PaymentProviderInstance, error) {
	if req.ProviderKey == payment.TypeBinancePay || req.ProviderKey == payment.TypeOKXPay {
		req.RefundEnabled, req.AllowUserRefund = false, false
	}
	if (req.ProviderKey == payment.TypeBEpusdt || req.ProviderKey == payment.TypeQufu || req.ProviderKey == payment.TypeDFY) && (req.RefundEnabled || req.AllowUserRefund) {
		return nil, infraerrors.BadRequest("VALIDATION_ERROR", req.ProviderKey+" refunds are not supported")
	}
	if req.ProviderKey == payment.TypeDFY {
		exists, err := s.entClient.PaymentProviderInstance.Query().Where(paymentproviderinstance.ProviderKeyEQ(payment.TypeDFY)).Exist(ctx)
		if err != nil {
			return nil, err
		}
		if exists {
			return nil, infraerrors.Conflict("DFY_INSTANCE_EXISTS", "DFY uses a single merchant inbox")
		}
		req.PaymentMode = "redirect"
	}
	typesStr := joinTypes(req.SupportedTypes)
	if err := validateProviderRequest(req.ProviderKey, req.Name, typesStr); err != nil {
		return nil, err
	}
	if req.ProviderKey == "squarespace" {
		if err := validateSquarespacePublicConfig(req.Config); err != nil {
			return nil, err
		}
	}
	if err := validateProviderFeeRate(req.FeeRate); err != nil {
		return nil, err
	}
	if err := validateProviderMethodFeeRates(req.ProviderKey, typesStr, req.MethodFeeRates); err != nil {
		return nil, err
	}
	if req.ProviderKey == payment.TypeEasyPay {
		if err := validateEasyPayCustomMethods(req.Config, typesStr); err != nil {
			return nil, err
		}
	}
	if err := s.validateVisibleMethodEnablementConflicts(ctx, 0, req.ProviderKey, typesStr, req.Enabled); err != nil {
		return nil, err
	}
	if req.Enabled || req.ProviderKey == payment.TypeDFY {
		if err := s.validateGelvInstance(ctx, 0, req.ProviderKey, typesStr, req.RefundEnabled); err != nil {
			return nil, err
		}
		if err := s.validateProviderConfig(req.ProviderKey, req.Config); err != nil {
			return nil, err
		}
	}
	enc, err := s.encryptConfig(req.Config)
	if err != nil {
		return nil, err
	}
	allowUserRefund := req.AllowUserRefund && req.RefundEnabled
	methodFees := map[string]float64(req.MethodFeeRates)
	if methodFees == nil {
		methodFees = map[string]float64{}
	}
	created, err := s.entClient.PaymentProviderInstance.Create().
		SetNillableFeeRate(req.FeeRate).SetMethodFeeRates(methodFees).
		SetProviderKey(req.ProviderKey).SetName(req.Name).SetConfig(enc).
		SetSupportedTypes(typesStr).SetEnabled(req.Enabled).SetPaymentMode(req.PaymentMode).
		SetSortOrder(req.SortOrder).SetLimits(req.Limits).SetRefundEnabled(req.RefundEnabled).
		SetAllowUserRefund(allowUserRefund).
		Save(ctx)
	if err != nil {
		return nil, err
	}
	normalizeProviderInstanceFees(created)
	return created, nil
}

func validateProviderRequest(providerKey, name, supportedTypes string) error {
	if strings.TrimSpace(name) == "" {
		return infraerrors.BadRequest("VALIDATION_ERROR", "provider name is required")
	}
	if !validProviderKeys[providerKey] {
		return infraerrors.BadRequest("VALIDATION_ERROR", fmt.Sprintf("invalid provider key: %s", providerKey))
	}
	if providerKey == payment.TypeBEpusdt {
		for _, method := range splitTypes(supportedTypes) {
			if !payment.IsBEpusdtTradeType(method) {
				return infraerrors.BadRequest("VALIDATION_ERROR", fmt.Sprintf("unsupported bepusdt payment network: %s", method))
			}
		}
	}
	if providerKey == payment.TypeBinancePay {
		for _, method := range splitTypes(supportedTypes) {
			if method != payment.TypeBinancePay {
				return infraerrors.BadRequest("VALIDATION_ERROR", "Binance UID only supports binance_pay")
			}
		}
	}
	if providerKey == payment.TypeOKXPay {
		for _, method := range splitTypes(supportedTypes) {
			if method != payment.TypeOKXPay {
				return infraerrors.BadRequest("VALIDATION_ERROR", "OKX UID only supports okx_pay")
			}
		}
	}
	if providerKey == payment.TypeDFY && supportedTypes != payment.TypeWxpay {
		return infraerrors.BadRequest("VALIDATION_ERROR", "DFY only supports wxpay")
	}
	if providerKey == payment.TypeQufu {
		for _, method := range splitTypes(supportedTypes) {
			if method != payment.TypeAlipay && method != payment.TypeWxpay {
				return infraerrors.BadRequest("VALIDATION_ERROR", "qufu supports only alipay and wxpay")
			}
		}
	}
	// supported_types can be empty (provider accepts no payment types until configured)
	return nil
}

var easyPayCustomMethodCodePattern = regexp.MustCompile(`^[a-z0-9_-]+$`)
var easyPayUpstreamMethodCodePattern = regexp.MustCompile(`^[a-z0-9_.-]+$`)

type easyPayCustomMethodConfig struct {
	Type         string `json:"type"`
	UpstreamType string `json:"upstreamType"`
	DisplayName  string `json:"displayName"`
}

func validateEasyPayCustomMethods(config map[string]string, supportedTypes string) error {
	if config == nil {
		config = map[string]string{}
	}
	raw := strings.TrimSpace(config["customMethods"])
	methods := make([]easyPayCustomMethodConfig, 0)
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &methods); err != nil {
			return infraerrors.BadRequest("VALIDATION_ERROR", "customMethods must be a JSON array")
		}
	}

	customTypes := make(map[string]struct{}, len(methods))
	for _, method := range methods {
		method.Type = strings.TrimSpace(method.Type)
		method.UpstreamType = strings.TrimSpace(method.UpstreamType)
		if method.Type == "" || method.UpstreamType == "" {
			return infraerrors.BadRequest("VALIDATION_ERROR", "customMethods upstreamType is required")
		}
		if !easyPayCustomMethodCodePattern.MatchString(method.Type) {
			return infraerrors.BadRequest("VALIDATION_ERROR", "customMethods type may only contain lowercase letters, digits, underscores, and hyphens")
		}
		if !easyPayUpstreamMethodCodePattern.MatchString(method.UpstreamType) {
			return infraerrors.BadRequest("VALIDATION_ERROR", "customMethods upstreamType may only contain lowercase letters, digits, periods, underscores, and hyphens")
		}
		if easyPayCustomMethodTypeConflictsWithBuiltin(method.Type) {
			return infraerrors.BadRequest("VALIDATION_ERROR", "customMethods type cannot start with alipay or wxpay")
		}
		if _, exists := customTypes[method.Type]; exists {
			return infraerrors.BadRequest("VALIDATION_ERROR", "duplicate customMethods type")
		}
		customTypes[method.Type] = struct{}{}
	}

	for _, supportedType := range splitTypes(supportedTypes) {
		supportedType = strings.TrimSpace(supportedType)
		if supportedType == "" || supportedType == payment.TypeAlipay || supportedType == payment.TypeWxpay {
			continue
		}
		if !easyPayCustomMethodCodePattern.MatchString(supportedType) {
			return infraerrors.BadRequest("VALIDATION_ERROR", fmt.Sprintf("supported EasyPay custom type %s may only contain lowercase letters, digits, underscores, and hyphens", supportedType))
		}
		if _, exists := customTypes[supportedType]; !exists {
			return infraerrors.BadRequest("VALIDATION_ERROR", fmt.Sprintf("supported EasyPay custom type %s has no customMethods mapping", supportedType))
		}
	}
	return nil
}

func easyPayCustomMethodTypeConflictsWithBuiltin(methodType string) bool {
	return strings.HasPrefix(methodType, payment.TypeAlipay) || strings.HasPrefix(methodType, payment.TypeWxpay)
}

// UpdateProviderInstance updates a provider instance by ID (patch semantics).
// NOTE: This function exceeds 30 lines due to per-field nil-check patch update
// boilerplate and pending-order safety checks.
func (s *PaymentConfigService) UpdateProviderInstance(ctx context.Context, id int64, req UpdateProviderInstanceRequest) (*dbent.PaymentProviderInstance, error) {
	current, err := s.entClient.PaymentProviderInstance.Get(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("load provider instance: %w", err)
	}
	if current.ProviderKey == payment.TypeOKXPay {
		return s.updateOKXProviderInstance(ctx, id, req)
	}
	if current.ProviderKey != payment.TypeBinancePay {
		return s.updateProviderInstance(ctx, id, req, current)
	}
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockBinanceProviderInstance(ctx, tx, id); err != nil {
		return nil, err
	}
	// Reload after locking: another administrator may have saved while waiting.
	current, err = tx.PaymentProviderInstance.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	transactional := *s
	transactional.entClient = tx.Client()
	updated, err := transactional.updateProviderInstance(ctx, id, req, current)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return updated.Unwrap(), nil
}

func (s *PaymentConfigService) updateProviderInstance(ctx context.Context, id int64, req UpdateProviderInstanceRequest, current *dbent.PaymentProviderInstance) (*dbent.PaymentProviderInstance, error) {
	var err error
	var pendingOrderCount *int
	getPendingOrderCount := func() (int, error) {
		if pendingOrderCount != nil {
			return *pendingOrderCount, nil
		}
		count, err := s.countPendingOrders(ctx, id)
		if err != nil {
			return 0, fmt.Errorf("check pending orders: %w", err)
		}
		pendingOrderCount = &count
		return count, nil
	}
	nextEnabled := current.Enabled
	if req.Enabled != nil {
		nextEnabled = *req.Enabled
	}
	nextSupportedTypes := current.SupportedTypes
	if req.SupportedTypes != nil {
		nextSupportedTypes = joinTypes(req.SupportedTypes)
	}
	if req.FeeRate.Set {
		if err := validateProviderFeeRate(req.FeeRate.Value); err != nil {
			return nil, err
		}
	}
	if req.MethodFeeRates != nil {
		if err := validateProviderMethodFeeRatesUpdate(current.ProviderKey, nextSupportedTypes, req.MethodFeeRates, current.MethodFeeRates); err != nil {
			return nil, err
		}
	}
	if current.ProviderKey == payment.TypeBinancePay || current.ProviderKey == payment.TypeOKXPay {
		disabled := false
		req.RefundEnabled, req.AllowUserRefund = &disabled, &disabled
		if err := validateProviderRequest(current.ProviderKey, current.Name, nextSupportedTypes); err != nil {
			return nil, err
		}
	}
	if current.ProviderKey == payment.TypeDFY && req.PaymentMode != nil && *req.PaymentMode != "redirect" {
		return nil, infraerrors.BadRequest("VALIDATION_ERROR", "DFY checkout requires redirect mode")
	}
	if current.ProviderKey == payment.TypeBEpusdt || current.ProviderKey == payment.TypeQufu || current.ProviderKey == payment.TypeDFY {
		if err := validateProviderRequest(current.ProviderKey, current.Name, nextSupportedTypes); err != nil {
			return nil, err
		}
		if (req.RefundEnabled != nil && *req.RefundEnabled) || (req.AllowUserRefund != nil && *req.AllowUserRefund) {
			return nil, infraerrors.BadRequest("VALIDATION_ERROR", current.ProviderKey+" refunds are not supported")
		}
	}
	if err := s.validateVisibleMethodEnablementConflicts(ctx, id, current.ProviderKey, nextSupportedTypes, nextEnabled); err != nil {
		return nil, err
	}
	var mergedConfig map[string]string
	if req.Config != nil {
		currentConfig, err := s.decryptConfig(current.Config)
		if err != nil {
			return nil, fmt.Errorf("decrypt existing config: %w", err)
		}
		mergedConfig, err = s.mergeConfig(ctx, id, req.Config)
		if err != nil {
			return nil, err
		}
		if hasPendingOrderProtectedConfigChange(current.ProviderKey, currentConfig, mergedConfig) {
			count, err := getPendingOrderCount()
			if err != nil {
				return nil, err
			}
			if count > 0 {
				return nil, infraerrors.Conflict("PENDING_ORDERS", "instance has pending orders").
					WithMetadata(map[string]string{"count": strconv.Itoa(count)})
			}
		}
	}
	if req.Enabled != nil && !*req.Enabled {
		count, err := getPendingOrderCount()
		if err != nil {
			return nil, err
		}
		if count > 0 {
			return nil, infraerrors.Conflict("PENDING_ORDERS", "instance has pending orders").
				WithMetadata(map[string]string{"count": strconv.Itoa(count)})
		}
	}
	configToValidate := mergedConfig
	if configToValidate == nil {
		configToValidate, err = s.decryptConfig(current.Config)
		if err != nil {
			return nil, fmt.Errorf("decrypt existing config: %w", err)
		}
	}
	if current.ProviderKey == payment.TypeEasyPay {
		if err := validateEasyPayCustomMethods(configToValidate, nextSupportedTypes); err != nil {
			return nil, err
		}
	}
	if current.ProviderKey == "squarespace" {
		if err := validateSquarespacePublicConfig(configToValidate); err != nil {
			return nil, err
		}
	}
	// Validate merged config when the instance will end up enabled.
	// This surfaces provider-level errors (e.g. wxpay missing certSerial) at save time,
	// so admins see them in the dialog instead of only when an order is created.
	finalEnabled := current.Enabled
	if req.Enabled != nil {
		finalEnabled = *req.Enabled
	}
	if finalEnabled || current.ProviderKey == payment.TypeDFY {
		refundEnabled := current.RefundEnabled
		if req.RefundEnabled != nil {
			refundEnabled = *req.RefundEnabled
		}
		if err := s.validateGelvInstance(ctx, id, current.ProviderKey, nextSupportedTypes, refundEnabled); err != nil {
			return nil, err
		}
		if err := s.validateProviderConfig(current.ProviderKey, configToValidate); err != nil {
			return nil, err
		}
	}
	u := s.entClient.PaymentProviderInstance.UpdateOneID(id)
	if req.FeeRate.Set {
		if req.FeeRate.Value == nil {
			u.ClearFeeRate()
		} else {
			u.SetFeeRate(*req.FeeRate.Value)
		}
	}
	if req.MethodFeeRates != nil {
		u.SetMethodFeeRates(req.MethodFeeRates)
	}
	if req.Name != nil {
		u.SetName(*req.Name)
	}
	if mergedConfig != nil {
		enc, err := s.encryptConfig(mergedConfig)
		if err != nil {
			return nil, err
		}
		u.SetConfig(enc)
	}
	if req.SupportedTypes != nil {
		// Check pending orders before removing payment types
		count, err := getPendingOrderCount()
		if err != nil {
			return nil, err
		}
		if count > 0 {
			// Load current instance to compare types
			oldTypes := strings.Split(current.SupportedTypes, ",")
			newTypes := req.SupportedTypes
			for _, ot := range oldTypes {
				ot = strings.TrimSpace(ot)
				if ot == "" {
					continue
				}
				found := false
				for _, nt := range newTypes {
					if strings.TrimSpace(nt) == ot {
						found = true
						break
					}
				}
				if !found {
					return nil, infraerrors.Conflict("PENDING_ORDERS", "cannot remove payment types while instance has pending orders").
						WithMetadata(map[string]string{"count": strconv.Itoa(count)})
				}
			}
		}
		u.SetSupportedTypes(joinTypes(req.SupportedTypes))
	}
	if req.Enabled != nil {
		u.SetEnabled(*req.Enabled)
	}
	if req.SortOrder != nil {
		u.SetSortOrder(*req.SortOrder)
	}
	if req.Limits != nil {
		u.SetLimits(*req.Limits)
	}
	if req.RefundEnabled != nil {
		u.SetRefundEnabled(*req.RefundEnabled)
		// Cascade: turning off refund_enabled also disables allow_user_refund
		if !*req.RefundEnabled {
			u.SetAllowUserRefund(false)
		}
	}
	if req.AllowUserRefund != nil {
		// Only allow enabling when refund_enabled is (or will be) true
		if *req.AllowUserRefund {
			refundEnabled := false
			if req.RefundEnabled != nil {
				refundEnabled = *req.RefundEnabled
			} else {
				refundEnabled = current.RefundEnabled
			}
			if refundEnabled {
				u.SetAllowUserRefund(true)
			}
		} else {
			u.SetAllowUserRefund(false)
		}
	}
	if req.PaymentMode != nil {
		u.SetPaymentMode(*req.PaymentMode)
	}
	updated, err := u.Save(ctx)
	if err != nil {
		return nil, err
	}
	normalizeProviderInstanceFees(updated)
	return updated, nil
}

// GetUserRefundEligibleInstanceIDs returns provider instance IDs that allow user refund.
func (s *PaymentConfigService) GetUserRefundEligibleInstanceIDs(ctx context.Context) ([]string, error) {
	instances, err := s.entClient.PaymentProviderInstance.Query().
		Where(
			paymentproviderinstance.RefundEnabledEQ(true),
			paymentproviderinstance.AllowUserRefundEQ(true),
		).Select(paymentproviderinstance.FieldID).All(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(instances))
	for _, inst := range instances {
		ids = append(ids, strconv.FormatInt(int64(inst.ID), 10))
	}
	return ids, nil
}

func (s *PaymentConfigService) mergeConfig(ctx context.Context, id int64, newConfig map[string]string) (map[string]string, error) {
	inst, err := s.entClient.PaymentProviderInstance.Get(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("load existing provider: %w", err)
	}
	existing, err := s.decryptConfig(inst.Config)
	if err != nil {
		return nil, fmt.Errorf("decrypt existing config for instance %d: %w", id, err)
	}
	if existing == nil {
		existing = map[string]string{}
	}
	for k, v := range newConfig {
		// Preserve existing secrets when the client submits an empty value
		// (admin UI omits the value to indicate "leave unchanged").
		if v == "" && isSensitiveProviderConfigField(inst.ProviderKey, k) && !isClearableSensitiveProviderConfigField(inst.ProviderKey, k) {
			continue
		}
		existing[k] = v
	}
	return existing, nil
}

func isClearableSensitiveProviderConfigField(providerKey, fieldName string) bool {
	fields, ok := providerClearableSensitiveConfigFields[providerKey]
	if !ok {
		return false
	}
	_, found := fields[strings.ToLower(fieldName)]
	return found
}

// decryptConfig accepts historic plaintext JSON and AES ciphertext. New writes
// use versioned AES-GCM; corruption of a new encrypted record fails closed.
func (s *PaymentConfigService) decryptConfig(stored string) (map[string]string, error) {
	if stored == "" {
		return nil, nil
	}
	var cfg map[string]string
	if strings.HasPrefix(stored, "enc:v1:") {
		plain, err := s.DecryptPrivatePaymentData(stored)
		if err != nil {
			return nil, err
		}
		if err = json.Unmarshal([]byte(plain), &cfg); err != nil {
			return nil, fmt.Errorf("parse encrypted provider config: %w", err)
		}
		return cfg, nil
	}
	if err := json.Unmarshal([]byte(stored), &cfg); err == nil {
		return cfg, nil
	}
	// Compatibility for earlier unversioned AES-GCM ciphertext.
	if len(s.encryptionKey) == payment.AES256KeySize {
		//nolint:staticcheck // SA1019: intentional legacy fallback, scheduled for removal
		if plaintext, err := payment.Decrypt(stored, s.encryptionKey); err == nil {
			if err := json.Unmarshal([]byte(plaintext), &cfg); err == nil {
				return cfg, nil
			}
		}
	}
	slog.Warn("payment provider config unreadable, treating as empty for re-entry",
		"stored_len", len(stored))
	return nil, nil
}

func (s *PaymentConfigService) DeleteProviderInstance(ctx context.Context, id int64) error {
	current, err := s.entClient.PaymentProviderInstance.Get(ctx, id)
	if err != nil {
		return err
	}
	if current.ProviderKey == payment.TypeDFY {
		used, err := s.entClient.PaymentOrder.Query().Where(paymentorder.ProviderInstanceIDEQ(strconv.FormatInt(id, 10))).Exist(ctx)
		if err != nil {
			return err
		}
		if used {
			return infraerrors.Conflict("DFY_HISTORY_EXISTS", "Retain the historical instance for payment and refund reconciliation")
		}
	}
	if current.ProviderKey == payment.TypeOKXPay {
		return s.deleteOKXProviderInstance(ctx, id)
	}
	if current.ProviderKey != payment.TypeBinancePay {
		return s.deleteProviderInstance(ctx, id)
	}
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockBinanceProviderInstance(ctx, tx, id); err != nil {
		return err
	}
	transactional := *s
	transactional.entClient = tx.Client()
	if err := transactional.deleteProviderInstance(ctx, id); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *PaymentConfigService) deleteProviderInstance(ctx context.Context, id int64) error {
	count, err := s.countPendingOrders(ctx, id)
	if err != nil {
		return fmt.Errorf("check pending orders: %w", err)
	}
	if count > 0 {
		return infraerrors.Conflict("PENDING_ORDERS",
			fmt.Sprintf("this instance has %d in-progress orders and cannot be deleted — wait for orders to complete or disable the instance first", count))
	}
	return s.entClient.PaymentProviderInstance.DeleteOneID(id).Exec(ctx)
}

// encryptConfig protects all new provider config writes with the configured
// TOTP encryption key. Existing plaintext records remain readable.
func (s *PaymentConfigService) encryptConfig(cfg map[string]string) (string, error) {
	data, err := json.Marshal(cfg)
	if err != nil {
		return "", fmt.Errorf("marshal config: %w", err)
	}
	return s.EncryptPrivatePaymentData(string(data))
}

// EncryptPrivatePaymentData is also used by durable OAuth token state. It never
// exposes the shared key and has no plaintext fallback when the key is missing.
func (s *PaymentConfigService) EncryptPrivatePaymentData(plain string) (string, error) {
	if s == nil || len(s.encryptionKey) != payment.AES256KeySize {
		return "", infraerrors.ServiceUnavailable("PAYMENT_ENCRYPTION_UNAVAILABLE", "payment credentials require a configured 32-byte encryption key")
	}
	encrypted, err := payment.Encrypt(plain, s.encryptionKey)
	if err != nil {
		return "", err
	}
	return "enc:v1:" + encrypted, nil
}
func (s *PaymentConfigService) DecryptPrivatePaymentData(stored string) (string, error) {
	if s == nil || len(s.encryptionKey) != payment.AES256KeySize {
		return "", infraerrors.ServiceUnavailable("PAYMENT_ENCRYPTION_UNAVAILABLE", "payment credential encryption key is unavailable")
	}
	if !strings.HasPrefix(stored, "enc:v1:") {
		return "", fmt.Errorf("unsupported private payment data format")
	}
	return payment.Decrypt(strings.TrimPrefix(stored, "enc:v1:"), s.encryptionKey)
}

func validateSquarespacePublicConfig(config map[string]string) error {
	allowed := map[string]bool{"websiteId": true, "payLinkUrl": true, "currency": true, "referenceFieldLabel": true, "paymentClaimMode": true, "productId": true, "productionApproved": true, "orderScopeMode": true, "paymentPurpose": true, "expectedServiceName": true, "reviewedLocalOrderId": true, "reviewedExternalOrderId": true, "reviewedCheckoutReference": true, "reviewedUserId": true}
	for key := range config {
		if !allowed[key] {
			return infraerrors.BadRequest("INVALID_SQUARESPACE_PUBLIC_CONFIG", "Squarespace provider config only accepts public payment settings; use the OAuth import endpoint for credentials")
		}
	}
	if raw, exists := config["productId"]; exists && strings.TrimSpace(raw) != "" {
		canonical, err := canonicalSquarespaceProductID(raw)
		if err != nil {
			return infraerrors.BadRequest("INVALID_SQUARESPACE_PUBLIC_CONFIG", err.Error())
		}
		config["productId"] = canonical
	}
	if mode := config["orderScopeMode"]; mode != "" && mode != provider.SquarespaceScopeFixedProduct && mode != provider.SquarespaceScopeDedicatedSiteService {
		return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "unsupported website business scope")
	}
	if config["orderScopeMode"] == provider.SquarespaceScopeDedicatedSiteService && (config["paymentPurpose"] != provider.SquarespaceBalanceTopupPurpose || config["expectedServiceName"] != provider.SquarespaceExpectedServiceName) {
		return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "dedicated website must explicitly declare balance-only sales and the service name")
	}
	reviewCount := 0
	for _, key := range []string{"reviewedLocalOrderId", "reviewedExternalOrderId", "reviewedCheckoutReference", "reviewedUserId"} {
		if config[key] != "" {
			reviewCount++
		}
	}
	if reviewCount != 0 && reviewCount != 4 {
		return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "legacy review requires a complete exact tuple")
	}
	if reviewCount == 4 {
		for _, key := range []string{"reviewedLocalOrderId", "reviewedUserId"} {
			id, err := strconv.ParseInt(config[key], 10, 64)
			if err != nil || id <= 0 {
				return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "legacy review IDs must be exact positive numbers")
			}
		}
		if _, err := canonicalSquarespaceProductID(config["reviewedExternalOrderId"]); err != nil {
			return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "legacy external ID is invalid")
		}
		if !squarespaceCheckoutReferencePattern.MatchString(config["reviewedCheckoutReference"]) {
			return infraerrors.BadRequest("INVALID_SQUARESPACE_SCOPE", "legacy checkout reference is invalid")
		}
	}
	if approval := config["productionApproved"]; approval != "" && approval != "true" && approval != "false" {
		return infraerrors.BadRequest("INVALID_SQUARESPACE_PUBLIC_CONFIG", "production approval must be true or false")
	}
	if mode := config["paymentClaimMode"]; mode != "" && mode != "reference" && mode != "receipt_otp" {
		return infraerrors.BadRequest("INVALID_PAYMENT_CLAIM_MODE", "Squarespace claim mode must be reference or receipt_otp")
	}
	return nil
}

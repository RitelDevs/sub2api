package service

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
	"github.com/gin-gonic/gin"
)

// ModelPrism account prototype. The isolated harness is its only caller.
// It answers whether the existing Responses account-test path can collect a
// frozen HuePrint round for offline scoring without using the public scheduler.
type modelPrismProbe struct {
	TrialKey     string  `json:"trialKey"`
	Format       string  `json:"format"`
	SystemPrompt string  `json:"systemPrompt"`
	UserPrompt   string  `json:"userPrompt"`
	Temperature  float64 `json:"temperature"`
}

type modelPrismResponse struct {
	TrialKey  string `json:"trialKey"`
	RawText   string `json:"rawText,omitempty"`
	LatencyMs int64  `json:"latencyMs"`
	Error     string `json:"error,omitempty"`
}

type modelPrismProbeKey struct{}

type modelPrismExecution struct {
	probe  modelPrismProbe
	target [32]byte
	stop   string
}

func modelPrismExecutionFrom(ctx context.Context) *modelPrismExecution {
	execution, _ := ctx.Value(modelPrismProbeKey{}).(*modelPrismExecution)
	return execution
}

func modelPrismRoute(account *Account, model string) ([32]byte, error) {
	var empty [32]byte
	if account == nil || account.Platform != PlatformOpenAI || account.IsSyntheticUITest() ||
		account.IsCredentialShadow() || account.IsOpenAIAgentIdentity() || account.IsExcelOAuth() ||
		account.IsExcelBPSEnabled() || account.IsPrismBrowserEnabledForModel(model) || account.IsSIWCEnabled() ||
		account.gatewayProtocolsPending() || account.OpenAIRequestProxyEnabled() || account.IsOpenAIPassthroughEnabled() ||
		account.AuthConnectionID != "" || !account.IsModelSupported(model) {
		return empty, errors.New("unsupported ModelPrism route")
	}
	mapped := account.GetMappedModel(model)
	if account.RequiresGatewayBorrowUpstream(mapped) || isOpenAIImageModel(mapped) || account.AllowsExtraImageModel(model) || account.AllowsExtraImageModel(mapped) {
		return empty, errors.New("unsupported ModelPrism model route")
	}
	switch account.Type {
	case AccountTypeOAuth:
		if account.GetOpenAIAccessToken() == "" {
			return empty, errors.New("missing OAuth credential")
		}
	case AccountTypeAPIKey:
		if !openai_compat.ShouldUseResponsesAPI(account.Extra) || account.GetOpenAIProtocolAPIKey() == "" {
			return empty, errors.New("ModelPrism requires a Responses API key")
		}
	default:
		return empty, errors.New("unsupported ModelPrism account type")
	}
	proxy := ""
	if account.ProxyID != nil {
		if account.Proxy == nil {
			return empty, errors.New("missing configured proxy")
		}
		proxy = account.Proxy.URL()
	}
	// Keep the digest in-process. A credential or routing change fences off
	// the remainder of the round without persisting either value.
	state, err := json.Marshal([]any{account.ID, account.Type, account.UpdatedAt, account.ProxyID, proxy, account.Credentials, account.Extra, mapped})
	if err != nil {
		return empty, errors.New("cannot freeze ModelPrism route")
	}
	return sha256.Sum256(state), nil
}

func (x *modelPrismExecution) applyPayload(payload map[string]any, oauth bool) {
	if oauth {
		required, _ := payload["instructions"].(string)
		payload["instructions"] = required + "\n\n" + x.probe.SystemPrompt
		return
	}
	payload["instructions"] = x.probe.SystemPrompt
	payload["temperature"] = x.probe.Temperature
	payload["max_output_tokens"] = 128
}

func modelPrismTerminalCompleted(event map[string]any) bool {
	response, _ := event["response"].(map[string]any)
	if response["status"] != "completed" || response["error"] != nil || response["incomplete_details"] != nil {
		return false
	}
	output, _ := response["output"].([]any)
	for _, item := range output {
		message, _ := item.(map[string]any)
		content, _ := message["content"].([]any)
		for _, part := range content {
			value, _ := part.(map[string]any)
			if value["type"] == "refusal" {
				return false
			}
		}
	}
	return true
}

func (s *AccountTestService) collectModelPrismPrototype(ctx context.Context, accountID int64, model, effort string, probes []modelPrismProbe) ([]modelPrismResponse, error) {
	if len(probes) != 30 {
		return nil, errors.New("ModelPrism quick requires 30 trials")
	}
	keys := make(map[string]bool, len(probes))
	for _, probe := range probes {
		if probe.TrialKey == "" || keys[probe.TrialKey] || probe.UserPrompt == "" || len(probe.UserPrompt)+len(probe.SystemPrompt) > 4096 {
			return nil, errors.New("invalid or duplicate ModelPrism trial")
		}
		keys[probe.TrialKey] = true
	}
	account, err := s.accountRepo.GetByID(ctx, accountID)
	if err != nil || account == nil || account.ID != accountID {
		return nil, errors.New("ModelPrism account unavailable")
	}
	target, err := modelPrismRoute(account, model)
	if err != nil {
		return nil, err
	}
	var replies []modelPrismResponse
	for _, probe := range probes {
		if err := ctx.Err(); err != nil {
			return replies, err
		}
		started := time.Now()
		exec := &modelPrismExecution{probe: probe, target: target}
		sampleCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
		writer := &pelicanRecorder{ResponseRecorder: httptest.NewRecorder(), cancel: cancel}
		c, _ := gin.CreateTestContext(writer)
		c.Request = (&http.Request{Header: make(http.Header)}).WithContext(context.WithValue(sampleCtx, modelPrismProbeKey{}, exec))
		err := s.TestPelicanAccountConnection(c, accountID, model, probe.UserPrompt, effort)
		cancel()
		if err := ctx.Err(); err != nil {
			return replies, err
		}
		text, message := parsePelicanOutput(writer.Body.String())
		reply := modelPrismResponse{TrialKey: probe.TrialKey, LatencyMs: time.Since(started).Milliseconds()}
		switch {
		case exec.stop != "":
			reply.Error = exec.stop
		case err != nil || message != "" || writer.overflow || len(text) > 4096:
			reply.Error = "generation_failed"
		default:
			reply.RawText = strings.TrimSpace(text)
		}
		replies = append(replies, reply)
		if reply.Error != "" {
			break
		}
	}
	return replies, nil
}

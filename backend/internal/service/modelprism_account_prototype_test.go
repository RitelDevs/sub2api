//go:build unit

package service

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/stretchr/testify/require"
)

type modelPrismPrototypeRepo struct {
	AccountRepository
	accounts map[int64]*Account
	writes   int
}

func (r *modelPrismPrototypeRepo) GetByID(_ context.Context, id int64) (*Account, error) {
	return r.accounts[id], nil
}

func (r *modelPrismPrototypeRepo) SetError(context.Context, int64, string) error {
	r.writes++
	return nil
}

func (r *modelPrismPrototypeRepo) UpdateExtra(context.Context, int64, map[string]any) error {
	r.writes++
	return nil
}

type modelPrismPrototypeUpstream struct {
	HTTPUpstream
	run func(*http.Request, string, int64) (*http.Response, error)
}

func (u modelPrismPrototypeUpstream) DoWithTLS(req *http.Request, proxy string, id int64, _ int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	return u.run(req, proxy, id)
}

func TestModelPrismPrototypeOfflineRound(t *testing.T) {
	cli := os.Getenv("SUB2API_MODELPRISM_PROTOTYPE_CLI")
	if cli == "" {
		t.Skip("provide the pinned ModelPrismSkill script path in SUB2API_MODELPRISM_PROTOTYPE_CLI")
	}
	work := t.TempDir()
	planPath := filepath.Join(work, "plan.json")
	output, err := exec.Command("node", cli, "plan", "--preset", "quick", "--claimed", "gpt-6.2-astra", "--out", planPath).CombinedOutput()
	require.NoError(t, err, "%s", output)
	var plan struct {
		Jobs []modelPrismProbe `json:"jobs"`
	}
	data, err := os.ReadFile(planPath)
	require.NoError(t, err)
	require.NoError(t, json.Unmarshal(data, &plan))
	require.Len(t, plan.Jobs, 30)

	for _, scenario := range []string{"api_key_complete", "oauth_complete", "oauth_401", "oauth_429", "oauth_truncated", "oauth_refusal", "oauth_route_changed", "oauth_cancelled"} {
		t.Run(scenario, func(t *testing.T) {
			apiKey := &Account{ID: 71, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{
				"api_key": "fixture-api-key", "base_url": "https://example.com", "model_mapping": map[string]any{"public-model": "gpt-6.2-astra"},
			}}
			proxyID := int64(27)
			oauth := &Account{ID: 72, Platform: PlatformOpenAI, Type: AccountTypeOAuth, ProxyID: &proxyID,
				Proxy: &Proxy{Protocol: "http", Host: "proxy.example", Port: 8080}, Credentials: map[string]any{
					"access_token": "fixture-oauth-token", "chatgpt_account_id": "fixture-workspace", "model_mapping": map[string]any{"public-model": "gpt-6.2-astra"},
				}}
			repo := &modelPrismPrototypeRepo{accounts: map[int64]*Account{apiKey.ID: apiKey, oauth.ID: oauth}}
			target := oauth
			if scenario == "api_key_complete" {
				target = apiKey
			}
			calls := 0
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			upstream := modelPrismPrototypeUpstream{run: func(req *http.Request, proxy string, id int64) (*http.Response, error) {
				job := plan.Jobs[calls]
				calls++
				require.Equal(t, target.ID, id)
				var payload struct {
					Model        string            `json:"model"`
					Instructions string            `json:"instructions"`
					Reasoning    map[string]string `json:"reasoning"`
					Input        []struct {
						Content []struct {
							Text string `json:"text"`
						} `json:"content"`
					} `json:"input"`
					Temperature *float64 `json:"temperature"`
				}
				require.NoError(t, json.NewDecoder(req.Body).Decode(&payload))
				require.Equal(t, "gpt-6.2-astra", payload.Model)
				require.Equal(t, "low", payload.Reasoning["effort"])
				require.Len(t, payload.Input, 1)
				require.Len(t, payload.Input[0].Content, 1)
				require.Equal(t, job.UserPrompt, payload.Input[0].Content[0].Text)
				if target == apiKey {
					require.Equal(t, "https://example.com/v1/responses", req.URL.String())
					require.Equal(t, "Bearer fixture-api-key", req.Header.Get("Authorization"))
					require.Empty(t, proxy)
					require.Equal(t, job.SystemPrompt, payload.Instructions)
					require.NotNil(t, payload.Temperature)
					require.Equal(t, job.Temperature, *payload.Temperature)
				} else {
					require.Equal(t, chatgptCodexAPIURL, req.URL.String())
					require.Equal(t, "Bearer fixture-oauth-token", req.Header.Get("Authorization"))
					require.Equal(t, oauth.Proxy.URL(), proxy)
					require.True(t, strings.HasSuffix(payload.Instructions, "\n\n"+job.SystemPrompt))
					require.Nil(t, payload.Temperature)
				}
				if calls == 2 && scenario == "oauth_route_changed" {
					oauth.Credentials["access_token"] = "changed-after-two"
				}
				if calls == 2 && scenario == "oauth_cancelled" {
					cancel()
					return nil, context.Canceled
				}
				color := "#3A7FC4"
				if job.Format == "rgb_triplet" {
					color = "58,127,196"
				}
				if job.Format == "single_word" {
					color = "blue"
				}
				frame, marshalErr := json.Marshal(map[string]string{"type": "response.output_text.delta", "delta": color})
				require.NoError(t, marshalErr)
				delta := "data: " + string(frame) + "\n\n"
				if calls == 3 {
					switch scenario {
					case "oauth_401":
						return newJSONResponse(http.StatusUnauthorized, "fixture-oauth-token"), nil
					case "oauth_429":
						return newJSONResponse(http.StatusTooManyRequests, "fixture-oauth-token"), nil
					case "oauth_truncated":
						return newJSONResponse(http.StatusOK, delta), nil
					case "oauth_refusal":
						return newJSONResponse(http.StatusOK, delta+"data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\",\"output\":[{\"content\":[{\"type\":\"refusal\"}]}]}}\n\n"), nil
					}
				}
				resp := newJSONResponse(http.StatusOK, delta+"data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\"}}\n\n")
				resp.Header.Set("x-codex-primary-used-percent", "91")
				return resp, nil
			}}
			svc := &AccountTestService{accountRepo: repo, httpUpstream: upstream, cfg: &config.Config{}}
			replies, err := svc.collectModelPrismPrototype(ctx, target.ID, "public-model", "low", plan.Jobs)
			require.Zero(t, repo.writes)
			if scenario == "oauth_cancelled" {
				require.ErrorIs(t, err, context.Canceled)
				require.Equal(t, 2, calls)
				require.Len(t, replies, 1)
				return
			}
			require.NoError(t, err)
			wantResponses := 2
			if strings.HasSuffix(scenario, "_complete") {
				require.Equal(t, 30, calls)
				wantResponses = 30
			} else {
				wantCalls := 3
				if scenario == "oauth_route_changed" {
					wantCalls = 2
				}
				require.Equal(t, wantCalls, calls)
				require.Len(t, replies, 3)
				wantError := map[string]string{"oauth_route_changed": "route_changed", "oauth_401": "upstream_http_401", "oauth_429": "upstream_http_429", "oauth_truncated": "generation_failed", "oauth_refusal": "generation_failed"}
				require.Equal(t, wantError[scenario], replies[2].Error)
				require.Empty(t, replies[2].RawText)
			}
			encoded, err := json.Marshal(replies)
			require.NoError(t, err)
			require.NotContains(t, string(encoded), "fixture-oauth-token")
			inputPath := filepath.Join(t.TempDir(), "responses.json")
			require.NoError(t, os.WriteFile(inputPath, encoded, 0600))
			result, err := exec.Command("node", cli, "score", "--input", inputPath, "--plan", planPath, "--source-mode", "external_samples", "--quiet").Output()
			require.NoError(t, err)
			var scored struct {
				PlannedCalls int `json:"plannedCalls"`
				FailedCalls  int `json:"failedCalls"`
				Report       struct {
					Insufficient bool `json:"insufficientData"`
					Query        struct {
						Completed int `json:"completedResponses"`
					} `json:"queryStats"`
				} `json:"report"`
			}
			require.NoError(t, json.Unmarshal(result, &scored))
			require.Equal(t, 30, scored.PlannedCalls)
			require.Equal(t, wantResponses, scored.Report.Query.Completed)
			require.Equal(t, 30-wantResponses, scored.FailedCalls)
			require.Equal(t, wantResponses == 2, scored.Report.Insufficient)
			t.Logf("account=%d upstream_requests=%d writes=%d score_planned=%d score_responded=%d score_failed=%d", target.ID, calls, repo.writes, scored.PlannedCalls, scored.Report.Query.Completed, scored.FailedCalls)
		})
	}
}

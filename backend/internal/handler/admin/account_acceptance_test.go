package admin

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type acceptanceAccounts struct {
	service.AccountRepository
	items map[int64]*service.Account
}

func (repo *acceptanceAccounts) GetByID(_ context.Context, id int64) (*service.Account, error) {
	return repo.items[id], nil
}

type acceptanceMock struct {
	service.HTTPUpstream
	calls      atomic.Int32
	restricted bool
	foreign    bool
}

func (mock *acceptanceMock) DoWithTLS(req *http.Request, _ string, _ int64, _ int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	mock.calls.Add(1)
	if !strings.HasSuffix(req.URL.Host, ".invalid") || req.URL.Path != "/v1/responses" {
		return nil, fmt.Errorf("unexpected destination")
	}
	raw, _ := io.ReadAll(req.Body)
	payload := gjson.ParseBytes(raw)
	respond := func(status int, body string) *http.Response {
		content := "application/json"
		if payload.Get("stream").Bool() && status == 200 {
			content = "text/event-stream"
			body = `data: {"type":"response.completed","response":` + body + "}\n\n"
		}
		return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": []string{content}}, Body: io.NopCloser(strings.NewReader(body))}
	}
	if mock.restricted && payload.Get("reasoning.effort").String() == "xhigh" {
		return respond(400, `{"error":{"code":"unsupported_value","param":"reasoning.effort","message":"sensitive_filler"}}`), nil
	}
	model := payload.Get("model").String()
	if model == "fixture-busy" {
		return respond(429, `{"error":{"message":"sensitive_filler"}}`), nil
	}
	if model == "fixture-empty" {
		return respond(200, `{"status":"completed","output":[]}`), nil
	}
	if mock.foreign {
		model = "other-model"
	}
	text := "OK"
	if payload.Get("tool_choice").String() == "required" {
		nonce := strings.Fields(payload.Get("input.0.content").String())[4]
		arguments := fmt.Sprintf(`{"nonce":%q}`, strings.TrimSuffix(nonce, "."))
		return respond(200, fmt.Sprintf(`{"id":"resp_first","model":%q,"status":"completed","output":[{"type":"function_call","name":"verify","call_id":"call_local","arguments":%q}]}`, model, arguments)), nil
	}
	if payload.Get("tool_choice").String() == "none" {
		if payload.Get("input.1.call_id").String() != "call_local" || payload.Get("input.2.call_id").String() != "call_local" || payload.Get("input.2.type").String() != "function_call_output" {
			return nil, fmt.Errorf("unpaired")
		}
		text = payload.Get("input.2.output").String()
		if mock.restricted {
			text = "sensitive_filler"
		}
	}
	return respond(200, fmt.Sprintf(`{"id":"resp_final","model":%q,"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":%q}]}]}`, model, text)), nil
}

type acceptancePair struct {
	service.HTTPUpstream
	upstreams map[int64]*acceptanceMock
}

func (pair acceptancePair) DoWithTLS(req *http.Request, proxy string, id int64, limit int, profile *tlsfingerprint.Profile) (*http.Response, error) {
	return pair.upstreams[id].DoWithTLS(req, proxy, id, limit, profile)
}

func TestAccountAcceptanceStandard(t *testing.T) {
	socket := os.Getenv("ACCEPTANCE_TEST_SOCKET")
	if socket == "" {
		t.Skip("requires a disposable local PostgreSQL socket")
	}
	require.True(t, filepath.IsAbs(socket) && filepath.Base(socket) == "pg37" && !strings.ContainsAny(socket, " '\n\t"))
	db, err := sql.Open("postgres", fmt.Sprintf("host=%s port=15437 dbname=postgres sslmode=disable", socket))
	require.NoError(t, err)
	defer db.Close()
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`CREATE TEMP TABLE accounts(id bigint PRIMARY KEY);
 CREATE TEMP TABLE usage_logs(id bigint PRIMARY KEY,account_id bigint,api_key_id bigint,request_id text,created_at timestamptz,requested_model text,upstream_model text,upstream_response_model text,upstream_model_mismatch boolean,request_type smallint,stream boolean,openai_ws_mode boolean,inbound_endpoint text,upstream_endpoint text,input_tokens int,cache_read_tokens int,requested_reasoning_effort text,reasoning_effort text);
 CREATE TEMP TABLE usage_billing_quotes(api_key_id bigint,request_id text);
 CREATE TEMP TABLE request_timing_details(usage_log_id bigint,detail jsonb);`)
	require.NoError(t, err)
	migration, err := os.ReadFile("../../../migrations/433_account_acceptance.sql")
	require.NoError(t, err)
	_, err = db.Exec(strings.Replace(string(migration), "CREATE TABLE", "CREATE TEMP TABLE", 1))
	require.NoError(t, err)
	accounts := &acceptanceAccounts{items: make(map[int64]*service.Account)}
	pair := acceptancePair{upstreams: make(map[int64]*acceptanceMock)}
	for index, name := range []string{"echo", "limited"} {
		id := int64(71001 + index)
		_, err = db.Exec(`INSERT INTO accounts VALUES($1)`, id)
		require.NoError(t, err)
		account := &service.Account{ID: id, Name: name, Type: service.AccountTypeAPIKey, Platform: service.PlatformOpenAI, Status: service.StatusActive, Schedulable: false, Credentials: map[string]any{"base_url": "https://" + name + ".invalid", "api_key": "synthetic_only"}, Extra: map[string]any{"openai_responses_supported": true}}
		account.SetUpstreamModelMetadataSnapshot(service.UpstreamModelMetadataSnapshot{Models: map[string]service.UpstreamModelMetadata{"gpt-6.3-astra": {ID: "gpt-6.3-astra", SupportedReasoningLevels: []string{"none"}}, "gpt-6.2-sol": {ID: "gpt-6.2-sol"}}})
		accounts.items[id] = account
		pair.upstreams[id] = &acceptanceMock{restricted: index == 1}
	}
	_, err = db.Exec(`INSERT INTO usage_logs SELECT n,71001,1,'client:'||n,now(),'gpt-6.3-astra','gpt-6.3-astra',CASE WHEN n=3 THEN 'wrong' ELSE 'gpt-6.3-astra' END,false,2,true,false,'/v1/responses','/v1/responses',100,500,'xhigh','xhigh' FROM generate_series(1,5) n;
 INSERT INTO usage_billing_quotes SELECT 1,'client:'||n FROM generate_series(1,4) n;
 INSERT INTO request_timing_details SELECT n,'{"operation":{"final_outcome":"completed","delivery":"terminal_written","evidence_status":"observed","content_kind":"tool"},"terminal_flushed":"response.completed"}' FROM unnest(ARRAY[1,3,4,4,5]) n;`)
	require.NoError(t, err)
	tests := service.NewAccountTestService(accounts, nil, nil, nil, nil, pair, &config.Config{}, nil)
	handler := &AccountHandler{acceptance: service.NewAccountAcceptance(db, tests, "synthetic-test")}
	router := gin.New()
	router.Use(func(ctx *gin.Context) {
		if ctx.GetHeader("X-Lab-Actor") != "missing" {
			actor := int64(10)
			if ctx.GetHeader("X-Lab-Actor") == "other" {
				actor++
			}
			ctx.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: actor})
			ctx.Set(string(middleware.ContextKeyUserRole), service.RoleAdmin)
			if ctx.GetHeader("X-Lab-Actor") == "user" {
				ctx.Set(string(middleware.ContextKeyUserRole), "user")
			}
		}
	})
	group := router.Group("/api/v1/admin/accounts/:id/acceptance")
	group.GET("", handler.Acceptance)
	group.POST("/preview", handler.PreviewAcceptance)
	group.POST("/confirm", handler.ConfirmAcceptance)
	if os.Getenv("ACCEPTANCE_LAB_BROWSER") == "1" {
		server := &http.Server{Addr: "127.0.0.1:18377", Handler: router, ReadHeaderTimeout: 3 * time.Second}
		timer := time.AfterFunc(6*time.Minute, func() { server.Close() })
		defer timer.Stop()
		require.ErrorIs(t, server.ListenAndServe(), http.ErrServerClosed)
		return
	}
	request := func(id int64, path, body, actor string, status int) gjson.Result {
		t.Helper()
		method := "GET"
		if body != "" {
			method = "POST"
		}
		ctx := httptest.NewRequest(method, "/api/v1/admin/accounts/"+strconv.FormatInt(id, 10)+"/acceptance"+path, strings.NewReader(body))
		ctx.Header.Set("Content-Type", "application/json")
		ctx.Header.Set("X-Lab-Actor", actor)
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, ctx)
		require.Equal(t, status, recorder.Code, recorder.Body.String())
		for _, forbidden := range []string{"synthetic_only", ".invalid", "sensitive_filler", "call_local", "nonce", "resp_first"} {
			require.NotContains(t, recorder.Body.String(), forbidden)
		}
		return gjson.Get(recorder.Body.String(), "data")
	}
	const path = "?model=gpt-6.3-astra&protocol=sse"
	request(71001, path, "", "missing", 403)
	request(71001, path, "", "user", 403)
	view := request(71001, path, "", "", 200)
	require.Len(t, view.Get("models").Array(), 2)
	require.EqualValues(t, 3, view.Get("usage").Int())
	require.EqualValues(t, 1, view.Get("complete").Int())
	require.EqualValues(t, 1, view.Get("tools").Int())
	require.EqualValues(t, 1, view.Get("xhigh").Int())
	require.Zero(t, request(71002, path, "", "", 200).Get("usage").Int())
	require.Equal(t, "ws_off", request(71001, "?model=gpt-6.3-astra&protocol=ws", "", "", 200).Get("blocked").String())
	preview := func(id int64, model, protocol, suite string) string {
		raw := fmt.Sprintf(`{"model":%q,"protocol":%q,"suite":%q}`, model, protocol, suite)
		plan := request(id, "/preview", raw, "", 200)
		require.Equal(t, "unknown", plan.Get("estimate").String())
		require.NotEmpty(t, plan.Get("id").String())
		if suite == "quick" || suite == "tool" {
			require.EqualValues(t, 2, plan.Get("requests").Int())
		} else {
			require.EqualValues(t, 1, plan.Get("requests").Int())
		}
		return strings.TrimSuffix(raw, "}") + `,"confirmed":true,"id":"` + plan.Get("id").String() + `"}`
	}
	first := pair.upstreams[71001]
	second := pair.upstreams[71002]
	plan := preview(71001, "gpt-6.3-astra", "sse", "quick")
	request(71001, "/confirm", plan, "user", 403)
	request(71001, "/confirm", strings.Replace(plan, "true", "false", 1), "", 400)
	request(71001, "/confirm", plan, "other", 409)
	request(71002, "/confirm", plan, "", 409)
	request(71001, "/confirm", strings.Replace(plan, "quick", "basic", 1), "", 409)
	require.Zero(t, first.calls.Load())
	require.Zero(t, second.calls.Load())
	_, err = db.Exec(`UPDATE account_acceptance_runs SET created_at=now()-interval '6 minutes'`)
	require.NoError(t, err)
	request(71001, "/confirm", plan, "", 409)
	require.Zero(t, first.calls.Load())
	plan = preview(71001, "gpt-6.3-astra", "sse", "quick")
	require.Equal(t, "loop_verified", request(71001, "/confirm", plan, "", 200).Get("outcome").String())
	request(71001, "/confirm", plan, "", 409)
	require.EqualValues(t, 2, first.calls.Load())
	require.Zero(t, second.calls.Load())
	for _, sample := range []struct {
		id                              int64
		model, protocol, suite, outcome string
	}{
		{71002, "gpt-6.3-astra", "http", "xhigh", "unsupported_effort"}, {71002, "gpt-6.3-astra", "sse", "tool", "loop_unverified"},
		{71001, "gpt-6.2-sol", "http", "basic", "verified"}, {71001, "gpt-6.3-astra", "sse", "xhigh", "parameter_only"},
		{71001, "fixture-busy", "http", "basic", "temporary"}, {71001, "fixture-empty", "http", "basic", "incomplete"},
	} {
		body := preview(sample.id, sample.model, sample.protocol, sample.suite)
		require.Equal(t, sample.outcome, request(sample.id, "/confirm", body, "", 200).Get("outcome").String())
	}
	require.EqualValues(t, 3, second.calls.Load())
	require.False(t, accounts.items[71002].Schedulable)
	first.foreign = true
	require.Equal(t, "model_unverified", request(71001, "/confirm", preview(71001, "gpt-6.3-astra", "sse", "basic"), "", 200).Get("outcome").String())
	plan = preview(71001, "gpt-6.3-astra", "sse", "quick")
	before := first.calls.Load()
	accounts.items[71001].Credentials["model_mapping"] = map[string]any{"gpt-6.3-astra": "gpt-6.2-sol", "gpt-6.2-sol": "gpt-6.2-sol"}
	request(71001, "/confirm", plan, "", 409)
	require.Equal(t, before, first.calls.Load())
	view = request(71001, path, "", "", 200)
	require.True(t, view.Get("history.0.stale").Bool())
	require.Equal(t, "mapped", view.Get("blocked").String())
	other := request(71001, "?model=gpt-6.2-sol&protocol=http", "", "", 200)
	require.Len(t, other.Get("history").Array(), 1)
	require.False(t, other.Get("history.0.stale").Bool())
	accounts.items[71001].Credentials["base_url"] = "https://changed.invalid"
	require.True(t, request(71001, "?model=gpt-6.2-sol&protocol=http", "", "", 200).Get("history.0.stale").Bool())
	var raw string
	require.NoError(t, db.QueryRow(`SELECT json_agg(r)::text FROM account_acceptance_runs r`).Scan(&raw))
	require.True(t, json.Valid([]byte(raw)))
	for _, value := range []string{"synthetic_only", ".invalid", "sensitive_filler", "call_local", "nonce", "resp_first"} {
		require.NotContains(t, raw, value)
	}
}

package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const handoffCall = `{"type":"function_call","name":"spawn_agent","namespace":"collaboration","status":"completed","call_id":"call_worker","encrypted_function_args":["message"],"arguments":"{\"task_name\":\"worker\",\"message\":\"sealed-task\"}"}`
const handoffAgent = `{"type":"agent_message","id":"amsg_fixture","author":"/root","recipient":"/root/worker","content":[{"type":"input_text","text":"Message Type: NEW_TASK\nTask name: /root/worker\nSender: /root\nPayload:\n"},{"type":"encrypted_content","encrypted_content":"sealed-task"}]}`
const handoffChild = `{"model":"gpt-6-astra","input":[` + handoffAgent + `]}`

func handoffManager(t *testing.T, svc *OpenAIGatewayService, ctx context.Context, name, body string) (*openAIWSAgentRecovery, *Account) {
	t.Helper()
	_, c, account := issue715WSManager(t, svc, ctx)
	SetOpenAIWSRecoveryPrincipal(c, 317, 715)
	c.Request.Header.Set(codexTurnMetadataHeader, `{"agent_name":"`+name+`"}`)
	ctx = svc.WithOpenAIWSAgentRecovery(ctx, c, []byte(body), "fixture-session", "gpt-6-astra")
	manager := newOpenAIWSAgentRecovery(svc, ctx, c)
	t.Cleanup(manager.abort)
	return manager, account
}

func handoffProducer(t *testing.T, svc *OpenAIGatewayService, ctx context.Context, accountID int64) *openAIWSAgentRecovery {
	t.Helper()
	const source = `{"model":"gpt-6-astra","input":[]}`
	manager, account := handoffManager(t, svc, ctx, "/root", source)
	account.ID = accountID
	require.NoError(t, issue715WSBegin(t, manager, account, source, "ctx_pool"))
	require.False(t, manager.request.delivery.toolEnabled)
	return manager
}

func handoffTerminal(output string) []byte {
	return []byte(`{"type":"response.completed","response":{"id":"resp_fixture","status":"completed","output":[` + output + `]}}`)
}

func TestOpenAICodexHandoffDelivery(t *testing.T) {
	for _, scenario := range []string{"complete", "done_empty", "done_only", "excluded", "contradiction", "duplicate_target", "duplicate_call", "failed_write", "cancel", "lost_guard", "wire_changed", "route_changed", "session_conflict", "envelope_changed", "lost_index"} {
		t.Run(scenario, func(t *testing.T) {
			svc := &OpenAIGatewayService{cfg: &config.Config{}}
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			parent := handoffProducer(t, svc, ctx, 1)
			err := parent.write([]byte(`{"type":"response.output_item.done","item":`+handoffCall+`}`), func() error {
				short, stop := context.WithTimeout(t.Context(), time.Millisecond)
				defer stop()
				early, _ := handoffManager(t, svc, short, "/root/worker", handoffChild)
				var recovery *OpenAIAgentRecoveryError
				require.ErrorAs(t, openAIAgentRecoveryFromContext(early.ctx).lookupErr, &recovery)
				require.Equal(t, "delivery_pending", recovery.Reason)
				return nil
			})
			require.NoError(t, err)
			output := handoffCall
			switch scenario {
			case "done_empty":
				output = ""
			case "excluded":
				output = `{"type":"message","role":"assistant","content":[]}`
			case "contradiction":
				output = strings.Replace(handoffCall, "sealed-task", "changed", 1)
			case "duplicate_target":
				output += "," + strings.Replace(handoffCall, "call_worker", "call_other", 1)
			case "duplicate_call":
				output += "," + handoffCall
			}
			if scenario == "done_only" {
				parent.abort()
			} else {
				err = parent.write(handoffTerminal(output), func() error {
					if scenario == "failed_write" {
						return errors.New("downstream lost")
					}
					if scenario == "cancel" {
						cancel()
					}
					return nil
				})
				if scenario == "failed_write" {
					require.Error(t, err)
				} else {
					require.NoError(t, err)
				}
			}
			child, account := handoffManager(t, svc, t.Context(), "/root/worker", handoffChild)
			initial := openAIAgentRecoveryFromContext(child.ctx)
			if scenario == "lost_guard" {
				require.Len(t, initial.handoffReads, 1)
				delete(svc.agentMessageRecovery.toolProofs, initial.handoffReads[0].proof.CallKey)
			}
			if scenario == "lost_index" {
				require.Len(t, initial.handoffReads, 1)
				delete(svc.agentMessageRecovery.toolProofs, initial.handoffReads[0].key)
			}
			if scenario == "route_changed" {
				account.ID++
			}
			if scenario == "session_conflict" {
				child.c.Request.Header.Set("Session-Id", "other")
			}
			mode := "ctx_pool"
			if scenario == "wire_changed" {
				mode = "other"
			}
			body := handoffChild
			if scenario == "envelope_changed" {
				body = strings.Replace(body, "amsg_fixture", "amsg_modified", 1)
			}
			err = issue715WSBegin(t, child, account, body, mode)
			if scenario != "complete" && scenario != "done_empty" {
				require.Error(t, err)
				if scenario == "lost_index" {
					var failure *OpenAIAgentRecoveryError
					require.ErrorAs(t, err, &failure)
					require.Equal(t, "owner_unavailable", failure.Reason)
					require.False(t, failure.MissingAgentPayload())
				}
				require.Empty(t, svc.agentMessageRecovery.bindings)
				return
			}
			require.NoError(t, err)
			require.True(t, OpenAIAgentRecoveryNoReplay(child.ctx))
			require.Empty(t, initial.known)
			require.Len(t, initial.handoffReads, 1)
			require.NoError(t, child.write(handoffTerminal(""), func() error { return nil }))
			next, _ := handoffManager(t, svc, t.Context(), "/root/worker", body)
			r := openAIAgentRecoveryFromContext(next.ctx)
			require.Len(t, r.known, 1)
			require.Empty(t, r.handoffReads)
		})
	}
}

func TestOpenAICodexHandoffScope(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	parent := handoffProducer(t, svc, t.Context(), 1)
	require.NoError(t, parent.write(handoffTerminal(handoffCall), func() error { return nil }))
	child, _ := handoffManager(t, svc, t.Context(), "/root/worker", handoffChild)
	r := openAIAgentRecoveryFromContext(child.ctx)
	require.Len(t, r.handoffReads, 1)
	child.c.Request.Header.Del("session_id")
	for _, session := range []string{"fixture-session", "other"} {
		body := strings.Replace(handoffChild, `"input":`, `"client_metadata":{"session_id":"`+session+`"},"prompt_cache_key":"same","input":`, 1)
		ctx := svc.WithOpenAIWSAgentRecovery(t.Context(), child.c, []byte(body), "fixture-session", "gpt-6-astra")
		require.Equal(t, session == "fixture-session", openAIAgentRecoveryFromContext(ctx).owner != nil)
	}
	for _, change := range []func(*openAIAgentRecoveryRequest){
		func(r *openAIAgentRecoveryRequest) { r.keyID++ },
		func(r *openAIAgentRecoveryRequest) { r.userID++ },
		func(r *openAIAgentRecoveryRequest) { r.groupID++ },
		func(r *openAIAgentRecoveryRequest) { r.model = "other" },
	} {
		other := *r
		change(&other)
		require.NotEqual(t, r.handoffReads[0].key, other.inputHandoffKey(gjson.Parse(handoffAgent)))
	}
}

func TestOpenAICodexHandoffMixedHistory(t *testing.T) {
	for _, id := range []int64{1, 2} {
		svc := &OpenAIGatewayService{cfg: &config.Config{}}
		old := strings.Replace(handoffAgent, "sealed-task", "previous", 1)
		producer := handoffProducer(t, svc, t.Context(), id)
		require.NoError(t, producer.write(handoffTerminal(old), func() error { return nil }))
		parent := handoffProducer(t, svc, t.Context(), 1)
		require.NoError(t, parent.write(handoffTerminal(handoffCall), func() error { return nil }))
		input := strings.Replace(handoffChild, handoffAgent, old+","+handoffAgent, 1)
		child, account := handoffManager(t, svc, t.Context(), "/root/worker", input)
		err := issue715WSBegin(t, child, account, input, "ctx_pool")
		if id == 1 {
			require.NoError(t, err)
			require.Len(t, child.request.known, 1)
			require.Len(t, child.request.handoffReads, 1)
		} else {
			require.Error(t, err)
		}
	}
}

func TestOpenAICodexHandoffAtomicBind(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}}
	parent := handoffProducer(t, svc, t.Context(), 1)
	other := strings.NewReplacer("sealed-task", "second", "call_worker", "call_other").Replace(handoffCall)
	require.NoError(t, parent.write(handoffTerminal(handoffCall+","+other), func() error { return nil }))
	input := strings.Replace(handoffChild, handoffAgent, handoffAgent+","+strings.Replace(handoffAgent, "sealed-task", "second", 1), 1)
	child, _ := handoffManager(t, svc, t.Context(), "/root/worker", input)
	request := openAIAgentRecoveryFromContext(child.ctx)
	require.Len(t, request.handoffReads, 2)
	first, second := request.handoffReads[0], request.handoffReads[1]
	record := svc.agentMessageRecovery.toolProofs[second.key]
	delete(svc.agentMessageRecovery.toolProofs, second.key)
	require.Error(t, svc.bindCodexHandoffs(t.Context(), request))
	require.Equal(t, first.raw, svc.agentMessageRecovery.toolProofs[first.key].raw)
	svc.agentMessageRecovery.toolProofs[second.key] = record
	competitor, _ := handoffManager(t, svc, t.Context(), "/root/worker", strings.ReplaceAll(input, "amsg_fixture", "amsg_changed"))
	competing := openAIAgentRecoveryFromContext(competitor.ctx)
	results := make(chan error, 2)
	for _, r := range []*openAIAgentRecoveryRequest{request, competing} {
		go func() { results <- svc.bindCodexHandoffs(t.Context(), r) }()
	}
	a, b := <-results, <-results
	require.NotEqual(t, a == nil, b == nil)
}

func TestOpenAICodexHandoffCooldown(t *testing.T) {
	for _, reason := range []string{"owner_rate_limited", "owner_overloaded"} {
		failure := &OpenAIAgentRecoveryError{Reason: reason, RetryAt: time.Now().Add(time.Minute)}
		initial := &openAIInitialOwnerUnavailableError{cause: failure}
		require.False(t, OpenAIWSInitialOwnerCanRebuild(initial, []byte(handoffChild)))
		require.True(t, OpenAIWSInitialOwnerCanRebuild(initial, []byte(`{"input":"visible task"}`)))
		require.False(t, failure.MissingAgentPayload())
	}
}

func TestOpenAICodexHandoffDuplicateDelivery(t *testing.T) {
	for _, change := range []string{"call", "message"} {
		svc := &OpenAIGatewayService{cfg: &config.Config{}}
		first := handoffProducer(t, svc, t.Context(), 1)
		require.NoError(t, first.write(handoffTerminal(handoffCall), func() error { return nil }))
		second := handoffProducer(t, svc, t.Context(), 1)
		call := strings.Replace(handoffCall, "call_worker", "call_repeat", 1)
		if change == "message" {
			call = strings.Replace(handoffCall, "sealed-task", "other", 1)
		}
		require.NoError(t, second.write(handoffTerminal(call), func() error { return nil }))
		child, _ := handoffManager(t, svc, t.Context(), "/root/worker", handoffChild)
		r := openAIAgentRecoveryFromContext(child.ctx)
		require.Nil(t, r.owner)
		require.Error(t, r.lookupErr)
	}
}

func TestOpenAICodexHandoffDeclaration(t *testing.T) {
	const declaration = `{"type":"namespace","name":"collaboration","tools":[{"type":"function","name":"spawn_agent","parameters":{"type":"object","properties":{"message":{"type":"string","encrypted":true},"task_name":{"type":"string"}},"required":["message","task_name"]}}]}`
	const standard = `{"tools":[` + declaration + `]}`
	const lite = `{"input":[{"type":"additional_tools","tools":[` + declaration + `]}]}`
	for _, body := range []string{standard, lite} {
		require.True(t, codexHandoffDeclarations([]byte(body))["spawn_agent"])
		for _, bad := range []string{
			strings.Replace(body, `"encrypted":true`, `"encrypted":"true"`, 1),
			strings.Replace(body, `"encrypted":true`, `"encrypted":false`, 1),
			strings.Replace(body, `"encrypted":true`, `"encrypted":false,"encrypted":true`, 1),
			strings.Replace(body, declaration, declaration+","+declaration, 1),
			strings.Replace(body, `"required":["message",`, `"required":[`, 1),
			strings.Replace(body, "collaboration", "unrelated", 1),
		} {
			require.False(t, codexHandoffDeclarations([]byte(bad))["spawn_agent"])
		}
	}
	require.Empty(t, codexHandoffDeclarations([]byte(strings.Replace(lite, "additional_tools", "tool_search_output", 1))))
	missing := strings.Replace(handoffCall, `"encrypted_function_args":["message"],`, "", 1)
	require.NotEqual(t, handoffCall, missing)
	for _, marker := range []string{"[]", "null", "false", `["unrelated"]`} {
		explicit := strings.Replace(handoffCall, `["message"]`, marker, 1)
		for _, order := range [][2]string{{explicit, missing}, {missing, explicit}} {
			svc := &OpenAIGatewayService{cfg: &config.Config{}}
			parent := handoffProducer(t, svc, t.Context(), 1)
			parent.request.delivery.declaredHandoffs = codexHandoffDeclarations([]byte(standard))
			require.NoError(t, parent.write([]byte(`{"type":"response.output_item.done","item":`+order[0]+`}`), func() error { return nil }))
			require.NoError(t, parent.write(handoffTerminal(order[1]), func() error { return nil }))
			child, _ := handoffManager(t, svc, t.Context(), "/root/worker", handoffChild)
			require.Nil(t, openAIAgentRecoveryFromContext(child.ctx).owner)
		}
	}
}

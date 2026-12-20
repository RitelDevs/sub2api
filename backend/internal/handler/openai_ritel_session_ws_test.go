package handler

import (
	"context"
	"errors"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type ritelWSReceiptKey struct{}

type ritelWSReceiptRecorder struct {
	model     string
	accounts  []int64
	finishes  int
	delivered bool
	result    *service.OpenAIForwardResult
}

func (receipt *ritelWSReceiptRecorder) Context(ctx context.Context) context.Context {
	return context.WithValue(ctx, ritelWSReceiptKey{}, receipt)
}

func (receipt *ritelWSReceiptRecorder) Selected(account *service.Account, decision service.OpenAIAccountScheduleDecision) {
	receipt.accounts = append(receipt.accounts, account.ID)
}

func (receipt *ritelWSReceiptRecorder) Finish(result *service.OpenAIForwardResult, delivered bool) {
	receipt.finishes++
	receipt.result, receipt.delivered = result, delivered
}

const ritelWSSuccess = `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed"}}`

func ritelWSFixtureResult() *service.OpenAIForwardResult {
	return &service.OpenAIForwardResult{RequestID: "resp_fixture", OpenAIWSMode: true, UpstreamTerminalEvent: "response.completed"}
}

func TestOpenAIRitelSessionWSCompletionProofBothOrders(test *testing.T) {
	for _, scenario := range []struct {
		name, payload, requestID, terminal string
		accepted                           bool
	}{
		{name: "completed", payload: ritelWSSuccess, accepted: true},
		{name: "done", payload: `{"type":"response.done","response":{"status":"completed","id":"resp_fixture","error":null}}`, terminal: "response.done", accepted: true},
		{name: "matching_outer_id", payload: `{"type":"response.completed","response_id":"resp_fixture","response":{"status":"completed","id":"resp_fixture"}}`, accepted: true},
		{name: "missing_status", payload: `{"type":"response.completed","response":{"id":"resp_fixture"}}`},
		{name: "null_status", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":null}}`},
		{name: "failed_status", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"failed"}}`},
		{name: "outer_id_only", payload: `{"type":"response.completed","response_id":"resp_fixture","response":{"status":"completed"}}`},
		{name: "conflicting_outer_id", payload: `{"type":"response.completed","response_id":"resp_other","response":{"id":"resp_fixture","status":"completed"}}`},
		{name: "wrong_id_kind", payload: `{"type":"response.completed","response":{"id":"msg_fixture","status":"completed"}}`, requestID: "msg_fixture"},
		{name: "mismatched_id", payload: ritelWSSuccess, requestID: "resp_other"},
		{name: "mismatched_terminal", payload: ritelWSSuccess, terminal: "response.done"},
		{name: "nested_error", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed","error":{}}}`},
		{name: "outer_error", payload: `{"type":"response.completed","error":{},"response":{"id":"resp_fixture","status":"completed"}}`},
		{name: "incomplete_details", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed","incomplete_details":{}}}`},
		{name: "duplicate_status", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed","status":"failed"}}`},
		{name: "duplicate_id", payload: `{"type":"response.completed","response":{"id":"resp_fixture","\u0069d":"resp_other","status":"completed"}}`},
		{name: "duplicate_type", payload: `{"type":"response.completed","type":"response.failed","response":{"id":"resp_fixture","status":"completed"}}`},
		{name: "duplicate_response", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed"},"response":{}}`},
		{name: "trailing_object", payload: ritelWSSuccess + `{}`},
		{name: "invalid_utf8", payload: `{"type":"response.completed","response":{"id":"resp_fixture","status":"completed","metadata":"` + "\xff" + `"}}`},
	} {
		for _, order := range []string{"result_first", "delivery_first"} {
			test.Run(scenario.name+"/"+order, func(test *testing.T) {
				receipt := &ritelWSReceiptRecorder{}
				session := openAIRitelSessionWS{begin: func([]byte, string) openAIRitelWSReceipt { return receipt }}
				session.start(1, []byte(`{"type":"response.create"}`), "model")
				session.selected(&service.Account{ID: 1}, service.OpenAIAccountScheduleDecision{})
				session.attempt()
				result := ritelWSFixtureResult()
				if scenario.requestID != "" {
					result.RequestID = scenario.requestID
				}
				if scenario.terminal != "" {
					result.UpstreamTerminalEvent = scenario.terminal
				}
				if order == "result_first" {
					session.end(1, result, nil, false)
					require.Zero(test, receipt.finishes)
				}
				session.delivery([]byte(scenario.payload), nil)
				if order == "delivery_first" {
					require.False(test, receipt.delivered)
					session.end(1, result, nil, false)
				}
				session.close()
				require.Equal(test, 1, receipt.finishes)
				require.Equal(test, scenario.accepted, receipt.delivered)
				require.Equal(test, scenario.accepted, receipt.result != nil)
			})
		}
	}
}

func TestOpenAIRitelSessionWSDuplicateReceiptBeforePairing(test *testing.T) {
	for _, order := range []string{"result_first", "delivery_first"} {
		test.Run(order, func(test *testing.T) {
			receipt := &ritelWSReceiptRecorder{}
			session := openAIRitelSessionWS{begin: func([]byte, string) openAIRitelWSReceipt { return receipt }}
			session.start(1, []byte(`{"type":"response.create"}`), "model")
			session.selected(&service.Account{ID: 1}, service.OpenAIAccountScheduleDecision{})
			session.attempt()
			if order == "result_first" {
				session.end(1, ritelWSFixtureResult(), nil, false)
				session.end(1, ritelWSFixtureResult(), nil, false)
				session.delivery([]byte(ritelWSSuccess), nil)
			} else {
				session.delivery([]byte(ritelWSSuccess), nil)
				session.delivery([]byte(ritelWSSuccess), nil)
				session.end(1, ritelWSFixtureResult(), nil, false)
			}
			session.close()
			require.Equal(test, 1, receipt.finishes)
			require.False(test, receipt.delivered)
			require.Nil(test, receipt.result)
		})
	}
}

func TestOpenAIRitelSessionWSLogicalTurns(test *testing.T) {
	var receipts []*ritelWSReceiptRecorder
	session := openAIRitelSessionWS{begin: func(_ []byte, model string) openAIRitelWSReceipt {
		receipt := &ritelWSReceiptRecorder{model: model}
		receipts = append(receipts, receipt)
		return receipt
	}}
	ctx := context.Background()
	frame := []byte(`{"type":"response.create"}`)
	first := &service.Account{ID: 1}
	backup := &service.Account{ID: 2}
	decision := service.OpenAIAccountScheduleDecision{}
	session.start(1, frame, "first-model")
	require.Same(test, receipts[0], session.selectionContext(ctx).Value(ritelWSReceiptKey{}))
	session.selected(first, decision)
	session.attempt()
	session.end(1, nil, &service.UpstreamFailoverError{StatusCode: 429}, false)
	session.delivery([]byte(ritelWSSuccess), nil)
	require.Zero(test, receipts[0].finishes)
	require.Same(test, receipts[0], session.selectionContext(ctx).Value(ritelWSReceiptKey{}))
	session.selected(backup, decision)
	session.attempt()
	result := ritelWSFixtureResult()
	session.end(1, result, nil, false)
	result.RequestID = "billing-mutated-copy"
	require.Zero(test, receipts[0].finishes)
	session.delivery([]byte(ritelWSSuccess), nil)
	require.Equal(test, []int64{1, 2}, receipts[0].accounts)
	require.True(test, receipts[0].delivered)
	require.Equal(test, "resp_fixture", receipts[0].result.RequestID)
	require.Nil(test, session.selectionContext(ctx).Value(ritelWSReceiptKey{}))

	session.start(2, frame, "next-model")
	session.selected(backup, decision)
	session.mapped(2, "next-model")
	session.end(2, nil, errors.New("unsent attempt"), false)
	session.attempt()
	session.mapped(1, "next-model")
	session.delivery([]byte(ritelWSSuccess), nil)
	require.Zero(test, receipts[1].finishes)
	session.end(1, ritelWSFixtureResult(), nil, false)
	require.Len(test, receipts, 2)
	require.Equal(test, "next-model", receipts[1].model)
	require.True(test, receipts[1].delivered)
	require.Nil(test, session.selectionContext(ctx).Value(ritelWSReceiptKey{}))
	session.close()
	require.Equal(test, 1, receipts[0].finishes)
	require.Equal(test, 1, receipts[1].finishes)
}

func TestOpenAIRitelSessionWSNoLearning(test *testing.T) {
	for _, scenario := range []string{
		"early_close", "no_write", "write_error", "disconnected", "canceled", "turn_error", "blocked", "warmup", "warmup_nil",
		"wrong_id", "missing_id", "failed_status", "failed_event", "incomplete", "no_terminal", "model_changed", "failed_attempt",
	} {
		test.Run(scenario, func(test *testing.T) {
			receipt := &ritelWSReceiptRecorder{}
			session := openAIRitelSessionWS{begin: func([]byte, string) openAIRitelWSReceipt { return receipt }}
			frame := `{"type":"response.create"}`
			if scenario == "warmup" {
				frame = `{"type":"response.create","generate":false}`
			}
			session.start(1, []byte(frame), "model")
			session.selected(&service.Account{ID: 1}, service.OpenAIAccountScheduleDecision{})
			session.attempt()
			result := ritelWSFixtureResult()
			var turnErr, writeErr error
			terminal := ritelWSSuccess
			switch scenario {
			case "write_error":
				writeErr = errors.New("write failed")
			case "disconnected":
				result.ClientDisconnect = true
			case "canceled":
				result.WSClientCanceled = true
			case "turn_error":
				turnErr = errors.New("failed")
			case "failed_attempt":
				turnErr, result = &service.UpstreamFailoverError{StatusCode: 429}, nil
			case "warmup_nil":
				result = nil
			case "wrong_id":
				result.RequestID = "resp_other"
			case "missing_id":
				terminal = `{"type":"response.completed","response":{"status":"completed"}}`
			case "failed_status":
				terminal = `{"type":"response.completed","response":{"id":"resp_fixture","status":"failed"}}`
			case "failed_event":
				terminal = `{"type":"response.failed","response":{"id":"resp_fixture"}}`
			case "incomplete":
				result.UpstreamTerminalEvent = "response.incomplete"
			case "no_terminal":
				result.UpstreamTerminalEvent = ""
			case "model_changed":
				session.mapped(1, "another-model")
			}
			if scenario != "early_close" {
				session.end(1, result, turnErr, scenario == "blocked")
				if scenario != "no_write" {
					session.delivery([]byte(terminal), writeErr)
				}
			}
			session.close()
			session.close()
			require.Equal(test, 1, receipt.finishes)
			require.False(test, receipt.delivered)
			require.Nil(test, receipt.result)
		})
	}
}

func TestOpenAIRitelSessionWSMissingTurnEvidence(test *testing.T) {
	for _, deliveryFirst := range []bool{true, false} {
		receipt := &ritelWSReceiptRecorder{}
		session := openAIRitelSessionWS{begin: func([]byte, string) openAIRitelWSReceipt { return receipt }}
		session.start(2, []byte(`{"type":"response.create"}`), "model")
		if deliveryFirst {
			session.delivery([]byte(ritelWSSuccess), nil)
		}
		session.end(1, ritelWSFixtureResult(), nil, false)
		if !deliveryFirst {
			session.delivery([]byte(ritelWSSuccess), nil)
		}
		require.Equal(test, 1, receipt.finishes)
		require.False(test, receipt.delivered)
		require.Nil(test, session.selectionContext(context.Background()).Value(ritelWSReceiptKey{}))
	}
}

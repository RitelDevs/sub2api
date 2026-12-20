package service

import (
	"context"
	"errors"
	"time"

	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/Wei-Shaw/sub2api/internal/requestcapture"
	coderws "github.com/coder/websocket"
)

type openAIWSIngressDrainKey struct{}

const openAIWSIngressDrainReason = "server restarting; please reconnect"

// WithOpenAIWSIngressDrain passes shutdown admission to the WS handler without
// canceling a turn that has already been dispatched to its provider.
func WithOpenAIWSIngressDrain(ctx context.Context, drain <-chan struct{}) context.Context {
	return context.WithValue(ctx, openAIWSIngressDrainKey{}, drain)
}

func openAIWSIngressDrain(ctx context.Context) <-chan struct{} {
	if ctx == nil {
		return nil
	}
	drain, _ := ctx.Value(openAIWSIngressDrainKey{}).(<-chan struct{})
	return drain
}

func openAIWSIngressDrainError(ctx context.Context) error {
	select {
	case <-openAIWSIngressDrain(ctx):
		return NewOpenAIWSClientCloseError(coderws.StatusServiceRestart, openAIWSIngressDrainReason, nil)
	default:
		return nil
	}
}

type openAIWSClientReadResult struct {
	receivedAt  time.Time
	messageType coderws.MessageType
	payload     []byte
	err         error
}

// ReadOpenAIWSClientMessage keeps one reader alive while control events send
// their close frame, then closes the transport and joins that reader.
func ReadOpenAIWSClientMessage(
	controlCtx context.Context,
	conn *coderws.Conn,
	timeout time.Duration,
	timeoutStatus coderws.StatusCode,
	timeoutReason string,
) (coderws.MessageType, []byte, error) {
	return readOpenAIWSClientMessageWithTimeoutStart(
		controlCtx,
		conn,
		timeout,
		timeoutStatus,
		timeoutReason,
		nil,
		nil,
	)
}

type openAIWSFrameArrivalKey struct{}

type openAIWSFrameArrival struct {
	receivedAt  time.Time
	idleTimer   *time.Timer
	idleTimeout time.Duration
}

// ReadOpenAIWSClientMessageWithArrival samples receipt before capture/preflight
// work. Existing callers keep the original read API and legacy timer baseline.
func ReadOpenAIWSClientMessageWithArrival(controlCtx context.Context, conn *coderws.Conn, timeout time.Duration, status coderws.StatusCode, reason string, idleTimeout ...time.Duration) (coderws.MessageType, []byte, time.Time, error) {
	if controlCtx == nil {
		controlCtx = context.Background()
	}
	var arrival openAIWSFrameArrival
	if len(idleTimeout) == 1 && idleTimeout[0] > 0 && idleTimeout[0] < timeout {
		arrival.idleTimeout = idleTimeout[0]
		arrival.idleTimer = time.NewTimer(arrival.idleTimeout)
		defer arrival.idleTimer.Stop()
	}
	kind, payload, err := ReadOpenAIWSClientMessage(context.WithValue(controlCtx, openAIWSFrameArrivalKey{}, &arrival), conn, timeout, status, reason)
	return kind, payload, arrival.receivedAt, err
}

// readOpenAIWSClientMessageWithTimeoutStart supports readers whose timeout
// starts after a state transition, such as a completed passthrough turn. When
// timeoutActive is nil, a positive timeout starts immediately.
func readOpenAIWSClientMessageWithTimeoutStart(
	controlCtx context.Context,
	conn *coderws.Conn,
	timeout time.Duration,
	timeoutStatus coderws.StatusCode,
	timeoutReason string,
	timeoutStart <-chan struct{},
	timeoutActive func() bool,
) (coderws.MessageType, []byte, error) {
	if conn == nil {
		return 0, nil, errors.New("openai websocket client connection is nil")
	}
	if controlCtx == nil {
		controlCtx = context.Background()
	}

	arrival, _ := controlCtx.Value(openAIWSFrameArrivalKey{}).(*openAIWSFrameArrival)
	var idleCh <-chan time.Time
	if arrival != nil && arrival.idleTimer != nil {
		idleCh = arrival.idleTimer.C
	}
	readDone := make(chan openAIWSClientReadResult, 1)
	go func() {
		messageType, payload, err := readOpenAIWSMediaFrame(controlCtx, conn)
		readDone <- openAIWSClientReadResult{messageType: messageType, payload: payload, err: err, receivedAt: requesttiming.Now(controlCtx)}
	}()

	var timer *time.Timer
	var timeoutCh <-chan time.Time
	startTimeout := func() {
		if timeout <= 0 || (timeoutActive != nil && !timeoutActive()) {
			return
		}
		if timer == nil {
			timer = time.NewTimer(timeout)
		} else {
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			timer.Reset(timeout)
		}
		timeoutCh = timer.C
	}
	if timeoutActive == nil || timeoutActive() {
		startTimeout()
	}
	defer func() {
		if timer != nil {
			timer.Stop()
		}
	}()

	closeAndJoin := func(status coderws.StatusCode, reason string, cause error) (coderws.MessageType, []byte, error) {
		_ = conn.Close(status, reason)
		_ = conn.CloseNow()
		<-readDone
		return 0, nil, NewOpenAIWSClientCloseError(status, reason, cause)
	}

	for {
		var drain <-chan struct{}
		if timeoutActive == nil || timeoutActive() {
			drain = openAIWSIngressDrain(controlCtx)
		}
		select {
		case <-drain:
			return closeAndJoin(coderws.StatusServiceRestart, openAIWSIngressDrainReason, nil)
		case result := <-readDone:
			if errors.Is(result.err, pkghttputil.ErrRequestBodyMemoryBudget) {
				_ = conn.Close(coderws.StatusTryAgainLater, "request memory capacity exhausted")
				_ = conn.CloseNow()
				return 0, nil, openAIWSMemoryError(result.err)
			}
			if result.err == nil {
				if arrival != nil {
					arrival.receivedAt = result.receivedAt
				}
				capture := requestcapture.FromContext(controlCtx)
				capture.SetProtocol("websocket")
				capture.ClientFrame(result.payload)
			}
			return result.messageType, result.payload, result.err
		case <-timeoutStart:
			startTimeout()
		case <-timeoutCh:
			return closeAndJoin(timeoutStatus, timeoutReason, context.DeadlineExceeded)
		case <-idleCh:
			return closeAndJoin(timeoutStatus, "first response.create message idle timeout", context.DeadlineExceeded)
		case <-controlCtx.Done():
			cause := context.Cause(controlCtx)
			if errors.Is(cause, ErrOpenAIWSIngressLeaseLost) || errors.Is(cause, ErrAPIKeySlotLeaseLost) {
				return closeAndJoin(
					coderws.StatusTryAgainLater,
					"websocket ingress capacity lease lost; please reconnect",
					cause,
				)
			}
			return closeAndJoin(coderws.StatusGoingAway, "websocket request canceled", cause)
		}
	}
}

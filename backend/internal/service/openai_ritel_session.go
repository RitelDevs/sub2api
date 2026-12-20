package service

import (
	"context"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

const (
	ritelAPIIdle      = 15 * time.Minute
	ritelSessionLimit = 32768
)

type ritelBranch struct {
	groupID, userID, keyID     int64
	execution, session, stream string
}

type ritelActivity struct {
	inflight           int
	started, committed uint64
	idleSince          time.Time
	apiID, previousID  int64
	model              string
	exportable         bool
	inherited          bool
}

type openAIRitelSessions struct {
	mu       sync.Mutex
	branches map[ritelBranch]*ritelActivity
	incoming map[[32]byte]ritelSessionHint
	imported bool
	sweepAt  time.Time
	clock    func() time.Time
}

func (sessions *openAIRitelSessions) now() time.Time {
	if sessions.clock != nil {
		return sessions.clock()
	}
	return time.Now()
}

type ritelSessionContextKey struct{}

type OpenAIRitelSessionTurn struct {
	sessions                         *openAIRitelSessions
	activity                         *ritelActivity
	ordinal                          uint64
	groupID, previousID, preferredID int64
	model, transport                 string
	expired, restricted, diagnostics bool
	bound, inherited, streamOnly     bool
	mu                               sync.Mutex
	selectedID, sourceID             int64
	selectedAPI, learn, finished     bool
	selections                       int
	reason                           string
}

func ritelBranchIdentity(client *gin.Context, body []byte, keyID, groupID int64) (ritelBranch, bool) {
	if client == nil || client.Request == nil || keyID <= 0 || groupID <= 0 {
		return ritelBranch{}, false
	}
	lookup := openAIWSClientMetadataLookup{body: body}
	header := client.Request.Header
	metadata := lookup.turnMetadata(client)
	if len(header.Values(openAIWSThreadIDHeader)) > 1 || len(header.Values(openAIWSTurnMetadataHeader)) > 1 ||
		len(header.Values("session-id")) > 1 || len(header.Values("session_id")) > 1 ||
		(header.Get("session-id") != "" && header.Get("session_id") != "" && header.Get("session-id") != header.Get("session_id")) ||
		metadata.RequestKind == openAIWSRequestKindPrewarm || metadata.RequestKind == openAIWSRequestKindCompaction || lookup.lane(client) != "" {
		return ritelBranch{}, false
	}
	scope, thread := resolveOpenAIWSExecutionScope(client, body, keyID)
	if sanitizeSessionID(thread) == "" || scope == "" {
		return ritelBranch{}, false
	}
	root := parseRawJSONView(body)
	threadHeader, threadBody := openAIIdentityHeader(client, openAIThreadIdentityHeaders), openAIClientMetadataIdentityAcrossEnvelope(root, "thread_id")
	sessionHeader, sessionBody := openAIIdentityHeader(client, openAISessionIdentityHeaders), openAIClientMetadataIdentityAcrossEnvelope(root, "session_id")
	for _, identity := range []openAIIdentityValue{threadHeader, threadBody, sessionHeader, sessionBody} {
		if identity.status == OpenAIClientSessionIdentityInvalid || identity.status == OpenAIClientSessionIdentityConflict {
			return ritelBranch{}, false
		}
	}
	if openAIIdentityValuesConflict(thread, threadHeader.value) || openAIIdentityValuesConflict(thread, threadBody.value) || openAIIdentityValuesConflict(sessionHeader.value, sessionBody.value) {
		return ritelBranch{}, false
	}
	for _, value := range []string{metadata.ThreadID, lookup.get("client_metadata.thread_id"), codexTurnMetadataThreadID(lookup.get("client_metadata." + openAIWSTurnMetadataHeader))} {
		if other := strings.TrimSpace(value); other != "" && other != thread {
			return ritelBranch{}, false
		}
	}
	branch := ritelBranch{groupID: groupID, keyID: keyID, execution: scope}
	if userID := openAIReadableRecoveryUser(client, keyID); userID > 0 {
		key := getAPIKeyFromContext(client)
		if key == nil || key.ID != keyID || key.UserID != userID || key.GroupID == nil || *key.GroupID != groupID {
			return ritelBranch{}, false
		}
		branch.userID = userID
	}
	if sessionHeader.value != "" {
		branch.session = DeriveSessionHashFromSeed(sessionHeader.value)
	} else if sessionBody.value != "" {
		branch.session = DeriveSessionHashFromSeed(sessionBody.value)
	}
	if stream := gjson.GetBytes(body, "stream_id"); stream.Exists() {
		if stream.Type != gjson.String || stream.String() == "" || sanitizeSessionID(stream.String()) != stream.String() || !openAIEncryptedJSONUnambiguous(body) {
			return ritelBranch{}, false
		}
		branch.stream = DeriveSessionHashFromSeed(stream.String())
	}
	return branch, true
}

func ritelPlainStream(body []byte) bool {
	view, err := sjson.DeleteBytes(body, "stream_id")
	return err == nil && openAIWSPortabilityFromRoot(view, gjson.ParseBytes(view)) == openAIWSQuotaPortable
}

func (gateway *OpenAIGatewayService) BeginOpenAIRitelSession(ctx context.Context, client *gin.Context, body []byte, keyID, groupID int64, model, transport string) (context.Context, *OpenAIRitelSessionTurn) {
	if gateway == nil || client == nil || client.Request == nil || model == "" || (transport != "http" && transport != "ws") || isControlledExperiment(ctx) ||
		ctx.Value(qualityProbeContextKey{}) != nil || openAICompositePoolActive(ctx) || gjson.GetBytes(body, "generate").Type == gjson.False || HasCompactionTriggerInInput(body) {
		return ctx, nil
	}
	branch, ok := ritelBranchIdentity(client, body, keyID, groupID)
	diagnostics := gateway.cfg != nil && gateway.cfg.Gateway.OpenAIScheduler.ContinuationDiagnostics
	if !ok && !diagnostics {
		return ctx, nil
	}
	turn := &OpenAIRitelSessionTurn{sessions: &gateway.ritelSessions, groupID: groupID, model: model, transport: transport, diagnostics: diagnostics}
	portable, known := ctx.Value(openAIWSPortabilityClientSourceKey{}).(openAIWSPortability)
	if !known || transport == "ws" {
		portable = openAIWSPayloadPortability(body)
	}
	turn.streamOnly = ok && branch.stream != "" && portable != openAIWSQuotaPortable && ritelPlainStream(body)
	turn.restricted = (portable != openAIWSQuotaPortable && !turn.streamOnly) || extractOpenAICodexTurnState(client.Request.Header) != "" || openAIAgentRecoveryBound(ctx)
	if ok {
		if store := gateway.getOpenAIWSStateStore(); store != nil {
			_, hasTurn := store.GetSessionTurnState(groupID, branch.execution)
			_, hasConnection := store.GetSessionConn(groupID, branch.execution)
			turn.bound = hasTurn || hasConnection
		}
		turn.sessions.begin(turn, branch)
	}
	return turn.Context(ctx), turn
}

func (sessions *openAIRitelSessions) begin(turn *OpenAIRitelSessionTurn, branch ritelBranch) {
	sessions.mu.Lock()
	defer sessions.mu.Unlock()
	now := sessions.now()
	if sessions.branches == nil {
		sessions.branches = make(map[ritelBranch]*ritelActivity)
	}
	if !now.Before(sessions.sweepAt) {
		keep := time.Hour
		if len(sessions.branches)+len(sessions.incoming) >= ritelSessionLimit {
			keep = ritelAPIIdle
		}
		for key, active := range sessions.branches {
			if active.inflight == 0 && now.Sub(active.idleSince) >= keep {
				delete(sessions.branches, key)
			}
		}
		for scope, hint := range sessions.incoming {
			if !now.Before(hint.deadline) {
				delete(sessions.incoming, scope)
			}
		}
		sessions.sweepAt = now.Add(time.Minute)
	}
	active := sessions.branches[branch]
	if active == nil {
		active = sessions.takeRitelHint(branch, turn, now)
		if len(sessions.branches)+len(sessions.incoming) >= ritelSessionLimit {
			turn.expired = true
			return
		}
		if active == nil {
			active = &ritelActivity{}
		}
		sessions.branches[branch] = active
	}
	turn.inherited = active.inherited
	if active.inflight == 0 && !active.idleSince.IsZero() && now.Sub(active.idleSince) >= ritelAPIIdle && active.apiID > 0 {
		turn.expired, turn.preferredID = true, active.apiID
		active.apiID = 0
	} else if active.model == turn.model && !(active.inherited && (turn.restricted || turn.bound)) {
		turn.preferredID = active.apiID
	}
	turn.expired = turn.expired || turn.preferredID == 0
	active.inflight++
	active.started++
	turn.activity, turn.ordinal = active, active.started
	if turn.diagnostics && active.inflight == 1 {
		turn.previousID = active.previousID
	}
}

func withOpenAIRitelSessionTurn(ctx context.Context, turn *OpenAIRitelSessionTurn) context.Context {
	return context.WithValue(ctx, ritelSessionContextKey{}, turn)
}

func (turn *OpenAIRitelSessionTurn) Context(ctx context.Context) context.Context {
	if turn == nil {
		return ctx
	}
	return withOpenAIRitelSessionTurn(ctx, turn)
}

func openAIRitelSessionPreference(ctx context.Context, req OpenAIAccountScheduleRequest) (int64, bool) {
	turn, _ := ctx.Value(ritelSessionContextKey{}).(*OpenAIRitelSessionTurn)
	if turn == nil || req.GroupID == nil || *req.GroupID != turn.groupID || req.RequestedModel != turn.model || len(req.ExcludedIDs) != 0 {
		return 0, false
	}
	turn.mu.Lock()
	defer turn.mu.Unlock()
	if turn.finished || turn.bound || turn.selections != 0 || (turn.restricted && (turn.expired || turn.preferredID != req.StickyAccountID)) {
		return 0, false
	}
	return turn.preferredID, turn.expired
}

func recordOpenAIRitelTrustedSource(ctx context.Context, accountID int64) {
	if turn, _ := ctx.Value(ritelSessionContextKey{}).(*OpenAIRitelSessionTurn); turn != nil && turn.diagnostics {
		turn.mu.Lock()
		turn.sourceID = accountID
		turn.mu.Unlock()
	}
}

func recordOpenAIRitelSessionSelection(ctx context.Context, reason string) {
	turn, _ := ctx.Value(ritelSessionContextKey{}).(*OpenAIRitelSessionTurn)
	if turn == nil || !turn.diagnostics {
		return
	}
	switch reason {
	case "preferred_api_selected", "preferred_api_expired", "preferred_api_ineligible", "preferred_api_busy", "preferred_api_recheck_failed", "preferred_api_guarded", "preferred_api_unproven":
		turn.mu.Lock()
		turn.reason = reason
		turn.mu.Unlock()
	}
}

func (turn *OpenAIRitelSessionTurn) Selected(account *Account, decision OpenAIAccountScheduleDecision) {
	if turn == nil || account == nil {
		return
	}
	turn.mu.Lock()
	defer turn.mu.Unlock()
	turn.selections++
	turn.selectedID, turn.selectedAPI = account.ID, account.IsOpenAIApiKey()
	turn.learn = account.ID > 0 && (decision.SelectedAccountID == 0 || decision.SelectedAccountID == account.ID) &&
		(account.IsOpenAIOAuth() || turn.selectedAPI) && !account.HasManagedOpenAIConnections() && !account.IsShadow() && !account.IsSyntheticUITest() && !account.IsExcelBPSEnabledForModel(turn.model)
	if turn.selections > 1 {
		turn.reason = "request_reselection"
	}
}

func ritelTerminalIDKnown(payload []byte, path, expected string) bool {
	identity := gjson.GetBytes(payload, path)
	return identity.Type == gjson.String && openAIResponseIDPattern.MatchString(identity.String()) && (expected == "" || expected == identity.String())
}

func (turn *OpenAIRitelSessionTurn) Finish(result *OpenAIForwardResult, delivered bool) {
	if turn == nil {
		return
	}
	turn.mu.Lock()
	defer turn.mu.Unlock()
	if turn.finished {
		return
	}
	turn.finished = true
	completed := delivered && turn.learn && result != nil && result.SucceededForScheduling() && !result.ClientDisconnect && !result.WSClientCanceled &&
		!result.SLAExcluded && result.AuthConnectionID == "" && !result.UpstreamResponseModelConflict && (result.UpstreamModel == "" || result.UpstreamModel == turn.model) &&
		(result.UpstreamResponseModel == "" || upstreamModelsMatchForAudit(turn.model, result.UpstreamResponseModel)) &&
		((turn.transport == "http" && result.sessionDelivered) || (turn.transport == "ws" && (result.UpstreamTerminalEvent == "response.completed" || result.UpstreamTerminalEvent == "response.done")))
	if active := turn.activity; active != nil {
		sessions := turn.sessions
		sessions.mu.Lock()
		active.inflight--
		if active.inflight == 0 {
			active.idleSince = sessions.now()
		}
		if completed && turn.ordinal > active.committed {
			active.committed, active.model, active.apiID = turn.ordinal, turn.model, 0
			active.inherited = false
			active.exportable = turn.selectedAPI && !turn.bound && !turn.restricted
			if turn.selectedAPI {
				active.apiID = turn.selectedID
			}
			if turn.diagnostics {
				active.previousID = turn.selectedID
			}
		}
		if active.inherited && turn.learn && turn.selectedAPI && !turn.restricted && !turn.bound && turn.model == active.model && turn.selectedID == active.apiID {
			active.exportable = true
		}
		if active.inherited && active.inflight == 0 && !active.exportable {
			active.apiID, active.inherited = 0, false
		}
		sessions.mu.Unlock()
	}
	if turn.diagnostics {
		diagnostic := turn.diagnostic(completed)
		slog.Info("openai.continuation", "transport", turn.transport, "account_change", diagnostic.change, "trusted_source", diagnostic.source,
			"reason", diagnostic.reason, "continuation", diagnostic.safety, "delivered", completed)
	}
}

type ritelContinuationDiagnostic struct {
	change, source, reason, safety string
}

func (turn *OpenAIRitelSessionTurn) diagnostic(completed bool) ritelContinuationDiagnostic {
	result := ritelContinuationDiagnostic{"unknown", "unknown", "unknown", "unknown"}
	if turn.selectedID <= 0 {
		return result
	}
	if turn.previousID > 0 {
		result.change = "same"
		if turn.previousID != turn.selectedID {
			result.change = "changed"
			if turn.reason != "" {
				result.reason = turn.reason
			}
		}
	}
	if turn.sourceID > 0 {
		result.source = "same"
		if turn.sourceID != turn.selectedID {
			result.source, result.safety = "different", "unsafe"
			return result
		}
	}
	if completed && turn.activity != nil && !turn.restricted && !turn.bound && !turn.streamOnly {
		result.safety = "portable"
	}
	return result
}

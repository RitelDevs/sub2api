package service

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
	"go.uber.org/zap"
)

// Codex constructs a new agent_message from a delivered collaboration
// function_call. The child has neither the original item ID nor the call ID.
// Use a separate, bounded index. It cannot serve as a tool result receipt.
type codexHandoff struct {
	CallKey, Fingerprint, Delivery, Route, Item string
}

type codexHandoffRead struct {
	key, raw, item string
	proof          codexHandoff
}

type codexHandoffDelivery struct {
	calls             map[string]string // call key -> message key
	records           map[string]codexHandoff
	final             map[string]bool
	invalid, terminal bool
}

func validCodexAgentPath(name string) bool {
	if name == "/root" {
		return true
	}
	rest, ok := strings.CutPrefix(name, "/root/")
	if !ok || len(name) > 1024 {
		return false
	}
	for _, segment := range strings.Split(rest, "/") {
		if segment == "" || segment == "root" || strings.Trim(segment, "abcdefghijklmnopqrstuvwxyz0123456789_") != "" {
			return false
		}
	}
	return true
}

func codexHandoffIdentity(c *gin.Context, body []byte) (string, string) {
	if c == nil || c.Request == nil {
		return "", ""
	}
	for _, key := range openAISessionIdentityHeaders {
		if len(c.Request.Header.Values(key)) > 1 {
			return "", ""
		}
	}
	if len(c.Request.Header.Values(codexTurnMetadataHeader)) > 1 {
		return "", ""
	}
	root := parseRawJSONView(body)
	header := openAIIdentityHeader(c, openAISessionIdentityHeaders)
	session := openAIClientMetadataIdentityAcrossEnvelope(root, "session_id")
	for _, id := range []openAIIdentityValue{header, session} {
		if id.status == OpenAIClientSessionIdentityConflict || id.status == OpenAIClientSessionIdentityInvalid {
			return "", ""
		}
	}
	explicit := firstNonEmptyString(header.value, session.value)
	if explicit == "" || openAIIdentityValuesConflict(header.value, session.value) {
		return "", ""
	}
	var name string
	for _, raw := range []string{c.GetHeader(codexTurnMetadataHeader), root.Get("client_metadata." + codexTurnMetadataHeader).String(), root.Get("response.client_metadata." + codexTurnMetadataHeader).String()} {
		if raw == "" {
			continue
		}
		if !gjson.Parse(raw).IsObject() || !openAIEncryptedJSONUnambiguous([]byte(raw)) {
			return "", ""
		}
		candidate := gjson.Get(raw, "agent_name")
		if !candidate.Exists() {
			continue
		}
		if candidate.Type != gjson.String || !validCodexAgentPath(candidate.Str) || openAIIdentityValuesConflict(name, candidate.Str) {
			return "", ""
		}
		name = candidate.Str
	}
	if name == "" {
		return "", ""
	}
	return name, openAIToolHash(explicit)
}

func (r *openAIAgentRecoveryRequest) handoffKey(kind, sender, recipient, opaque string) string {
	// Keep the handoff budget separate from ordinary tool history.
	principal := openAIToolHash([]any{"codex-handoff-v1", r.userID, r.keyID})
	return principal + ":" + openAIToolHash([]any{r.groupID, r.session, r.handoffSession, r.model, kind, sender, recipient, opaque})
}

// Some native Codex OAuth responses omit encrypted_function_args, even
// when message.encrypted=true was sent. Only this tested client interprets
// such a call here. Require the declaration both at ingress and on the
// actual native wire, including Responses Lite's additional_tools carrier.
func codexHandoffDeclarations(body []byte) map[string]bool {
	if !bytes.Contains(body, []byte("collaboration")) {
		return nil
	}
	root := parseRawJSONView(body)
	lists := []gjson.Result{root.Get("tools")}
	root.Get("input").ForEach(func(_, item gjson.Result) bool {
		if item.Get("type").Str == "additional_tools" {
			lists = append(lists, item.Get("tools"))
		}
		return true
	})
	var encrypted map[string]bool
	for _, list := range lists {
		for _, ns := range list.Array() {
			if ns.Get("name").Str != "collaboration" {
				continue
			}
			if encrypted != nil || ns.Get("type").Str != "namespace" || !ns.Get("tools").IsArray() || !openAIEncryptedJSONUnambiguous([]byte(ns.Raw)) {
				return nil
			}
			encrypted = make(map[string]bool)
			for _, tool := range ns.Get("tools").Array() {
				name := tool.Get("name").Str
				target := "target"
				switch name {
				case "spawn_agent":
					target = "task_name"
				case "send_message", "followup_task":
				default:
					continue
				}
				if _, duplicate := encrypted[name]; duplicate {
					return nil
				}
				params := tool.Get("parameters")
				encrypted[name] = tool.Get("type").Str == "function" && params.Get("type").Str == "object" &&
					params.Get("properties."+target+".type").Str == "string" && params.Get("properties.message.type").Str == "string" &&
					params.Get("properties.message.encrypted").Type == gjson.True && params.Get(`required.#(=="message")`).Exists()
			}
		}
	}
	return encrypted
}

func (r *openAIAgentRecoveryRequest) captureCodexDeclarations(c *gin.Context, body []byte) {
	if r.agentName == "" {
		return
	}
	ua := c.Request.UserAgent()
	if openai.IsCodexOfficialClientRequestStrict(ua) && openai.CodexUserAgentVersion(ua) == "0.180.0-alpha.5.1" {
		r.declaredHandoffs = codexHandoffDeclarations(body)
	}
}

func (d *openAIAgentRecoveryDelivery) confirmCodexDeclarations(account *Account, req *http.Request, body []byte) {
	if len(d.request.declaredHandoffs) == 0 || !account.IsOpenAIOAuth() || account.IsOpenAIResponsesFlattenNamespacesEnabled() {
		return
	}
	target := req.URL
	endpoint := codexResponsesEndpoint()
	if (target.Scheme != "https" && target.Scheme != "wss") || target.Host != endpoint.Host || strings.TrimSuffix(target.Path, "/") != endpoint.Path {
		return
	}
	confirmed := codexHandoffDeclarations(body)
	for name := range confirmed {
		confirmed[name] = confirmed[name] && d.request.declaredHandoffs[name]
	}
	d.declaredHandoffs = confirmed
}

func (d *openAIAgentRecoveryDelivery) outputHandoffKey(item gjson.Result) string {
	r := d.request
	if r.agentName == "" || item.Get("type").Str != "function_call" || item.Get("namespace").Str != "collaboration" {
		return ""
	}
	encrypted := item.Get("encrypted_function_args")
	if !encrypted.Exists() {
		if !d.declaredHandoffs[item.Get("name").Str] {
			return ""
		}
	} else if !encrypted.IsArray() || len(encrypted.Array()) != 1 || encrypted.Get("0").Str != "message" {
		return ""
	}
	raw := item.Get("arguments").Str
	if !openAIEncryptedJSONUnambiguous([]byte(raw)) {
		return ""
	}
	args := gjson.Parse(raw)
	opaque := args.Get("message").Str
	if !args.IsObject() || strings.TrimSpace(opaque) == "" {
		return ""
	}
	kind := "NEW_TASK"
	target := args.Get("target").Str
	switch item.Get("name").Str {
	case "spawn_agent":
		target = args.Get("task_name").Str
		if strings.Contains(target, "/") {
			return ""
		}
	case "send_message":
		kind = "MESSAGE"
	case "followup_task":
	default:
		return ""
	}
	if !strings.HasPrefix(target, "/") {
		target = r.agentName + "/" + target
	}
	if !validCodexAgentPath(target) || target == r.agentName {
		return ""
	}
	return r.handoffKey(kind, r.agentName, target, opaque)
}

func (r *openAIAgentRecoveryRequest) inputHandoffKey(item gjson.Result) string {
	sender, recipient := item.Get("author").Str, item.Get("recipient").Str
	if r.agentName == "" || recipient != r.agentName || !validCodexAgentPath(sender) || sender == recipient || item.Get("encrypted_content").Exists() {
		return ""
	}
	parts := item.Get("content").Array()
	if len(parts) != 2 || parts[0].Get("type").Str != "input_text" || parts[1].Get("type").Str != "encrypted_content" ||
		len(parts[0].Map()) != 2 || len(parts[1].Map()) != 2 {
		return ""
	}
	for key := range item.Map() {
		switch key {
		case "type", "id", "author", "recipient", "content", "internal_chat_message_metadata_passthrough":
		default:
			return ""
		}
	}
	opaque := parts[1].Get("encrypted_content").Str
	if opaque == "" {
		return ""
	}
	for _, kind := range []string{"NEW_TASK", "MESSAGE"} {
		header := "Message Type: " + kind + "\nTask name: " + recipient + "\nSender: " + sender + "\nPayload:\n"
		if parts[0].Get("text").Str == header {
			return r.handoffKey(kind, sender, recipient, opaque)
		}
	}
	return ""
}

// A child can arrive immediately after item.done. Fence it before the
// downstream write. Never commit from a delta, an input, or item.done alone.
func (d *openAIAgentRecoveryDelivery) observeHandoffs(body []byte, nested bool) {
	r := d.request
	if r.agentName == "" || r.disallowLearning || r.disableOwnerBinding || r.omitted400History {
		return
	}
	event := gjson.GetBytes(body, "type").Str
	done := nested && event == "response.output_item.done"
	if nested && !done && event != "response.completed" && event != "response.done" {
		return
	}
	var items []gjson.Result
	if done {
		items = []gjson.Result{gjson.GetBytes(body, "item")}
	} else {
		if !openAIAgentCompletedResponse(body, nested) {
			return
		}
		path := "output"
		if nested {
			path = "response.output"
		}
		output := gjson.GetBytes(body, path)
		if !output.IsArray() {
			return
		}
		items = output.Array()
	}
	if d.handoffs == nil {
		d.handoffs = &codexHandoffDelivery{calls: make(map[string]string), records: make(map[string]codexHandoff)}
	}
	h := d.handoffs
	if h.terminal {
		h.invalid = true
		return
	}
	if !done {
		h.terminal = true
		if len(items) > 0 {
			h.final = make(map[string]bool)
		}
	}
	ctx, cancel := context.WithTimeout(d.ctx, 3*time.Second)
	defer cancel()
	seen := make(map[string]bool)
	for _, item := range items {
		id := item.Get("call_id").Str
		if id == "" || item.Get("type").Str != "function_call" {
			continue
		}
		call := r.handoffKey("call", r.agentName, "", id)
		key := d.outputHandoffKey(item)
		if key == "" {
			if prior := h.calls[call]; prior != "" && prior != "rejected" {
				h.invalid = true
			}
			// An earlier explicit plaintext/invalid marker vetoes a later
			// missing marker for this call, even in another event.
			if len(h.calls) >= 64 && h.calls[call] == "" {
				h.invalid = true
				continue
			}
			h.calls[call] = "rejected"
			continue
		}
		fingerprint, valid := openAIToolFingerprint(item)
		if !valid || seen[call] || (h.calls[call] != "" && h.calls[call] != key) {
			h.invalid = true
			continue
		}
		seen[call] = true
		if h.final != nil {
			h.final[key] = true
		}
		if old, exists := h.records[key]; exists {
			if old.CallKey != call || old.Fingerprint != fingerprint {
				h.invalid = true
			}
			continue
		}
		if len(h.records) >= 64 {
			h.invalid = true
			continue
		}
		h.calls[call] = key
		h.records[key] = codexHandoff{CallKey: call, Fingerprint: fingerprint, Delivery: openAIToolHash(d.pending), Route: encodeOpenAIAgentRecoveryBinding(d.binding)}
		if d.service.reserveToolProof(ctx, key, d.pending, OpenAIReadableShadowTTL) != nil || d.service.reserveToolProof(ctx, call, d.pending, OpenAIReadableShadowTTL) != nil {
			h.invalid = true
		}
	}
}

func (d *openAIAgentRecoveryDelivery) finishHandoffs(ctx context.Context, completed bool) {
	h := d.handoffs
	if h == nil {
		return
	}
	for key, proof := range h.records {
		commit := completed && h.terminal && !h.invalid && (h.final == nil || h.final[key])
		// Publish the call guard first. A missing, failed or conflicting
		// guard makes the message record unusable even after a partial commit.
		d.service.toolProofFinish(ctx, proof.CallKey, d.pending, proof.Delivery, commit)
		guard, err := d.service.toolProofGet(ctx, proof.CallKey)
		commit = commit && err == nil && guard == proof.Delivery
		raw, _ := json.Marshal(proof)
		d.service.toolProofFinish(ctx, key, d.pending, string(raw), commit)
		stored, err := d.service.toolProofGet(ctx, key)
		logger.FromContext(ctx).Info("openai.agent_handoff_delivery", zap.Bool("committed", commit && err == nil && stored == string(raw)))
	}
}

func (s *OpenAIGatewayService) lookupCodexHandoff(ctx context.Context, key string, r *openAIAgentRecoveryRequest) (codexHandoffRead, error) {
	var read codexHandoffRead
	pending := false
	for {
		raw, err := s.toolProofGet(ctx, key)
		switch {
		case pending && ctx.Err() != nil:
			return read, openAIAgentRecoveryError("delivery_pending")
		case err != nil || len(raw) > OpenAIToolProvenanceMaxBytes:
			return read, openAIAgentRecoveryError("store_unavailable")
		case raw == "failed" || (pending && raw == ""):
			return read, openAIAgentRecoveryError("owner_unavailable")
		case raw == "conflict":
			return read, openAIRecoveryDiagnosticError("owner_conflict", "handoff_record_conflict", r)
		case raw == "":
			return read, nil
		case !strings.HasPrefix(raw, "pending:"):
			var proof codexHandoff
			if json.Unmarshal([]byte(raw), &proof) != nil || proof.Fingerprint == "" || proof.Delivery == "" || proof.CallKey == "" {
				return read, openAIAgentRecoveryError("store_unavailable")
			}
			guard, err := s.toolProofGet(ctx, proof.CallKey)
			if err != nil {
				return read, openAIAgentRecoveryError("store_unavailable")
			}
			if guard != proof.Delivery {
				return read, openAIRecoveryDiagnosticError("owner_conflict", "handoff_guard_mismatch", r)
			}
			return codexHandoffRead{key: key, raw: raw, proof: proof}, nil
		}
		pending = true
		select {
		case <-ctx.Done():
			return read, openAIAgentRecoveryError("delivery_pending")
		case <-time.After(10 * time.Millisecond):
		}
	}
}

// Keep native owner evidence separate. A handoff supplies the route for
// first consumption only. It cannot attest to an unrelated history item.
func (s *OpenAIGatewayService) resolveCodexHandoffs(ctx context.Context, r *openAIAgentRecoveryRequest, items []gjson.Result) {
	if r.lookupErr != nil || r.conflict || r.mixedOwners || len(r.items) == 0 || r.disableOwnerBinding || r.disallowLearning {
		return
	}
	current := openAICurrentAgentTurn(items).unreadable
	knownHistory := !current && r.httpResponsePointer && r.previousResponseID == "" && r.owner != nil && len(r.completedOwners) == len(r.keys)
	var reads []codexHandoffRead
	owner := r.owner
	missing, unknown := false, false
	index := -1
	for _, item := range items {
		if !openAIOpaqueAgentItem(item) {
			continue
		}
		index++
		if index >= len(r.keys) {
			r.conflict = true
			r.lookupErr = openAIRecoveryDiagnosticError("owner_conflict", "handoff_item_overflow", r)
			return
		}
		if (r.agentName != "" || (knownHistory && r.known[r.keys[index]])) && item.Get("internal_chat_message_metadata_passthrough").Exists() {
			clean, err := sjson.Delete(item.Raw, "internal_chat_message_metadata_passthrough")
			if err == nil {
				if r.oauthAgentItems == nil {
					r.oauthAgentItems = make(map[int][32]byte)
				}
				r.oauthAgentItems[index] = openAIAgentRecoveryInputDigest([]byte(`{"input":` + clean + `}`))
			}
		}
		if !current || r.known[r.keys[index]] {
			continue
		}
		if openAICodexAgentPayload(item) != openAIUnreadableAgentPayload {
			unknown = true
			continue
		}
		key := r.inputHandoffKey(item)
		if key == "" {
			missing = true
			continue
		}
		tools := r.diagnostics.tools
		// A native delta can legitimately answer a previous response's
		// call. The existing pointer/account checks still gate that turn.
		delta := r.previousResponseID != "" && tools.calls == 0 && tools.results > 0
		if len(reads) >= 64 || tools.invalid+tools.duplicate+tools.incomplete != 0 || (tools.unpaired > 0 && !delta) {
			r.lookupErr = openAIRecoveryDiagnosticError("owner_conflict", "handoff_tool_history_invalid", r)
			return
		}
		read, err := s.lookupCodexHandoff(ctx, key, r)
		if err != nil {
			r.lookupErr = err
			return
		}
		if read.key == "" {
			missing = true
			continue
		}
		b, found, err := decodeOpenAIAgentRecoveryBinding(read.proof.Route)
		read.item = openAIToolHash(r.items[index])
		if err != nil || !found || b.accountID <= 0 || b.failed || b.pending != "" || b.conflicted ||
			(owner != nil && !sameOpenAIAgentRecoveryRoute(*owner, b)) || (read.proof.Item != "" && read.proof.Item != read.item) {
			r.lookupErr = openAIRecoveryDiagnosticError("owner_conflict", "handoff_route_mismatch", r)
			return
		}
		for _, prior := range reads {
			if prior.key == key {
				r.lookupErr = openAIRecoveryDiagnosticError("owner_conflict", "handoff_duplicate", r)
				return
			}
		}
		owner = &b
		reads = append(reads, read)
	}
	if missing {
		logger.FromContext(ctx).Info("openai.agent_handoff_missing", zap.Bool("has_identity", r.agentName != ""))
		if owner != nil || r.agentName != "" {
			r.lookupErr = unreadableAgentPayloadError(r, false)
		}
		return
	}
	if len(reads) == 0 {
		return
	}
	if unknown || index+1 != len(r.items) {
		r.lookupErr = openAIRecoveryDiagnosticError("owner_conflict", "handoff_unresolved", r)
		return
	}
	r.owner = owner
	r.handoffReads = reads
}

// All keys share the same Redis hash slot. Validate the producer call and
// every item before binding any one of them. A second preflight for an
// identical envelope is harmless, but does not imply request deduplication.
type OpenAIHandoffClaim struct {
	Key, CallKey, Delivery, Before, After string
}

type openAIHandoffCache interface {
	BindOpenAIHandoffs(context.Context, []OpenAIHandoffClaim) (bool, error)
}

func (s *OpenAIGatewayService) bindCodexHandoffs(ctx context.Context, r *openAIAgentRecoveryRequest) error {
	if len(r.handoffReads) == 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	claims := make([]OpenAIHandoffClaim, 0, len(r.handoffReads))
	for _, read := range r.handoffReads {
		proof := read.proof
		if r.owner == nil || proof.Route != encodeOpenAIAgentRecoveryBinding(*r.owner) {
			return openAIRecoveryDiagnosticError("owner_conflict", "handoff_route_changed", r)
		}
		proof.Item = read.item
		next, _ := json.Marshal(proof)
		claims = append(claims, OpenAIHandoffClaim{Key: read.key, CallKey: proof.CallKey, Delivery: proof.Delivery, Before: read.raw, After: string(next)})
	}
	if cache, ok := s.cache.(openAIHandoffCache); ok {
		bound, err := cache.BindOpenAIHandoffs(ctx, claims)
		if err != nil {
			return openAIAgentRecoveryError("store_unavailable")
		}
		if !bound {
			return openAIRecoveryDiagnosticError("owner_conflict", "handoff_claim_conflict", r)
		}
	} else if s.cache != nil {
		return openAIAgentRecoveryError("store_unavailable")
	} else {
		state := &s.agentMessageRecovery
		state.mu.Lock()
		defer state.mu.Unlock()
		now := time.Now()
		for _, claim := range claims {
			call, record := state.toolProofs[claim.CallKey], state.toolProofs[claim.Key]
			if !now.Before(call.until) || !now.Before(record.until) || call.raw != claim.Delivery || (record.raw != claim.Before && record.raw != claim.After) {
				return openAIRecoveryDiagnosticError("owner_conflict", "handoff_claim_race", r)
			}
		}
		for _, claim := range claims {
			record := state.toolProofs[claim.Key]
			record.raw = claim.After
			state.toolProofs[claim.Key] = record
		}
	}
	logger.FromContext(ctx).Info("openai.agent_handoff_bound", zap.Int("items", len(claims)))
	return nil
}

func (r *openAIAgentRecoveryRequest) sameHandoffs(fresh *openAIAgentRecoveryRequest) bool {
	if len(r.handoffReads) != len(fresh.handoffReads) || fresh.owner == nil || !sameOpenAIAgentRecoveryRoute(*r.owner, *fresh.owner) {
		return false
	}
	for i, read := range r.handoffReads {
		current := fresh.handoffReads[i]
		if current.key != read.key || current.item != read.item || current.proof.Delivery != read.proof.Delivery || current.proof.Fingerprint != read.proof.Fingerprint {
			return false
		}
	}
	return true
}

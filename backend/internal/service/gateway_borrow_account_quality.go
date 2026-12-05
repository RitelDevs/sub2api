package service

import (
	"encoding/json"
	"reflect"
	"slices"
	"time"
)

const GatewayBorrowAccountQualityModeKey = "openai_gateway_borrow_quality_mode"
const GatewayBorrowAccountQualityMode = "astra_controls_sol_v2"
const GatewayBorrowAccountQualityPendingKey = "openai_gateway_borrow_quality_pending"
const gatewayBorrowAccountQualityReuseAge = 24 * time.Hour
const gatewayBorrowAstraCandyModel = "gpt-6.2-astra"
const gatewayBorrowSolLowModel = "gpt-6.2-sol"
const gatewayBorrowSolLowAlgorithm = "sol-low-substring-v1"
const gatewayBorrowSolLowPromptSHA256 = "99dae2e046ab629c7f6396794bd8c97bf8be80f377baa96f7358f22f8dab2396"

// GatewayBorrowAccountQualityClassification carries the account-wide verdict
// from the configured probe method.
type GatewayBorrowAccountQualityClassification struct {
	State         string
	CheckedAt     time.Time
	LatestProbeAt time.Time
	Correct       int
	Total         int
}

func GatewayBorrowAccountQualityLinkedModel(model string) bool {
	return gatewayBorrowCanonicalModel(normalizeExcelBPSIsolationModel(openAIQualityProtectionModel(model)))
}

func GatewayBorrowAccountQuality(a *Account, now time.Time, maxAge time.Duration) (GatewayBorrowAccountQualityClassification, bool) {
	if a == nil || !a.IsOpenAIOAuth() || a.IsShadow() || a.Extra[GatewayBorrowAccountQualityModeKey] != GatewayBorrowAccountQualityMode || a.Extra[GatewayBorrowAccountQualityPendingKey] == true {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	hash := a.SchedulerCredentialSHA256
	if a.GetOpenAIAccessToken() != "" {
		hash = GatewayBorrowCredentialSHA256(a.Credentials)
	}
	if !nativeRateLimitTokenHashPattern.MatchString(hash) {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	record, _ := a.Extra["quality_candy"].(map[string]any)
	return gatewayBorrowAccountQualityRecord(record, hash, a.ProxyID, now, maxAge)
}

func gatewayBorrowAccountQualityRecord(record map[string]any, credentialHash string, proxyID *int64, now time.Time, maxAge time.Duration) (GatewayBorrowAccountQualityClassification, bool) {
	classification, ok := gatewayBorrowAccountQualityBaselineRecord(record, credentialHash, proxyID, now)
	if !ok || maxAge <= 0 || now.Sub(classification.LatestProbeAt) > maxAge {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	return classification, true
}

// A historical confirmation can select 1+3 sampling when identity still matches.
// Fresh-source admission continues to use gatewayBorrowAccountQualityRecord.
func gatewayBorrowAccountQualityBaselineRecord(record map[string]any, credentialHash string, proxyID *int64, now time.Time) (GatewayBorrowAccountQualityClassification, bool) {
	// Normalize numbers and proxy pointers just as JSON persistence does.
	b, err := json.Marshal(record)
	if err != nil {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	var normalized map[string]any
	if json.Unmarshal(b, &normalized) != nil || !validGatewayBorrowAccountQualityRecord(normalized) || normalized["latest_probe_credential_sha256"] != credentialHash {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	var expectedProxy any
	if proxyID != nil {
		expectedProxy = float64(*proxyID)
	}
	_, proxyObserved := normalized["latest_probe_proxy_id"]
	if !proxyObserved || !reflect.DeepEqual(normalized["latest_probe_proxy_id"], expectedProxy) {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	checked, err := time.Parse(time.RFC3339Nano, stringField(normalized, "checked_at"))
	if err != nil || !gatewayBorrowRunPattern.MatchString(stringField(normalized, "run_id")) {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	latest, err := time.Parse(time.RFC3339Nano, stringField(normalized, "latest_probe_at"))
	if err != nil || latest.Before(checked) || checked.After(now.Add(30*time.Second)) || latest.After(now.Add(30*time.Second)) {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	correct, ok := normalized["correct"].(float64)
	if !ok {
		return GatewayBorrowAccountQualityClassification{}, false
	}
	return GatewayBorrowAccountQualityClassification{State: stringField(normalized, "state"), CheckedAt: checked, LatestProbeAt: latest, Correct: int(correct), Total: int(normalized["total"].(float64))}, true
}

func gatewayBorrowLowProbeModel(model string) bool {
	return model == gatewayBorrowSolLowModel || model == gatewayBorrowAstraCandyModel
}

func validGatewayBorrowLowProbeResult(r GatewayBorrowModelResult) bool {
	var algorithm, prompt, answer string
	switch r.Model {
	case gatewayBorrowSolLowModel:
		algorithm, prompt, answer = gatewayBorrowSolLowAlgorithm, gatewayBorrowSolLowPromptSHA256, "大狗"
	case gatewayBorrowAstraCandyModel:
		algorithm, prompt, answer = GatewayBorrowCandyAlgorithm, GatewayBorrowCandyPromptSHA256, "21"
	default:
		return false
	}
	minimum := 1
	if r.Total == 4 {
		minimum = 3
	}
	return r.Algorithm == algorithm && r.PromptSHA256 == prompt && r.ReasoningEffort == "low" &&
		r.ExpectedAnswer == answer && (r.Total == 1 || r.Total == 4) &&
		r.Correct >= 0 && r.Correct <= r.Total &&
		((r.Correct >= minimum && r.State == "healthy") || (r.Correct < minimum && r.State == "degraded"))
}

func validGatewayBorrowAccountQualityRecord(record map[string]any) bool {
	if model := stringField(record, "model"); gatewayBorrowLowProbeModel(model) {
		correct, ok := record["correct"].(float64)
		total, totalOK := record["total"].(float64)
		if !ok || !totalOK || correct < 0 || correct > total || correct != float64(int(correct)) ||
			(total != 1 && total != 4) || record["version"] != float64(1) {
			return false
		}
		return validGatewayBorrowLowProbeResult(GatewayBorrowModelResult{
			Model: model, Algorithm: stringField(record, "algorithm"),
			PromptSHA256: stringField(record, "prompt_sha256"), ReasoningEffort: stringField(record, "reasoning_effort"),
			ExpectedAnswer: stringField(record, "expected_answer"), State: stringField(record, "state"),
			Total: int(total), Correct: int(correct),
		})
	}
	return validGatewayBorrowStoredClassification(record, "gpt-6-astra") && record["reasoning_effort"] == "medium"
}

func gatewayBorrowSamplingPolicyMatches(extra map[string]any, state string) bool {
	if extra[GatewayBorrowAccountQualityModeKey] != GatewayBorrowAccountQualityMode || extra[GatewayBorrowAccountQualityPendingKey] == true {
		return false
	}
	models := []string{}
	if raw := extra[GatewayBorrowModelsKey]; raw != nil {
		encoded, err := json.Marshal(raw)
		if err != nil || json.Unmarshal(encoded, &models) != nil {
			return false
		}
	}
	canonical := map[string]bool{}
	for _, model := range models {
		switch model {
		case "gpt-6-astra":
			canonical["gpt-6-astra"] = true
		case "gpt-6-sol", "gpt-6.1-sol":
			canonical["gpt-6.1-sol"] = true
		default:
			return false
		}
	}
	return (state == "healthy" && len(canonical) == 0) ||
		(state == "degraded" && len(canonical) == 2 && canonical["gpt-6-astra"] && canonical["gpt-6.1-sol"])
}

func stringField(m map[string]any, key string) string {
	v, _ := m[key].(string)
	return v
}

// Legacy records place identity-bound refresh metadata in quality_candy_models.
// Select the newest complete Astra classification, without averaging earlier
// failures or falling back to Sol's old independent classification.
func gatewayBorrowReusableAstraRecord(extra map[string]any, hash string, proxy *int64, now time.Time) (map[string]any, bool) {
	candidates := []map[string]any{}
	if r, ok := extra["quality_candy"].(map[string]any); ok {
		candidates = append(candidates, r)
	}
	if extra[GatewayBorrowAccountQualityModeKey] != GatewayBorrowAccountQualityMode {
		models, _ := extra[GatewayBorrowQualityKey].(map[string]any)
		if r, ok := models["gpt-6-astra"].(map[string]any); ok {
			candidates = append(candidates, r)
		}
	}
	var newest map[string]any
	var newestAt time.Time
	var newestProbeAt time.Time
	for _, r := range candidates {
		if r["model"] != "gpt-6-astra" {
			continue
		}
		classification, ok := gatewayBorrowAccountQualityRecord(r, hash, proxy, now, gatewayBorrowAccountQualityReuseAge)
		if ok && (newest == nil || classification.CheckedAt.After(newestAt) || (classification.CheckedAt.Equal(newestAt) && classification.LatestProbeAt.After(newestProbeAt))) {
			newest, newestAt, newestProbeAt = r, classification.CheckedAt, classification.LatestProbeAt
		}
	}
	return newest, newest != nil
}

func buildGatewayBorrowAccountQualityUpdates(extra map[string]any, o GatewayBorrowPolicyObservation) (map[string]any, string, error) {
	if extra[GatewayBorrowAccountQualityPendingKey] == true && extra[GatewayBorrowInitialReadyKey] != true {
		return nil, "initial_defaults_not_ready", nil
	}
	b, err := json.Marshal(extra)
	if err != nil {
		return nil, "", err
	}
	var current map[string]any
	if err = json.Unmarshal(b, &current); err != nil {
		return nil, "", err
	}
	now := time.Now().UTC()
	previous, hasPrevious := gatewayBorrowReusableAstraRecord(current, o.CredentialSHA256, o.ExpectedProxyID, now)
	r, provided := o.ModelResults["gpt-6-astra"]
	lowProbeProvided := false
	for model, result := range o.ModelResults {
		if gatewayBorrowLowProbeModel(model) {
			r, provided, lowProbeProvided = result, true, true
		}
	}
	if len(o.ModelResults) > 1 || (len(o.ModelResults) == 1 && !provided) ||
		(lowProbeProvided && !validGatewayBorrowLowProbeResult(r)) ||
		(!lowProbeProvided && provided && (r.Model != "gpt-6-astra" || r.ReasoningEffort != "medium")) {
		return nil, "invalid_account_quality_evidence", nil
	}
	currentRecord, _ := current["quality_candy"].(map[string]any)
	if gatewayBorrowLowProbeModel(stringField(currentRecord, "model")) && !lowProbeProvided {
		return nil, "account_quality_method_changed", nil
	}
	var record map[string]any
	if provided && r.State == "inconclusive" {
		return nil, "inconclusive_account_quality", nil
	}
	if provided && !lowProbeProvided && r.Total == 1 && current[GatewayBorrowAccountQualityModeKey] == GatewayBorrowAccountQualityMode {
		// A real matching sample renews evidence, not the original confirmation.
		// Historical evidence alone still cannot migrate or admit a source.
		baseline, _ := current["quality_candy"].(map[string]any)
		classification, valid := gatewayBorrowAccountQualityBaselineRecord(baseline, o.CredentialSHA256, o.ExpectedProxyID, now)
		hasPrevious = valid && gatewayBorrowSamplingPolicyMatches(current, classification.State)
		if hasPrevious {
			previous = baseline
		}
	}
	if !provided {
		if !hasPrevious {
			return nil, "account_classification_required", nil
		}
		record = previous
	} else {
		if gatewayBorrowLowProbeModel(stringField(currentRecord, "model")) {
			last, err := time.Parse(time.RFC3339Nano, stringField(currentRecord, "latest_probe_at"))
			if err == nil && !r.CheckedAt.After(last) {
				return nil, "stale_model_result", nil
			}
		} else if hasPrevious {
			prior, _ := gatewayBorrowAccountQualityBaselineRecord(previous, o.CredentialSHA256, o.ExpectedProxyID, now)
			if !r.CheckedAt.After(prior.LatestProbeAt) {
				return nil, "stale_model_result", nil
			}
		}
		switch {
		case r.Total == 1 && lowProbeProvided:
			prior, valid := gatewayBorrowAccountQualityBaselineRecord(currentRecord, o.CredentialSHA256, o.ExpectedProxyID, now)
			if !valid || currentRecord["model"] != r.Model || prior.Total != 4 ||
				prior.State != r.State || !gatewayBorrowSamplingPolicyMatches(current, r.State) {
				return nil, "single_probe_requires_matching_classification", nil
			}
			record = currentRecord
		case r.Total == 1 && !lowProbeProvided:
			if !hasPrevious || previous["state"] != r.State {
				return nil, "single_probe_requires_matching_classification", nil
			}
			record = previous
		case r.Total == 4:
			raw, _ := json.Marshal(r)
			_ = json.Unmarshal(raw, &record)
			record["version"] = float64(1)
		default:
			return nil, "account_classification_required", nil
		}
		record["latest_probe_at"] = r.CheckedAt.UTC().Format(time.RFC3339Nano)
		record["latest_probe_credential_sha256"] = o.CredentialSHA256
		record["latest_probe_proxy_id"] = o.ExpectedProxyID
	}
	if !validGatewayBorrowAccountQualityRecord(record) {
		return nil, "invalid_account_quality_evidence", nil
	}
	want := []string{}
	if record["state"] == "degraded" {
		want = []string{"gpt-6-astra", "gpt-6.1-sol", "gpt-6-sol"}
	}
	// Accept either explicit legacy alias or the two canonical wire names. The
	// stored policy always protects all three client-facing names.
	got := slices.Clone(o.BorrowModels)
	if slices.Contains(got, "gpt-6.1-sol") && !slices.Contains(got, "gpt-6-sol") {
		got = append(got, "gpt-6-sol")
	}
	slices.Sort(got)
	wantSorted := slices.Clone(want)
	slices.Sort(wantSorted)
	if !slices.Equal(got, wantSorted) {
		return nil, "unproven_route_change", nil
	}
	updates := map[string]any{GatewayBorrowAccountQualityModeKey: GatewayBorrowAccountQualityMode, GatewayBorrowAccountQualityPendingKey: false, "quality_candy": record, GatewayBorrowModelsKey: want}
	// Keep historical per-model rows and record each observation under its actual model.
	records := map[string]any{}
	if stored := current[GatewayBorrowQualityKey]; stored != nil {
		var ok bool
		records, ok = stored.(map[string]any)
		if !ok {
			return nil, "invalid_stored_policy", nil
		}
	}
	records[stringField(record, "model")] = record
	updates[GatewayBorrowQualityKey] = records
	if o.RetireBPS {
		// Reuse legacy ownership checks without asking it to infer a Sol result.
		legacyExtra := make(map[string]any, len(current))
		for k, v := range current {
			legacyExtra[k] = v
		}
		delete(legacyExtra, GatewayBorrowAccountQualityModeKey)
		oldModels := []string{}
		if old := current[GatewayBorrowModelsKey]; old != nil {
			raw, _ := json.Marshal(old)
			if json.Unmarshal(raw, &oldModels) != nil {
				return nil, "invalid_stored_policy", nil
			}
		} else if current["openai_excel_bps"] == true {
			raw, _ := json.Marshal(current[ExcelBPSRequiredModelsKey])
			_ = json.Unmarshal(raw, &oldModels)
			for i := range oldModels {
				if oldModels[i] == "gpt-6-sol" {
					oldModels[i] = "gpt-6.1-sol"
				}
			}
			oldModels = slices.Compact(oldModels)
		}
		legacy := GatewayBorrowPolicyObservation{BorrowModels: oldModels, RetireBPS: true}
		_, reason, err := BuildGatewayBorrowPolicyUpdates(legacyExtra, legacy)
		if err != nil || reason != "legacy_policy_migrated" {
			return nil, reason, err
		}
		updates["openai_excel_bps"] = false
		updates[ExcelBPSRequiredGroupIDsKey] = []int64{}
		updates[ExcelBPSRequiredModelsKey] = []string{}
	}
	return updates, "account_quality_applied", nil
}

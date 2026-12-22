package deepseektools

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"strings"
	"unicode"
)

func parseNetworkTool(request *Request, fields map[string]json.RawMessage) (*Request, error) {
	var allowed map[string]any
	switch request.Operation {
	case "find_in_page":
		allowed = map[string]any{"url": &request.URL, "pattern": &request.Pattern}
	case "image_search":
		allowed = map[string]any{"query": &request.Query, "count": &request.Count}
	case "weather":
		allowed = map[string]any{"location": &request.Location}
	case "finance":
		allowed = map[string]any{"ticker": &request.Ticker, "type": &request.Type, "market": &request.Market}
	default:
		return nil, errors.New("unknown network tool")
	}
	for name, raw := range fields {
		field, ok := allowed[name]
		if !ok || bytes.Equal(raw, []byte("null")) || json.Unmarshal(raw, field) != nil {
			return nil, errors.New("invalid or unsupported network tool parameter")
		}
	}
	if err := request.validate(); err != nil {
		return nil, err
	}
	return request, nil
}

var (
	financeSymbol = regexp.MustCompile(`^[A-Za-z0-9^][A-Za-z0-9._-]{0,23}$`)
	financeMarket = regexp.MustCompile(`^[A-Za-z0-9]{2,12}$`)
)

func (request *Request) validateNetworkTool() error {
	validText := func(value string) bool {
		return validQuestion(value) && strings.IndexFunc(value, unicode.IsControl) < 0
	}
	switch request.Operation {
	case "find_in_page":
		if !publicToolURL(request.URL) || !validText(request.Pattern) {
			return errors.New("find_in_page requires a public HTTP(S) url and a 1-128 character pattern")
		}
	case "image_search":
		if !validText(request.Query) || request.Count < 1 || request.Count > 50 {
			return errors.New("image_search requires a 1-128 character query and count from 1 to 50")
		}
	case "weather":
		if !validText(request.Location) {
			return errors.New("weather requires a 1-128 character location")
		}
	case "finance":
		if !financeSymbol.MatchString(request.Ticker) || !financeMarket.MatchString(request.Market) {
			return errors.New("finance requires a ticker and market code")
		}
		switch request.Type {
		case "equity", "fund", "index", "crypto":
		default:
			return errors.New("type must be equity, fund, index or crypto")
		}
	default:
		return errors.New("unknown network tool")
	}
	return nil
}

func publicToolURL(raw string) bool {
	if validateURL(raw) != nil || strings.ContainsAny(raw, " \\") {
		return false
	}
	parsed, err := url.Parse(raw)
	return err == nil && strings.ContainsAny(strings.TrimSuffix(parsed.Hostname(), "."), ".:")
}
